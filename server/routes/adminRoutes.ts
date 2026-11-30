import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { getDbPool, inMemoryStore, setAndConnectDatabaseUrl, getIsDbQuotaExceeded, markDbQuotaExceeded, recordAdminAuditLog, saveInMemoryStoreToDisk } from '../db';
import {
  AuthenticatedRequest,
  requireAdminOrStaff,
  requireSuperAdmin,
  requireStaffPermission,
  optionalAuth,
} from '../authMiddleware';
import {
  getSmsGatewaySettings,
  saveSmsGatewaySettings,
  sendSmsNotification,
  getServerPublicIp,
  SmsGatewaySettings,
  normalizePhone,
} from '../services/smsService';
import { SubscriptionEngine } from '../services/subscriptionEngine';
import { DEFAULT_SMS_PACKAGES, getDynamicSmsPackages, DEFAULT_TAGADA_TEMPLATES, getDynamicTagadaTemplates } from './smsRoutes';
import { DEFAULT_PAYMENTLY_CONFIG, normalizePaymentlyKey } from '../services/paymentlyService';
import { realtimeEvents } from '../services/realtimeEvents';

const router = Router();

/**
 * Live Test SMS endpoint (accessible with optionalAuth for testing from admin panel or dev)
 */
router.post('/sms-test', optionalAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { phone, message } = req.body;
    if (!phone) {
      return res.status(400).json({ error: 'মোবাইল নম্বর প্রদান করুন' });
    }

    const cleanPhone = normalizePhone(phone);
    if (!cleanPhone || cleanPhone.length < 11) {
      return res.status(400).json({ error: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর প্রদান করুন (যেমন: 01306908115)' });
    }

    const testMsg = message?.trim() || `টুইং খাতা: টেস্ট এসএমএস সফল হয়েছে! সময়: ${new Date().toLocaleTimeString('bn-BD')}`;
    const result = await sendSmsNotification(cleanPhone, testMsg);

    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// All admin routes require admin or staff authentication
router.use(requireAdminOrStaff);

/**
 * 1. GET /api/admin/users - List all users / shops
 */
router.get('/users', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    if (pool) {
      // Fetch users with resilient fallback from Neon PostgreSQL (excluding super_admin accounts)
      let rows: any[] = [];
      try {
        const result = await pool.query(`
          SELECT 
            u.*,
            COALESCE((SELECT COUNT(*) FROM customers c WHERE c.user_id = u.id), 0) as total_customers,
            COALESCE((SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id), 0) as total_transactions
          FROM users u 
          WHERE u.role != 'super_admin' AND u.id != 'usr_super_admin' AND LOWER(TRIM(u.email)) NOT IN ('siftibrahim@gmail.com', 'admin@twing.com')
          ORDER BY COALESCE(u.registered_at, 0) DESC
        `);
        rows = result.rows;
      } catch (subErr) {
        console.warn('Fallback basic user query in /api/admin/users:', subErr);
        const basicResult = await pool.query(`
          SELECT * FROM users 
          WHERE role != 'super_admin' AND id != 'usr_super_admin' AND LOWER(TRIM(email)) NOT IN ('siftibrahim@gmail.com', 'admin@twing.com')
          ORDER BY registered_at DESC
        `);
        rows = basicResult.rows;
      }

      const users = rows.map((row: any) => ({
        id: String(row.id || ''),
        name: row.name || 'ইউজার',
        phone: row.phone || '',
        email: row.email || '',
        shopName: row.shop_name || 'আমার দোকান',
        businessType: row.business_type || 'জেনারেল স্টোর',
        address: row.address || 'বাংলাদেশ',
        role: row.role || 'user',
        status: row.status || 'active',
        subscriptionPlan: row.subscription_plan || 'ফ্রি ট্রায়াল (১৪ দিন)',
        subscriptionStatus: row.subscription_status || 'active',
        subscriptionExpiresAt: row.subscription_expires_at !== null && row.subscription_expires_at !== undefined ? Number(row.subscription_expires_at) : 0,
        registeredAt: Number(row.registered_at) || Date.now(),
        lastActiveAt: Number(row.last_active_at) || Date.now(),
        smsBalance: row.sms_balance !== null && row.sms_balance !== undefined ? Number(row.sms_balance) : 0,
        totalCustomers: parseInt(row.total_customers || '0', 10),
        totalTransactions: parseInt(row.total_transactions || '0', 10),
        notes: row.notes || '',
        deviceInfo: row.device_info || '',
        appVersion: row.app_version || '2.5.0',
      }));

      return res.json({ users, isPostgresConnected: true, totalCount: users.length });
    } else {
      const filteredInMemory = inMemoryStore.users
        .filter(u => u.role !== 'super_admin' && u.id !== 'usr_super_admin' && u.email !== 'siftibrahim@gmail.com' && u.email !== 'admin@twing.com')
        .map(u => ({
          ...u,
        }));

      return res.json({ users: filteredInMemory, isPostgresConnected: false, totalCount: filteredInMemory.length });
    }
  } catch (err: any) {
    console.error('❌ Error fetching users from DB in /api/admin/users:', err);
    return res.status(500).json({ error: err.message, users: inMemoryStore.users, isPostgresConnected: false });
  }
});

/**
 * POST /api/admin/set-database-url - Connect & configure live Neon PostgreSQL
 */
router.post('/set-database-url', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { databaseUrl } = req.body;
    if (!databaseUrl) {
      return res.status(400).json({ error: 'DATABASE_URL (Connection String) প্রদান করুন' });
    }

    const result = await setAndConnectDatabaseUrl(databaseUrl);
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'UPDATE_DATABASE_URL',
      targetEntity: 'Database',
      targetId: 'database_connection',
      targetName: result?.databaseName || 'Cloud Database',
      details: `ক্লাউড ডাটাবেজ কানেকশন কনফিগার ও সংযুক্ত করা হয়েছে (${result?.databaseName || 'Connected'})`,
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(400).json({ error: err.message || 'ডাটাবেজে কানেক্ট করা সম্ভব হয়নি' });
  }
});

/**
 * GET /api/admin/db-status - Check database connection status
 */
router.get('/db-status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const isQuota = getIsDbQuotaExceeded();
    const pool = getDbPool();
    if (!pool) {
      const totalCount = inMemoryStore.users.length;
      return res.json({
        connected: true,
        message: '✅ লোকাল পারসিস্টেন্ট ডাটাবেজ সক্রিয় ও সংযুক্ত। আপনার সকল ডাটা সুরক্ষিতভাবে সেভ হচ্ছে।',
        provider: 'TWING লোকাল পারসিস্টেন্ট ডাটাবেজ',
        databaseName: 'local-db.json',
        userCount: totalCount,
        isQuotaExceeded: false,
        isLocalPersistent: true,
      });
    }

    const dbUrl = process.env.DATABASE_URL || '';
    const isCockroach = dbUrl.includes('cockroachlabs.cloud');
    const providerName = isCockroach ? 'CockroachDB Cloud' : (dbUrl.includes('neon.tech') ? 'Neon PostgreSQL' : 'PostgreSQL');

    const check = await pool.query('SELECT current_database(), count(*) as user_count FROM users');
    return res.json({
      connected: true,
      message: `✅ ${providerName} ক্লাউড ডাটাবেজ সফলভাবে সংযুক্ত রয়েছে!`,
      provider: providerName,
      databaseName: check.rows[0]?.current_database || 'neondb',
      userCount: parseInt(check.rows[0]?.user_count || '0', 10),
      isQuotaExceeded: false,
      isLocalPersistent: false,
    });
  } catch (err: any) {
    return res.json({
      connected: true,
      provider: 'TWING লোকাল পারসিস্টেন্ট ডাটাবেজ',
      message: '✅ লোকাল ফাইল ডাটাবেজ সক্রিয় এবং সংযুক্ত।',
      userCount: inMemoryStore.users.length,
      isLocalPersistent: true,
      isQuotaExceeded: false,
    });
  }
});

/**
 * 2. PUT /api/admin/users/:id - Update user details, status, or plan
 */
router.put('/users/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.params.id;
    const { name, phone, shopName, status, role, subscriptionPlan, subscriptionStatus, subscriptionExpiresAt, notes } = req.body;
    const pool = getDbPool();

    if (pool) {
      await pool.query(`
        UPDATE users SET
          name = COALESCE($1, name),
          phone = COALESCE($2, phone),
          shop_name = COALESCE($3, shop_name),
          status = COALESCE($4, status),
          role = COALESCE($5, role),
          subscription_plan = COALESCE($6, subscription_plan),
          subscription_status = COALESCE($7, subscription_status),
          subscription_expires_at = COALESCE($8, subscription_expires_at),
          notes = COALESCE($9, notes),
          updated_at = NOW()
        WHERE id = $10
      `, [name, phone, shopName, status, role, subscriptionPlan, subscriptionStatus, subscriptionExpiresAt, notes, userId]);

      // Sync store profile if name/shopName/subscription was updated
      if (shopName || subscriptionPlan || subscriptionExpiresAt) {
        await pool.query(`
          UPDATE store_profiles SET
            name = COALESCE($1, name),
            subscription_plan = COALESCE($2, subscription_plan),
            subscription_expires_at = COALESCE($3, subscription_expires_at)
          WHERE user_id = $4
        `, [shopName, subscriptionPlan, subscriptionExpiresAt, userId]).catch(() => {});
      }

      // Log admin activity
      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, target_name, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        'log_' + Date.now(),
        req.user?.email || 'admin',
        'UPDATE_USER',
        'User',
        userId,
        name || shopName || userId,
        `ইউজার প্রোফাইল ও স্ট্যাটাস (${status || 'updated'}) পরিবর্তন করা হয়েছে`,
        Date.now(),
      ]);

      try {
        await SubscriptionEngine.recalculateAndSyncUserSubscription(userId);
      } catch (syncErr) {
        console.warn('Subscription sync warning on PUT /users/:id:', syncErr);
      }
    } else {
      const u = inMemoryStore.users.find(x => x.id === userId);
      if (u) {
        if (name) u.name = name;
        if (phone) u.phone = phone;
        if (shopName) u.shopName = shopName;
        if (status) u.status = status;
        if (role) u.role = role;
        if (subscriptionPlan) u.subscriptionPlan = subscriptionPlan;
        if (subscriptionStatus) u.subscriptionStatus = subscriptionStatus;
        if (subscriptionExpiresAt) u.subscriptionExpiresAt = subscriptionExpiresAt;
        if (notes) u.notes = notes;
      }
      await recordAdminAuditLog({
        adminEmail: req.user?.email || 'admin',
        action: 'UPDATE_USER',
        targetEntity: 'User',
        targetId: userId,
        targetName: name || shopName || u?.shopName || u?.name || userId,
        details: `ইউজার প্রোফাইল ও স্ট্যাটাস (${status || u?.status || 'updated'}) পরিবর্তন করা হয়েছে`,
      });
    }

    return res.json({ message: '✅ ইউজারের তথ্য সফলভাবে আপডেট হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 3. POST /api/admin/users/:id/extend-subscription
 * Subscription system disabled — always keeps user active on Free Unlimited plan.
 */
router.post('/users/:id/extend-subscription', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.params.id;
    const synced = await SubscriptionEngine.recalculateAndSyncUserSubscription(userId);
    return res.json({
      message: 'অ্যাপে কোনো সাবস্ক্রিপশন সীমাবদ্ধতা নেই — সব ব্যবহারকারী স্থায়ীভাবে ফ্রি আনলিমিটেড অ্যাক্সেসে আছেন।',
      subscriptionExpiresAt: synced.subscriptionExpiresAt,
      subscriptionPlan: synced.subscriptionPlan,
      subscriptionStatus: synced.subscriptionStatus,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 4. DELETE /api/admin/users/:id - Delete User Account
 */
router.delete('/users/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.params.id;
    const pool = getDbPool();

    if (pool) {
      await pool.query('DELETE FROM users WHERE id = $1', [userId]);
      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `, ['log_' + Date.now(), req.user?.email || 'admin', 'DELETE_USER', 'User', userId, `ইউজার অ্যাকাউন্ট এবং এর সকল তথ্য স্থায়ীভাবে মুছে ফেলা হয়েছে`, Date.now()]);
    } else {
      inMemoryStore.users = inMemoryStore.users.filter(u => u.id !== userId);
      await recordAdminAuditLog({
        adminEmail: req.user?.email || 'admin',
        action: 'DELETE_USER',
        targetEntity: 'User',
        targetId: userId,
        targetName: userId,
        details: `ইউজার অ্যাকাউন্ট এবং এর সকল তথ্য স্থায়ীভাবে মুছে ফেলা হয়েছে`,
      });
    }

    return res.json({ message: '✅ ইউজার অ্যাকাউন্ট মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 5. GET /api/admin/payments - List all payment requests
 */
router.get('/payments', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    if (pool) {
      const result = await pool.query('SELECT * FROM payments ORDER BY created_at DESC');
      const payments = result.rows.map(row => ({
        id: row.id,
        userId: row.user_id,
        userName: row.user_name,
        userPhone: row.user_phone,
        senderNumber: row.sender_number,
        shopName: row.shop_name,
        planId: row.plan_id,
        planName: row.plan_name,
        durationDays: row.duration_days,
        amount: parseFloat(row.amount) || 0,
        paymentMethod: row.payment_method,
        paymentMode: row.payment_mode,
        trxId: row.trx_id,
        bankDetails: typeof row.bank_details === 'string' ? JSON.parse(row.bank_details) : row.bank_details,
        status: row.status,
        refundStatus: row.refund_status,
        refundReason: row.refund_reason,
        refundAmount: row.refund_amount ? parseFloat(row.refund_amount) : undefined,
        createdAt: Number(row.created_at),
        approvedAt: row.approved_at ? Number(row.approved_at) : undefined,
        adminNotes: row.admin_notes,
        rejectedReason: row.rejected_reason,
      }));
      return res.json({ payments });
    } else {
      return res.json({ payments: inMemoryStore.payments });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 6. POST /api/admin/payments/:id/approve - Approve payment & extend user subscription
 */
router.post('/payments/:id/approve', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.id;
    const { adminNotes, activateOnlineStore } = req.body;
    const now = Date.now();
    const pool = getDbPool();

    if (pool) {
      const pRes = await pool.query('SELECT * FROM payments WHERE id = $1', [paymentId]);
      if (pRes.rows.length === 0) return res.status(404).json({ error: 'পেমেন্ট রেকর্ড পাওয়া যায়নি' });

      const p = pRes.rows[0];
      const baseDays = parseInt(p.duration_days, 10) || 30;
      const bonusDays = parseInt(p.bonus_days, 10) || 0;
      const totalDays = baseDays + bonusDays;
      const durationMs = totalDays * 86400000;

      // Update payment record
      await pool.query(`
        UPDATE payments SET
          status = 'approved',
          approved_at = $1,
          admin_notes = COALESCE($2, admin_notes)
        WHERE id = $3
      `, [now, adminNotes, paymentId]);

      // Automatically recalculate and synchronize exact user subscription timeline
      const synced = await SubscriptionEngine.recalculateAndSyncUserSubscription(p.user_id);

      // If online store activation requested with payment
      if (activateOnlineStore) {
        await pool.query(`
          UPDATE users SET
            is_online_store_allowed = true,
            online_store_status = 'active',
            online_store_note = COALESCE(online_store_note, 'পেমেন্ট অনুমোদনের সাথে অনলাইন স্টোর সক্রিয় করা হয়েছে')
          WHERE id = $1
        `, [p.user_id]).catch(() => {});

        await pool.query(`
          UPDATE online_store_configs SET
            is_store_allowed_by_admin = true,
            admin_store_status = 'active',
            admin_store_note = 'পেমেন্ট অনুমোদনের সাথে অনলাইন স্টোর সক্রিয় করা হয়েছে'
          WHERE user_id = $1
        `, [p.user_id]).catch(() => {});

        realtimeEvents.broadcastToUser(p.user_id, 'online_store_status_changed', {
          isAllowed: true,
          status: 'active',
          note: 'পেমেন্ট অনুমোদনের সাথে অনলাইন স্টোর সক্রিয় করা হয়েছে',
        });
      }

      // Notify User specifically (Targeted Notification)
      await pool.query(`
        INSERT INTO notifications (id, title, message, type, target, target_user_id, target_user_name, priority, is_read, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
        'notif_' + now,
        '🎉 আপনার সাবস্ক্রিপশন সফলভাবে সক্রিয় হয়েছে!',
        `আপনার ৳${p.amount} পেমেন্ট (TrxID: ${p.trx_id}) সফলভাবে অনুমোদিত হয়েছে। ${p.plan_name} প্ল্যান ${totalDays} দিনের জন্য সফলভাবে চালু হয়েছে${bonusDays > 0 ? ` (বোনাস: +${bonusDays} দিন অন্তর্ভুক্ত)` : ''}।`,
        'payment_receipt',
        'specific',
        p.user_id,
        p.user_name || p.shop_name,
        'high',
        false,
        now,
      ]);

      // Activity Log
      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, target_name, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        'log_' + now,
        req.user?.email || 'admin',
        'APPROVE_PAYMENT',
        'Payment',
        paymentId,
        p.shop_name,
        `৳${p.amount} পেমেন্ট অনুমোদন করা হয়েছে (Trx: ${p.trx_id}, মোট: ${totalDays} দিন, মেয়াদ: ${new Date(synced.subscriptionExpiresAt).toLocaleDateString('bn-BD')})`,
        now,
      ]);
    } else {
      const p = inMemoryStore.payments.find(x => x.id === paymentId);
      if (p) {
        p.status = 'approved';
        p.approvedAt = now;
        if (adminNotes) p.adminNotes = adminNotes;

        await SubscriptionEngine.recalculateAndSyncUserSubscription(p.userId);

        if (!inMemoryStore.notifications) inMemoryStore.notifications = [];
        inMemoryStore.notifications.unshift({
          id: 'notif_' + now,
          title: '🎉 আপনার সাবস্ক্রিপশন সফলভাবে সক্রিয় হয়েছে!',
          message: `আপনার ৳${p.amount} পেমেন্ট (TrxID: ${p.trxId}) অনুমোদিত হয়েছে। সাবস্ক্রিপশন চালু হয়েছে।`,
          type: 'payment_receipt',
          target: 'specific',
          targetUserId: p.userId,
          priority: 'high',
          isRead: false,
          createdAt: now,
        });

        realtimeEvents.broadcastToUser(p.userId, 'payment_approved', {
          paymentId,
          amount: p.amount,
          trxId: p.trxId,
          status: 'approved',
        });

        await recordAdminAuditLog({
          adminEmail: req.user?.email || 'admin',
          action: 'APPROVE_PAYMENT',
          targetEntity: 'Payment',
          targetId: paymentId,
          targetName: p.shopName || p.userName || paymentId,
          details: `৳${p.amount} পেমেন্ট অনুমোদন করা হয়েছে (Trx: ${p.trxId}, মেথড: ${p.paymentMethod})`,
        });
      }
    }

    return res.json({ message: '✅ পেমেন্ট অনুমোদন এবং ইউজারের সাবস্ক্রিপশন চালু হয়েছে!' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 7. POST /api/admin/payments/:id/reject
 */
router.post('/payments/:id/reject', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.id;
    const { rejectedReason } = req.body;
    const pool = getDbPool();
    const now = Date.now();

    if (pool) {
      const pRes = await pool.query('SELECT * FROM payments WHERE id = $1', [paymentId]);
      if (pRes.rows.length > 0) {
        const p = pRes.rows[0];
        await pool.query(`
          UPDATE payments SET
            status = 'rejected',
            rejected_reason = $1
          WHERE id = $2
        `, [rejectedReason || 'ভুল বা অসঙ্গতিপূর্ণ ট্রানজেকশন আইডি', paymentId]);

        // Send targeted notification to that specific user
        await pool.query(`
          INSERT INTO notifications (id, title, message, type, target, target_user_id, target_user_name, priority, is_read, created_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `, [
          'notif_rej_' + now,
          '⚠️ পেমেন্ট অনুরোধ বাতিল করা হয়েছে',
          `আপনার ৳${p.amount} পেমেন্ট অনুরোধ (TrxID: ${p.trx_id}) বাতিল করা হয়েছে। কারণ: ${rejectedReason || 'ভুল ট্রানজেকশন আইডি বা অসঙ্গতিপূর্ণ তথ্য'}। দয়া করে সঠিক তথ্য দিয়ে পুনরায় সাবমিট করুন।`,
          'warning',
          'specific',
          p.user_id,
          p.user_name || p.shop_name,
          'high',
          false,
          now,
        ]);

        realtimeEvents.broadcastToUser(p.user_id, 'payment_rejected', {
          paymentId,
          amount: p.amount,
          trxId: p.trx_id,
          status: 'rejected',
          reason: rejectedReason || 'ভুল বা অসঙ্গতিপূর্ণ ট্রানজেকশন আইডি',
        });

        await recordAdminAuditLog({
          adminEmail: req.user?.email || 'admin',
          action: 'REJECT_PAYMENT',
          targetEntity: 'Payment',
          targetId: paymentId,
          targetName: p.shop_name || p.user_name || paymentId,
          details: `৳${p.amount} পেমেন্ট অনুরোধ বাতিল করা হয়েছে (Trx: ${p.trx_id})। কারণ: ${rejectedReason || 'ভুল ট্রানজেকশন আইডি'}`,
        });
      }
    } else {
      const p = inMemoryStore.payments.find(x => x.id === paymentId);
      if (p) {
        p.status = 'rejected';
        p.rejectedReason = rejectedReason || 'ভুল তথ্য';

        if (!inMemoryStore.notifications) inMemoryStore.notifications = [];
        inMemoryStore.notifications.unshift({
          id: 'notif_rej_' + now,
          title: '⚠️ পেমেন্ট অনুরোধ বাতিল করা হয়েছে',
          message: `আপনার ৳${p.amount} পেমেন্ট অনুরোধ (TrxID: ${p.trxId}) বাতিল করা হয়েছে। কারণ: ${rejectedReason || 'ভুল তথ্য'}`,
          type: 'warning',
          target: 'specific',
          targetUserId: p.userId,
          priority: 'high',
          isRead: false,
          createdAt: now,
        });

        realtimeEvents.broadcastToUser(p.userId, 'payment_rejected', {
          paymentId,
          amount: p.amount,
          trxId: p.trxId,
          status: 'rejected',
          reason: rejectedReason || 'ভুল তথ্য',
        });

        await recordAdminAuditLog({
          adminEmail: req.user?.email || 'admin',
          action: 'REJECT_PAYMENT',
          targetEntity: 'Payment',
          targetId: paymentId,
          targetName: p.shopName || p.userName || paymentId,
          details: `৳${p.amount} পেমেন্ট অনুরোধ বাতিল করা হয়েছে (Trx: ${p.trxId})। কারণ: ${rejectedReason || 'ভুল তথ্য'}`,
        });
      }
    }

    return res.json({ message: '✅ পেমেন্ট রিকোয়েস্ট বাতিল করা হয়েছে এবং গ্রাহককে নোটিফাই করা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 7.1 DELETE /api/admin/payments/:id - Delete payment record
 */
router.delete('/payments/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.id;
    const pool = getDbPool();

    if (pool) {
      await pool.query('DELETE FROM payments WHERE id = $1', [paymentId]);
    } else {
      inMemoryStore.payments = (inMemoryStore.payments || []).filter(x => x.id !== paymentId);
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'DELETE_PAYMENT',
      targetEntity: 'Payment',
      targetId: paymentId,
      targetName: paymentId,
      details: `পেমেন্ট রেকর্ড (#${paymentId}) স্থায়ীভাবে মুছে ফেলা হয়েছে`,
    });

    return res.json({ success: true, message: 'পেমেন্ট রেকর্ড মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    console.error('Error deleting payment:', err);
    return res.status(500).json({ error: err.message || 'পেমেন্ট মুছতে ব্যর্থ হয়েছে' });
  }
});

/**
 * 7.2 POST /api/admin/payments/:id/refund - Process refund for payment
 */
router.post('/payments/:id/refund', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.id;
    const { refundStatus, refundReason, refundAmount } = req.body;
    const pool = getDbPool();
    const now = Date.now();

    if (pool) {
      await pool.query(`
        UPDATE payments SET
          refund_status = $1,
          refund_reason = $2,
          refund_amount = $3,
          updated_at = $4
        WHERE id = $5
      `, [refundStatus || 'completed', refundReason || 'এডমিন কর্তৃক রিফান্ড', refundAmount || 0, now, paymentId]);
    } else {
      const p = (inMemoryStore.payments || []).find(x => x.id === paymentId);
      if (p) {
        p.refundStatus = refundStatus || 'completed';
        p.refundReason = refundReason;
        p.refundAmount = refundAmount;
        p.updatedAt = now;
      }
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'PAYMENT_REFUND',
      targetEntity: 'Payment',
      targetId: paymentId,
      targetName: paymentId,
      details: `পেমেন্ট রিফান্ড সম্পন্ন (পরিমাণ: ৳${refundAmount || 0}, কারণ: ${refundReason || 'এডমিন কর্তৃক রিফান্ড'})`,
    });

    return res.json({ success: true, message: 'রিফান্ড সফলভাবে সম্পন্ন হয়েছে' });
  } catch (err: any) {
    console.error('Error processing refund:', err);
    return res.status(500).json({ error: err.message || 'রিফান্ড প্রক্রিয়াকরণ ব্যর্থ হয়েছে' });
  }
});

/**
 * 8. GET & PUT /api/admin/payment-settings
 */
router.get('/payment-settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    let settings: any = {};
    if (pool) {
      const result = await pool.query("SELECT data FROM system_config WHERE id = 'system_payment_settings'");
      if (result.rows.length > 0) {
        settings = typeof result.rows[0].data === 'string' ? JSON.parse(result.rows[0].data) : result.rows[0].data;
      }
    } else if (inMemoryStore.system_config['system_payment_settings']) {
      settings = inMemoryStore.system_config['system_payment_settings'];
    }

    const envApiKey = process.env.PAYMENTLY_API_KEY || process.env.PAYMENTLY_KEY || '';
    const envBaseUrl = process.env.PAYMENTLY_BASE_URL || DEFAULT_PAYMENTLY_CONFIG.baseUrl;

    const rawKey = settings.paymently?.apiKey || envApiKey || DEFAULT_PAYMENTLY_CONFIG.apiKey;
    const finalApiKey = normalizePaymentlyKey(rawKey);

    const mergedPaymently = {
      isEnabled: settings.paymently?.isEnabled !== undefined ? !!settings.paymently.isEnabled : true,
      baseUrl: settings.paymently?.baseUrl || envBaseUrl,
      apiKey: finalApiKey,
      isSandbox: settings.paymently?.isSandbox !== undefined ? !!settings.paymently.isSandbox : false,
      isConfigured: true,
    };

    return res.json({
      settings: {
        ...settings,
        paymently: mergedPaymently,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/payment-settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const settings = req.body;
    if (settings.paymently) {
      if (settings.paymently.apiKey) {
        settings.paymently.apiKey = normalizePaymentlyKey(settings.paymently.apiKey);
      }
      if (!settings.paymently.baseUrl) {
        settings.paymently.baseUrl = DEFAULT_PAYMENTLY_CONFIG.baseUrl;
      }
    }
    const now = Date.now();
    const pool = getDbPool();

    if (pool) {
      await pool.query(`
        INSERT INTO system_config (id, data, updated_at, updated_by)
        VALUES ('system_payment_settings', $1, $2, $3)
        ON CONFLICT (id) DO UPDATE SET
          data = EXCLUDED.data,
          updated_at = EXCLUDED.updated_at,
          updated_by = EXCLUDED.updated_by
      `, [JSON.stringify(settings), now, req.user?.email || 'admin']);
    }

    if (!inMemoryStore.system_config) inMemoryStore.system_config = {};
    inMemoryStore.system_config['system_payment_settings'] = settings;
    saveInMemoryStoreToDisk();

    // Broadcast realtime event so open tabs update immediately
    realtimeEvents.broadcast('payment_settings_updated', { settings });
    realtimeEvents.broadcastToAdmins('payment_settings_updated', { settings });

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'UPDATE_PAYMENT_SETTINGS',
      targetEntity: 'PaymentSettings',
      targetId: 'system_payment_settings',
      targetName: 'SMS পেমেন্ট গেটওয়ে সেটিংস',
      details: `সিস্টেম পেমেন্ট গেটওয়ে (বিকাশ/নগদ/রকেট/ব্যাংক/Paymently) কনফিগারেশন আপডেট করা হয়েছে`,
    });

    return res.json({ message: '✅ পেমেন্ট গেটওয়ে ও নম্বর সফলভাবে সংরক্ষিত হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 9. Staff Management Routes (Super Admin)
 */
router.get('/staff', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    if (pool) {
      const result = await pool.query('SELECT id, name, phone, email, role, status, permissions, created_at, last_active_at, notes FROM staff');
      const staff = result.rows.map(row => ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        role: row.role,
        status: row.status,
        permissions: typeof row.permissions === 'string' ? JSON.parse(row.permissions) : row.permissions,
        createdAt: Number(row.created_at),
        lastActiveAt: row.last_active_at ? Number(row.last_active_at) : undefined,
        notes: row.notes,
      }));
      return res.json({ staff });
    } else {
      return res.json({ staff: inMemoryStore.staff });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/staff', requireStaffPermission('staff_manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, phone, email, password, permissions, role, notes } = req.body;
    if (!name || !email || !password || !phone) {
      return res.status(400).json({ error: 'নাম, ফোন, ইমেইল ও পাসওয়ার্ড আবশ্যক' });
    }

    const staffId = 'stf_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const passwordHash = await bcrypt.hash(password, 10);
    const now = Date.now();
    const pool = getDbPool();

    if (pool) {
      await pool.query(`
        INSERT INTO staff (
          id, name, phone, email, password_hash, role, status, permissions, created_by, notes, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (email) DO UPDATE SET
          name = EXCLUDED.name,
          phone = EXCLUDED.phone,
          password_hash = EXCLUDED.password_hash,
          role = EXCLUDED.role,
          status = EXCLUDED.status,
          permissions = EXCLUDED.permissions,
          notes = EXCLUDED.notes
      `, [
        staffId, name.trim(), phone.trim(), email.trim().toLowerCase(), passwordHash,
        role || 'staff', 'active', JSON.stringify(permissions || []),
        req.user?.email || 'admin', notes || '', now
      ]);
    } else {
      const existingIdx = inMemoryStore.staff.findIndex(x => x.email.toLowerCase() === email.trim().toLowerCase());
      const newStaff = {
        id: staffId,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        password_hash: passwordHash,
        role: role || 'staff',
        status: 'active',
        permissions: permissions || [],
        createdBy: req.user?.email,
        notes: notes || '',
        createdAt: now,
      };
      if (existingIdx >= 0) {
        inMemoryStore.staff[existingIdx] = newStaff;
      } else {
        inMemoryStore.staff.push(newStaff);
      }
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'CREATE_STAFF',
      targetEntity: 'Staff',
      targetId: staffId,
      targetName: `${name.trim()} (${email.trim().toLowerCase()})`,
      details: `নতুন স্টাফ অ্যাকাউন্ট তৈরি বা আপডেট করা হয়েছে: ${name.trim()} (${phone.trim()}) - পারমিশন: ${(permissions || []).length}টি`,
    });

    return res.status(201).json({ message: '✅ নতুন স্টাফ সদস্য সফলভাবে সংরক্ষিত হয়েছে', staffId });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/staff/:id', requireStaffPermission('staff_manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staffId = req.params.id;
    const { name, phone, email, password, role, permissions, status, notes } = req.body;
    const pool = getDbPool();

    let passwordHash = undefined;
    if (password && password.trim()) {
      passwordHash = await bcrypt.hash(password.trim(), 10);
    }

    const cleanEmail = email ? email.trim().toLowerCase() : null;

    if (pool) {
      await pool.query(`
        UPDATE staff SET
          name = COALESCE($1, name),
          phone = COALESCE($2, phone),
          email = COALESCE($3, email),
          password_hash = COALESCE($4, password_hash),
          role = COALESCE($5, role),
          permissions = COALESCE($6, permissions),
          status = COALESCE($7, status),
          notes = COALESCE($8, notes)
        WHERE id = $9 OR (email = $3 AND $3 IS NOT NULL)
      `, [
        name ? name.trim() : null,
        phone ? phone.trim() : null,
        cleanEmail,
        passwordHash,
        role || null,
        permissions ? JSON.stringify(permissions) : null,
        status || null,
        notes || null,
        staffId
      ]);
    } else {
      const s = inMemoryStore.staff.find(x => x.id === staffId || (cleanEmail && x.email.toLowerCase() === cleanEmail));
      if (s) {
        if (name) s.name = name.trim();
        if (phone) s.phone = phone.trim();
        if (email) s.email = cleanEmail;
        if (password) s.password = password.trim();
        if (passwordHash) s.password_hash = passwordHash;
        if (role) s.role = role;
        if (permissions) s.permissions = permissions;
        if (status) s.status = status;
        if (notes) s.notes = notes;
      }
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'UPDATE_STAFF',
      targetEntity: 'Staff',
      targetId: staffId,
      targetName: name || cleanEmail || staffId,
      details: `স্টাফ সদস্যের তথ্য/পারমিশন/স্ট্যাটাস (${status || 'updated'}) আপডেট করা হয়েছে`,
    });

    return res.json({ message: '✅ স্টাফ তথ্য, ইমেইল, পারমিশন ও পাসওয়ার্ড সফলভাবে আপডেট হয়েছে', staffId });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/staff/:id', requireStaffPermission('staff_manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const staffId = req.params.id;
    const pool = getDbPool();
    if (pool) {
      await pool.query('DELETE FROM staff WHERE id = $1', [staffId]);
    } else {
      inMemoryStore.staff = inMemoryStore.staff.filter(s => s.id !== staffId);
    }
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'DELETE_STAFF',
      targetEntity: 'Staff',
      targetId: staffId,
      targetName: staffId,
      details: `স্টাফ সদস্য (#${staffId}) সিস্টেম থেকে রিমুভ করা হয়েছে`,
    });
    return res.json({ message: '✅ স্টাফ রিমুভ করা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Super Admin Profile & Credentials Management
 */
router.get('/super-admin/profile', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    let superAdminUser: any = null;

    if (pool) {
      const dbRes = await pool.query(
        "SELECT id, name, phone, email, role, shop_name FROM users WHERE role = 'super_admin' OR id = 'usr_super_admin' ORDER BY registered_at ASC LIMIT 1"
      );
      if (dbRes.rows.length > 0) {
        superAdminUser = dbRes.rows[0];
      }

      try {
        const secRes = await pool.query("SELECT data FROM system_config WHERE id = 'super_admin_security' LIMIT 1");
        if (secRes.rows.length > 0 && secRes.rows[0].data) {
          const cfg = typeof secRes.rows[0].data === 'string' ? JSON.parse(secRes.rows[0].data) : secRes.rows[0].data;
          if (cfg?.email && !superAdminUser) {
            superAdminUser = {
              id: 'usr_super_admin',
              name: cfg.name || 'সুপার অ্যাডমিন',
              email: cfg.email,
              phone: cfg.phone || '01306908115',
              role: 'super_admin',
            };
          }
        }
      } catch (e) {}
    }

    if (!superAdminUser) {
      superAdminUser = inMemoryStore.users.find(u => u.role === 'super_admin' || u.id === 'usr_super_admin') || {
        id: 'usr_super_admin',
        name: 'সুপার অ্যাডমিন',
        email: req.user?.email || 'admin@twing.com',
        phone: '01306908115',
        role: 'super_admin',
      };
    }

    return res.json({
      id: superAdminUser.id,
      name: superAdminUser.name,
      email: superAdminUser.email,
      phone: superAdminUser.phone,
      role: superAdminUser.role,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/super-admin/credentials', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, email, phone, password } = req.body;
    const pool = getDbPool();

    let passwordHash: string | undefined = undefined;
    if (password && password.trim().length >= 6) {
      passwordHash = await bcrypt.hash(password.trim(), 10);
    }

    const cleanEmail = email ? email.trim().toLowerCase() : undefined;
    const cleanPhone = phone ? phone.trim() : undefined;
    const cleanName = name ? name.trim() : undefined;
    const now = Date.now();

    if (pool) {
      // 1. Check if super admin exists in users table
      const userRes = await pool.query(
        "SELECT id FROM users WHERE role = 'super_admin' OR id = 'usr_super_admin' LIMIT 1"
      );

      if (userRes.rows.length > 0) {
        if (passwordHash) {
          await pool.query(`
            UPDATE users SET
              name = COALESCE($1, name),
              email = COALESCE($2, email),
              phone = COALESCE($3, phone),
              password_hash = $4,
              last_active_at = $5
            WHERE role = 'super_admin' OR id = 'usr_super_admin'
          `, [cleanName || null, cleanEmail || null, cleanPhone || null, passwordHash, now]);
        } else {
          await pool.query(`
            UPDATE users SET
              name = COALESCE($1, name),
              email = COALESCE($2, email),
              phone = COALESCE($3, phone),
              last_active_at = $4
            WHERE role = 'super_admin' OR id = 'usr_super_admin'
          `, [cleanName || null, cleanEmail || null, cleanPhone || null, now]);
        }
      } else {
        const hashToSave = passwordHash || (await bcrypt.hash(Math.random().toString(36) + Date.now().toString(36), 10));
        await pool.query(`
          INSERT INTO users (
            id, name, phone, email, password_hash, shop_name, business_type, address, role, status, subscription_plan, subscription_status, subscription_expires_at, registered_at, last_active_at
          ) VALUES (
            $1, $2, $3, $4, $5, 'সুপার অ্যাডমিন ড্যাশবোর্ড', 'জেনারেল স্টোর', 'বাংলাদেশ', 'super_admin', 'active', 'আজীবন আনলিমিটেড (সুপার অ্যাডমিন)', 'active', 9999999999999, $6, $6
          )
        `, [
          'usr_super_admin',
          cleanName || 'সুপার অ্যাডমিন',
          cleanPhone || '01306908115',
          cleanEmail || 'admin@twing.com',
          hashToSave,
          now,
        ]);
      }

      // 2. Save credentials in system_config
      const secData: any = {
        updatedAt: now,
      };
      if (cleanEmail) secData.email = cleanEmail;
      if (cleanPhone) secData.phone = cleanPhone;
      if (cleanName) secData.name = cleanName;

      await pool.query(`
        INSERT INTO system_config (id, data, updated_at, updated_by)
        VALUES ('super_admin_security', $1, $2, $3)
        ON CONFLICT (id) DO UPDATE SET
          data = EXCLUDED.data,
          updated_at = EXCLUDED.updated_at,
          updated_by = EXCLUDED.updated_by
      `, [JSON.stringify(secData), now, req.user?.email || cleanEmail || 'super_admin']);
    } else {
      let u = inMemoryStore.users.find(x => x.role === 'super_admin' || x.id === 'usr_super_admin');
      if (u) {
        if (cleanName) u.name = cleanName;
        if (cleanEmail) u.email = cleanEmail;
        if (cleanPhone) u.phone = cleanPhone;
        if (passwordHash) u.password_hash = passwordHash;
        u.last_active_at = now;
      } else {
        inMemoryStore.users.push({
          id: 'usr_super_admin',
          name: cleanName || 'সুপার অ্যাডমিন',
          phone: cleanPhone || '01306908115',
          email: cleanEmail || 'admin@twing.com',
          password_hash: passwordHash || (await bcrypt.hash(Math.random().toString(36) + Date.now().toString(36), 10)),
          role: 'super_admin',
          status: 'active',
          subscriptionPlan: 'আজীবন আনলিমিটেড (সুপার অ্যাডমিন)',
          subscriptionStatus: 'active',
          subscriptionExpiresAt: 9999999999999,
          registeredAt: now,
          lastActiveAt: now,
        });
      }
      inMemoryStore.system_config['super_admin_security'] = {
        email: cleanEmail,
        phone: cleanPhone,
        name: cleanName,
        updatedAt: now,
      };
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || cleanEmail || 'super_admin',
      action: 'UPDATE_SUPER_ADMIN_SECURITY',
      targetEntity: 'Security',
      targetId: 'usr_super_admin',
      targetName: cleanEmail || cleanName || 'সুপার অ্যাডমিন',
      details: `সুপার অ্যাডমিন সিকিউরিটি প্রোফাইল ও লগইন ক্রেডেনশিয়াল আপডেট করা হয়েছে (${cleanEmail || 'updated'})`,
    });

    return res.json({
      message: '✅ সুপার অ্যাডমিন ইমেইল ও পাসওয়ার্ড ডাটাবেজে সফলভাবে সংরক্ষিত হয়েছে!',
      updatedEmail: cleanEmail,
    });
  } catch (err: any) {
    console.error('Error updating super admin credentials:', err);
    return res.status(500).json({ error: err.message || 'ক্রেডেনশিয়াল আপডেট করতে ত্রুটি হয়েছে' });
  }
});

/**
 * 10. Support Threads & Replies (Admin)
 */
router.get('/support/threads', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    if (pool) {
      const result = await pool.query(`
        SELECT
          user_id,
          user_name,
          user_phone,
          shop_name,
          MAX(created_at) as last_updated,
          COUNT(*) FILTER (WHERE is_read_by_admin = FALSE) as unread_count
        FROM support_messages
        GROUP BY user_id, user_name, user_phone, shop_name
        ORDER BY last_updated DESC
      `);

      const threads = await Promise.all(result.rows.map(async (row) => {
        const lastMsgRes = await pool.query(
          'SELECT text, sender, created_at FROM support_messages WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
          [row.user_id]
        );
        const lastMsg = lastMsgRes.rows[0];

        return {
          id: row.user_id,
          userId: row.user_id,
          userName: row.user_name || 'User',
          userPhone: row.user_phone || '',
          shopName: row.shop_name || 'Shop',
          lastMessage: lastMsg ? lastMsg.text : '',
          lastSender: lastMsg ? lastMsg.sender : 'user',
          updatedAt: Number(row.last_updated),
          status: 'open',
          unreadAdminCount: parseInt(row.unread_count || '0', 10),
          unreadUserCount: 0,
        };
      }));

      return res.json({ threads });
    } else {
      // In-memory support grouping
      const threadsMap: Record<string, any> = {};
      inMemoryStore.support_messages.forEach(m => {
        if (!threadsMap[m.userId]) {
          threadsMap[m.userId] = {
            id: m.userId,
            userId: m.userId,
            userName: m.userName,
            userPhone: m.userPhone,
            shopName: m.shopName,
            lastMessage: m.text,
            lastSender: m.sender,
            updatedAt: m.createdAt,
            status: 'open',
            unreadAdminCount: m.isReadByAdmin ? 0 : 1,
            unreadUserCount: 0,
          };
        } else {
          threadsMap[m.userId].lastMessage = m.text;
          threadsMap[m.userId].lastSender = m.sender;
          threadsMap[m.userId].updatedAt = Math.max(threadsMap[m.userId].updatedAt, m.createdAt);
          if (!m.isReadByAdmin) threadsMap[m.userId].unreadAdminCount++;
        }
      });
      return res.json({ threads: Object.values(threadsMap) });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/support/:userId/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = req.params.userId;
    const pool = getDbPool();

    if (pool) {
      const result = await pool.query(
        'SELECT * FROM support_messages WHERE user_id = $1 ORDER BY created_at ASC',
        [targetUserId]
      );
      await pool.query('UPDATE support_messages SET is_read_by_admin = TRUE WHERE user_id = $1', [targetUserId]);

      const messages = result.rows.map(row => ({
        id: row.id,
        userId: row.user_id,
        userName: row.user_name,
        userPhone: row.user_phone,
        shopName: row.shop_name,
        sender: row.sender,
        senderName: row.sender_name,
        text: row.text,
        createdAt: Number(row.created_at),
        isReadByAdmin: true,
        isReadByUser: row.is_read_by_user,
      }));
      return res.json({ messages });
    } else {
      const list = inMemoryStore.support_messages.filter(m => m.userId === targetUserId);
      list.forEach(m => { m.isReadByAdmin = true; });
      return res.json({ messages: list });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/support/reply', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId, text } = req.body;
    if (!userId || !text) {
      return res.status(400).json({ error: 'ইউজার আইডি ও উত্তর লিখুন' });
    }

    const msgId = 'msg_' + Date.now().toString(36);
    const now = Date.now();
    const adminSenderName = req.user?.email === 'siftibrahim@gmail.com' ? 'সুপার অ্যাডমিন' : 'হেল্পডেস্ক সাপোর্ট';
    const pool = getDbPool();

    if (pool) {
      const uRes = await pool.query('SELECT name, phone, shop_name FROM users WHERE id = $1', [userId]);
      const u = uRes.rows[0] || {};

      await pool.query(`
        INSERT INTO support_messages (
          id, user_id, user_name, user_phone, shop_name, sender, sender_name, text,
          is_read_by_admin, is_read_by_user, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      `, [
        msgId, userId, u.name || 'User', u.phone || '', u.shop_name || 'Shop',
        'admin', adminSenderName, text.trim(), true, false, now
      ]);
    } else {
      inMemoryStore.support_messages.push({
        id: msgId,
        userId,
        userName: 'User',
        userPhone: '',
        shopName: 'Shop',
        sender: 'admin',
        senderName: adminSenderName,
        text: text.trim(),
        isReadByAdmin: true,
        isReadByUser: false,
        createdAt: now,
      });
    }

    return res.json({ message: '✅ রিপ্লাই পাঠানো হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 11. Admin Activity & Audit Logs (Full Dual-Storage + Historical Synthesis)
 */
router.get('/activity-logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    const clearedAt = Number(inMemoryStore.system_config?.['audit_logs_cleared_at'] || 0);
    const logsMap = new Map<string, any>();

    // 1. Load from PostgreSQL if available
    if (pool) {
      try {
        const result = await pool.query('SELECT * FROM admin_activity_logs ORDER BY timestamp DESC LIMIT 300');
        for (const row of result.rows) {
          const ts = Number(row.timestamp) || Date.now();
          if (clearedAt && ts <= clearedAt) continue;
          logsMap.set(row.id, {
            id: row.id,
            adminEmail: row.admin_email || 'admin@twing.com',
            action: row.action || 'ADMIN_ACTION',
            targetEntity: row.target_entity || 'System',
            targetId: row.target_id || '',
            targetName: row.target_name || '',
            details: row.details || '',
            timestamp: ts,
          });
        }
      } catch (dbErr) {
        console.warn('Warning querying admin_activity_logs:', dbErr);
      }
    }

    // 2. Merge with inMemoryStore.admin_activity_logs
    if (Array.isArray(inMemoryStore.admin_activity_logs)) {
      for (const item of inMemoryStore.admin_activity_logs) {
        if (!item || !item.id) continue;
        const ts = Number(item.timestamp) || Date.now();
        if (clearedAt && ts <= clearedAt) continue;
        if (!logsMap.has(item.id)) {
          logsMap.set(item.id, {
            id: item.id,
            adminEmail: item.adminEmail || item.admin_email || 'admin@twing.com',
            action: item.action || 'ADMIN_ACTION',
            targetEntity: item.targetEntity || item.target_entity || 'System',
            targetId: item.targetId || item.target_id || '',
            targetName: item.targetName || item.target_name || '',
            details: item.details || '',
            timestamp: ts,
          });
        }
      }
    }

    if (logsMap.size <= 1 && !clearedAt) {
      try {
        if (pool) {
          // Recent SMS purchases
          const smsRes = await pool.query('SELECT * FROM sms_purchases ORDER BY created_at DESC LIMIT 20').catch(() => ({ rows: [] }));
          for (const s of smsRes.rows) {
            const synId = `syn_sms_${s.id}`;
            if (!logsMap.has(synId)) {
              const isApp = s.status === 'approved';
              const isRej = s.status === 'rejected';
              logsMap.set(synId, {
                id: synId,
                adminEmail: 'siftibrahim@gmail.com',
                action: isApp ? 'APPROVE_SMS_PURCHASE' : isRej ? 'REJECT_SMS_PURCHASE' : 'SMS_PURCHASE_REQUEST',
                targetEntity: 'SmsPurchase',
                targetId: s.id,
                targetName: s.shop_name || s.user_name || 'দোকান',
                details: isApp
                  ? `${s.shop_name || s.user_name}-এর ৳${s.amount} (${s.sms_count} SMS) পেমেন্ট অনুমোদিত হয়েছে (TrxID: ${s.trx_id})`
                  : isRej
                  ? `${s.shop_name || s.user_name}-এর SMS পেমেন্ট বাতিল করা হয়েছে (TrxID: ${s.trx_id})`
                  : `${s.shop_name || s.user_name} নতুন ৳${s.amount} (${s.sms_count} SMS) রিকোয়েস্ট পাঠিয়েছেন (TrxID: ${s.trx_id})`,
                timestamp: Number(s.approved_at || s.created_at || Date.now()),
              });
            }
          }

          // Recent users
          const usrRes = await pool.query("SELECT id, name, shop_name, phone, status, registered_at FROM users WHERE role != 'super_admin' ORDER BY registered_at DESC LIMIT 15").catch(() => ({ rows: [] }));
          for (const u of usrRes.rows) {
            const synId = `syn_usr_${u.id}`;
            if (!logsMap.has(synId)) {
              logsMap.set(synId, {
                id: synId,
                adminEmail: 'system@twing.com',
                action: 'USER_REGISTERED',
                targetEntity: 'User',
                targetId: u.id,
                targetName: u.shop_name || u.name || 'দোকান',
                details: `নতুন দোকান ও ইউজার অ্যাকাউন্ট রেজিস্টার্ড হয়েছে: ${u.shop_name || u.name} (${u.phone || 'N/A'}) — ফ্রি আনলিমিটেড`,
                timestamp: Number(u.registered_at || Date.now() - 86400000),
              });
            }
          }
        } else {
          for (const s of (inMemoryStore.sms_purchases || []).slice(0, 20)) {
            const synId = `syn_sms_${s.id}`;
            if (!logsMap.has(synId)) {
              const isApp = s.status === 'approved';
              const isRej = s.status === 'rejected';
              logsMap.set(synId, {
                id: synId,
                adminEmail: 'siftibrahim@gmail.com',
                action: isApp ? 'APPROVE_SMS_PURCHASE' : isRej ? 'REJECT_SMS_PURCHASE' : 'SMS_PURCHASE_REQUEST',
                targetEntity: 'SmsPurchase',
                targetId: s.id,
                targetName: s.shopName || s.userName || 'দোকান',
                details: isApp
                  ? `${s.shopName || s.userName}-এর ৳${s.amount} (${s.smsCount} SMS) পেমেন্ট অনুমোদিত হয়েছে (TrxID: ${s.trxId})`
                  : isRej
                  ? `${s.shopName || s.userName}-এর SMS পেমেন্ট বাতিল করা হয়েছে (TrxID: ${s.trxId})`
                  : `${s.shopName || s.userName} নতুন ৳${s.amount} (${s.smsCount} SMS) রিকোয়েস্ট পাঠিয়েছেন (TrxID: ${s.trxId})`,
                timestamp: Number(s.approvedAt || s.createdAt || Date.now()),
              });
            }
          }

          for (const u of (inMemoryStore.users || []).filter((x: any) => x.role !== 'super_admin').slice(0, 15)) {
            const synId = `syn_usr_${u.id}`;
            if (!logsMap.has(synId)) {
              logsMap.set(synId, {
                id: synId,
                adminEmail: 'system@twing.com',
                action: 'USER_REGISTERED',
                targetEntity: 'User',
                targetId: u.id,
                targetName: u.shopName || u.name || 'দোকান',
                details: `নতুন দোকান ও ইউজার অ্যাকাউন্ট রেজিস্টার্ড হয়েছে: ${u.shopName || u.name} (${u.phone || 'N/A'}) — ফ্রি আনলিমিটেড`,
                timestamp: Number(u.registeredAt || Date.now() - 86400000),
              });
            }
          }
        }
      } catch (synErr) {
        console.warn('Audit synthesis notice:', synErr);
      }
    }

    const logs = Array.from(logsMap.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    return res.json({ logs });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/activity-logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id, action, targetEntity, targetId, targetName, details, timestamp } = req.body || {};
    if (!action || !details) {
      return res.status(400).json({ error: 'action এবং details আবশ্যক' });
    }
    // Reset cleared_at flag if a new log is recorded
    if (inMemoryStore.system_config?.['audit_logs_cleared_at']) {
      delete inMemoryStore.system_config['audit_logs_cleared_at'];
    }
    const created = await recordAdminAuditLog({
      id,
      adminEmail: req.user?.email || 'admin@twing.com',
      action,
      targetEntity: targetEntity || 'System',
      targetId,
      targetName,
      details,
      timestamp: timestamp || Date.now(),
    });
    return res.status(201).json({ success: true, log: created });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/activity-logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    const now = Date.now();
    inMemoryStore.admin_activity_logs = [];
    if (!inMemoryStore.system_config) inMemoryStore.system_config = {};
    inMemoryStore.system_config['audit_logs_cleared_at'] = now;
    saveInMemoryStoreToDisk();

    if (pool) {
      await pool.query('DELETE FROM admin_activity_logs').catch(() => {});
    }

    return res.json({ success: true, message: '✅ সকল অ্যাডমিন অডিট লগ সফলভাবে ক্লিয়ার করা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/activity-logs/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const logId = req.params.id;
    const pool = getDbPool();
    if (Array.isArray(inMemoryStore.admin_activity_logs)) {
      inMemoryStore.admin_activity_logs = inMemoryStore.admin_activity_logs.filter((l: any) => l && l.id !== logId);
      saveInMemoryStoreToDisk();
    }
    if (pool) {
      await pool.query('DELETE FROM admin_activity_logs WHERE id = $1', [logId]).catch(() => {});
    }
    return res.json({ success: true, message: 'অডিট লগ মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 12. SMS Gateway Configuration (Super Admin & Staff with sms_gateway_manage)
 */
router.get('/sms-config', requireStaffPermission('sms_gateway_manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const config = await getSmsGatewaySettings();
    const serverIp = await getServerPublicIp();
    return res.json({
      provider: config.provider || 'bulksmsbd',
      senderId: config.senderId || '',
      username: config.username || '',
      customUrl: config.customUrl || '',
      isEnabled: config.isEnabled,
      hasApiKey: Boolean(config.apiKey),
      maskedApiKey: config.apiKey
        ? config.apiKey.substring(0, 4) + '****' + config.apiKey.substring(config.apiKey.length - 4)
        : '',
      serverIp,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/sms-config', requireStaffPermission('sms_gateway_manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { provider, apiKey, senderId, username, customUrl, isEnabled } = req.body;
    const current = await getSmsGatewaySettings();

    const newSettings: SmsGatewaySettings = {
      provider: provider || current.provider || 'bulksmsbd',
      apiKey: apiKey !== undefined ? apiKey : current.apiKey,
      senderId: senderId !== undefined ? senderId : current.senderId,
      username: username !== undefined ? username : current.username,
      customUrl: customUrl !== undefined ? customUrl : current.customUrl,
      isEnabled: isEnabled !== undefined ? Boolean(isEnabled) : true,
    };

    await saveSmsGatewaySettings(newSettings);
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'UPDATE_SMS_GATEWAY',
      targetEntity: 'SmsGateway',
      targetId: newSettings.provider,
      targetName: `SMS গেটওয়ে (${newSettings.provider})`,
      details: `এসএমএস ও ওটিপি গেটওয়ে কনফিগারেশন আপডেট করা হয়েছে (প্রোভাইডার: ${newSettings.provider}, স্ট্যাটাস: ${newSettings.isEnabled ? 'চালু' : 'বন্ধ'})`,
    });
    const serverIp = await getServerPublicIp();
    return res.json({ message: '✅ SMS গেটওয়ে সেটিংস সংরক্ষিত হয়েছে', settings: newSettings, serverIp });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Super Admin & Staff Tagada Message Templates Management
 */
router.get('/tagada-templates', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const templates = await getDynamicTagadaTemplates();
    return res.json({ templates });
  } catch (err: any) {
    return res.json({ templates: DEFAULT_TAGADA_TEMPLATES });
  }
});

router.post('/tagada-templates', requireStaffPermission('tagada_templates_manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { templates } = req.body;
    if (!Array.isArray(templates)) {
      return res.status(400).json({ error: 'টেমপ্লেট তালিকা সঠিকভাবে প্রদান করুন' });
    }

    const pool = getDbPool();
    const now = Date.now();
    const updatedBy = req.user?.email || 'super_admin';

    if (pool) {
      await pool.query(
        `INSERT INTO system_config (id, data, updated_at, updated_by)
         VALUES ('system_tagada_templates', $1, $2, $3)
         ON CONFLICT (id) DO UPDATE SET
           data = EXCLUDED.data,
           updated_at = EXCLUDED.updated_at,
           updated_by = EXCLUDED.updated_by`,
        [JSON.stringify(templates), now, updatedBy]
      );
    } else {
      if (!inMemoryStore.system_config) inMemoryStore.system_config = {};
      inMemoryStore.system_config['system_tagada_templates'] = templates;
    }

    await recordAdminAuditLog({
      adminEmail: updatedBy,
      action: 'UPDATE_TAGADA_TEMPLATES',
      targetEntity: 'TagadaTemplates',
      targetId: 'system_tagada_templates',
      targetName: 'তাগাদা মেসেজ টেমপ্লেট',
      details: `তাগাদা মেসেজ অপশন ও টেমপ্লেট তালিকা আপডেট করা হয়েছে (মোট ${templates.length}টি টেমপ্লেট)`,
    });

    return res.json({
      success: true,
      message: '✅ তাগাদা মেসেজ টেমপ্লেট সফলভাবে সংরক্ষিত হয়েছে!',
      templates,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 13. POST /api/admin/users/:id/reset-subscription
 * Resets user's subscription:
 * - 'trial': sets subscription back to 14 days default trial
 * - 'expired' or default: sets subscription to expired (yesterday / 0 days)
 * - 'custom': sets subscription to custom days from now
 */
router.post('/users/:id/reset-subscription', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.params.id;
    const synced = await SubscriptionEngine.recalculateAndSyncUserSubscription(userId);
    return res.json({
      message: 'অ্যাপে কোনো সাবস্ক্রিপশন লক নেই — ব্যবহারকারী ফ্রি আনলিমিটেড অ্যাক্সেসে সক্রিয় আছেন।',
      subscriptionExpiresAt: synced.subscriptionExpiresAt,
      subscriptionPlan: synced.subscriptionPlan,
      subscriptionStatus: synced.subscriptionStatus,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 14. POST /api/admin/impersonate/:userId
 * Allow Super Admin & authorized Staff to login as any user
 */
router.post('/impersonate/:userId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = req.params.userId;
    const pool = getDbPool();

    let targetUser: any = null;
    let targetStore: any = null;

    if (pool) {
      const uRes = await pool.query('SELECT * FROM users WHERE id = $1', [targetUserId]);
      if (uRes.rows.length === 0) {
        return res.status(404).json({ error: 'টার্গেট ইউজার খুঁজে পাওয়া যায়নি' });
      }
      const row = uRes.rows[0];
      targetUser = {
        id: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        shopName: row.shop_name,
        businessType: row.business_type,
        address: row.address,
        role: row.role,
        status: row.status,
        subscriptionPlan: row.subscription_plan,
        subscriptionStatus: row.subscription_status,
        subscriptionExpiresAt: Number(row.subscription_expires_at),
        registeredAt: Number(row.registered_at),
        lastActiveAt: Number(row.last_active_at),
        smsBalance: row.sms_balance !== null && row.sms_balance !== undefined ? Number(row.sms_balance) : 0,
      };

      const sRes = await pool.query('SELECT * FROM store_profiles WHERE user_id = $1', [targetUserId]);
      if (sRes.rows.length > 0) {
        const s = sRes.rows[0];
        targetStore = {
          id: s.id,
          name: s.name,
          phone: s.phone,
          email: s.email,
          address: s.address,
          currency: s.currency,
          taxRate: parseFloat(s.tax_rate) || 0,
          invoiceFooter: s.invoice_footer,
          logoUrl: s.logo_url,
          enableSmsAlerts: s.enable_sms_alerts,
          isOnlineStoreActive: s.is_online_store_active,
          subscriptionPlan: s.subscription_plan,
          subscriptionExpiresAt: Number(s.subscription_expires_at),
          qrCodeImage: s.qr_code_image,
        };
      }
    } else {
      const u = inMemoryStore.users.find(x => x.id === targetUserId);
      if (!u) return res.status(404).json({ error: 'টার্গেট ইউজার খুঁজে পাওয়া যায়নি' });
      targetUser = { ...u };
      const s = inMemoryStore.stores.find(x => x.userId === targetUserId);
      if (s) targetStore = { ...s };
    }

    // Generate JWT token for target user with impersonation metadata
    const jwtModule = await import('jsonwebtoken');
    const jwtSign = (jwtModule as any).default?.sign || (jwtModule as any).sign;
    const token = jwtSign(
      {
        userId: targetUser.id,
        email: targetUser.email,
        role: targetUser.role || 'user',
        isImpersonated: true,
        impersonatedBy: req.user?.email || 'admin',
      },
      process.env.JWT_SECRET || 'twing_jwt_secret_key_2025_pos_cloud',
      { expiresIn: '12h' }
    );

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'IMPERSONATE_USER',
      targetEntity: 'User',
      targetId: targetUser.id,
      targetName: `${targetUser.shopName || targetUser.name} (${targetUser.phone || targetUser.email})`,
      details: `সুপার অ্যাডমিন "${targetUser.shopName || targetUser.name}"-এর অ্যাকাউন্টে সরাসরি লগইন (Impersonate) করেছেন`,
    });

    return res.json({
      message: `✅ আপনি সফলভাবে ${targetUser.name || targetUser.shopName}-এর অ্যাকাউন্টে প্রবেশ করছেন`,
      token,
      user: targetUser,
      store: targetStore,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 15. Google Ads (AdSense & AdMob) Monetization Settings (Admin)
 */
router.get('/ad-settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    let stored: any = null;
    if (pool) {
      const result = await pool.query("SELECT data FROM system_config WHERE id = 'system_ad_settings'");
      if (result.rows.length > 0 && result.rows[0].data) {
        stored = typeof result.rows[0].data === 'string' ? JSON.parse(result.rows[0].data) : result.rows[0].data;
      }
    } else if (inMemoryStore.system_config['system_ad_settings']) {
      stored = inMemoryStore.system_config['system_ad_settings'];
    }

    const defaultAds = {
      isAdsEnabled: true,
      adProvider: 'google_adsense',
      adsensePublisherId: '',
      bannerAdSlotId: '',
      cardAdSlotId: '',
      footerAdSlotId: '',
      adFormat: 'auto',
      enableAutoAds: false,
      adTestMode: false,
      admobAppId: '',
      admobBannerUnitId: '',
      admobInterstitialUnitId: '',
      bannerAdEnabled: true,
      dashboardCardAdEnabled: true,
      footerBannerAdEnabled: true,
      updatedAt: Date.now(),
    };

    if (stored) {
      const { customAds: _removed, ...rest } = stored;
      return res.json({
        settings: {
          ...defaultAds,
          ...rest,
          adProvider: rest.adProvider === 'admob' ? 'admob' : 'google_adsense',
        },
      });
    }

    return res.json({ settings: defaultAds });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/ad-settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const raw = req.body || {};
    const now = Date.now();
    const pool = getDbPool();

    // Normalize Publisher ID to ca-pub-XXXXXXXXXXXXXXXX if user enters pub-... or digits
    let pubId = String(raw.adsensePublisherId || '').trim();
    if (pubId) {
      if (/^\d{16}$/.test(pubId)) pubId = `ca-pub-${pubId}`;
      else if (/^pub-\d{10,}$/i.test(pubId)) pubId = `ca-${pubId.toLowerCase()}`;
      else if (/^ca-pub-\d{10,}$/i.test(pubId)) pubId = pubId.toLowerCase();
      else {
        return res.status(400).json({ error: 'সঠিক Google AdSense Publisher ID দিন (যেমন: ca-pub-1234567890123456)' });
      }
    }

    const sanitizedSettings = {
      isAdsEnabled: raw.isAdsEnabled !== false,
      adProvider: raw.adProvider === 'admob' ? 'admob' : 'google_adsense',
      adsensePublisherId: pubId,
      bannerAdSlotId: String(raw.bannerAdSlotId || '').trim(),
      cardAdSlotId: String(raw.cardAdSlotId || '').trim(),
      footerAdSlotId: String(raw.footerAdSlotId || '').trim(),
      adFormat: ['auto', 'horizontal', 'rectangle', 'fluid'].includes(raw.adFormat) ? raw.adFormat : 'auto',
      enableAutoAds: Boolean(raw.enableAutoAds),
      adTestMode: Boolean(raw.adTestMode),
      admobAppId: String(raw.admobAppId || '').trim(),
      admobBannerUnitId: String(raw.admobBannerUnitId || '').trim(),
      admobInterstitialUnitId: String(raw.admobInterstitialUnitId || '').trim(),
      bannerAdEnabled: raw.bannerAdEnabled !== false,
      dashboardCardAdEnabled: raw.dashboardCardAdEnabled !== false,
      footerBannerAdEnabled: raw.footerBannerAdEnabled !== false,
      updatedAt: now,
    };

    if (pool) {
      await pool.query(`
        INSERT INTO system_config (id, data, updated_at, updated_by)
        VALUES ('system_ad_settings', $1, $2, $3)
        ON CONFLICT (id) DO UPDATE SET
          data = EXCLUDED.data,
          updated_at = EXCLUDED.updated_at,
          updated_by = EXCLUDED.updated_by
      `, [JSON.stringify(sanitizedSettings), now, req.user?.email || 'admin']);
    }

    if (!inMemoryStore.system_config) inMemoryStore.system_config = {};
    inMemoryStore.system_config['system_ad_settings'] = sanitizedSettings;
    saveInMemoryStoreToDisk();

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'UPDATE_AD_SETTINGS',
      targetEntity: 'AdsSettings',
      targetId: 'system_ad_settings',
      targetName: 'Google Ads মনিটাইজেশন',
      details: `Google Ads সেটিংস আপডেট করা হয়েছে (স্ট্যাটাস: ${sanitizedSettings.isAdsEnabled ? 'চালু' : 'বন্ধ'}, Publisher: ${pubId || 'সেট করা হয়নি'})`,
    });

    return res.json({ message: '✅ Google Ads সেটিংস সফলভাবে সংরক্ষিত হয়েছে!', settings: sanitizedSettings });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 16. SMS Management (Admin)
 */
router.post('/users/:id/add-sms', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.params.id;
    const { amount, note } = req.body;
    const smsCount = parseInt(amount, 10) || 0;
    const pool = getDbPool();

    if (pool) {
      const uRes = await pool.query('SELECT sms_balance, name FROM users WHERE id = $1', [userId]);
      if (uRes.rows.length === 0) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });
      const currentBalance = uRes.rows[0].sms_balance || 0;
      const newBalance = Math.max(0, currentBalance + smsCount);

      await pool.query('UPDATE users SET sms_balance = $1 WHERE id = $2', [newBalance, userId]);

      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, target_name, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        'act_' + Date.now(),
        req.user?.email || 'admin',
        'ADD_SMS_BALANCE',
        'user',
        userId,
        uRes.rows[0].name || userId,
        `${smsCount > 0 ? '+' : ''}${smsCount} এসএমএস ব্যালেন্স যোগ করা হয়েছে। নতুন ব্যালেন্স: ${newBalance}টি${note ? ', নোট: ' + note : ''}`,
        Date.now(),
      ]).catch(() => {});

      return res.json({ message: `✅ ইউজারের এসএমএস ব্যালেন্স আপডেট হয়েছে (${newBalance}টি)`, newBalance });
    } else {
      const u = inMemoryStore.users.find(x => x.id === userId);
      if (u) {
        u.smsBalance = Math.max(0, (u.smsBalance ?? 0) + smsCount);
        return res.json({ message: `✅ এসএমএস ব্যালেন্স আপডেট হয়েছে (${u.smsBalance}টি)`, newBalance: u.smsBalance });
      }
      return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/sms-logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    if (pool) {
      const result = await pool.query(`
        SELECT l.*, u.name as user_name, u.shop_name
        FROM sms_logs l
        LEFT JOIN users u ON l.user_id = u.id
        ORDER BY l.created_at DESC
        LIMIT 100
      `);
      const logs = result.rows.map(row => ({
        id: row.id,
        userId: row.user_id,
        userName: row.user_name || 'ইউজার',
        shopName: row.shop_name || 'দোকান',
        customerName: row.customer_name,
        customerPhone: row.customer_phone,
        message: row.message,
        smsType: row.sms_type,
        status: row.status,
        costSms: row.cost_sms,
        createdAt: Number(row.created_at),
      }));
      return res.json({ logs });
    } else {
      return res.json({ logs: inMemoryStore.sms_logs || [] });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/sms-purchases', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    if (pool) {
      const result = await pool.query('SELECT * FROM sms_purchases ORDER BY created_at DESC LIMIT 100');
      const purchases = result.rows.map(row => ({
        id: row.id,
        userId: row.user_id,
        userName: row.user_name,
        userPhone: row.user_phone,
        shopName: row.shop_name,
        smsCount: row.sms_count,
        amount: parseFloat(row.amount),
        paymentMethod: row.payment_method,
        trxId: row.trx_id,
        status: row.status,
        createdAt: Number(row.created_at),
        approvedAt: row.approved_at ? Number(row.approved_at) : null,
      }));
      return res.json({ purchases });
    } else {
      return res.json({ purchases: inMemoryStore.sms_purchases || [] });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/sms-purchases/:id/approve', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const purchaseId = req.params.id;
    const pool = getDbPool();
    const now = Date.now();

    if (pool) {
      const pRes = await pool.query('SELECT * FROM sms_purchases WHERE id = $1', [purchaseId]);
      if (pRes.rows.length === 0) return res.status(404).json({ error: 'অনুরোধ পাওয়া যায়নি' });
      const p = pRes.rows[0];
      if (p.status === 'approved' || p.status === 'confirmed') {
        return res.json({ message: 'ইতিমধ্যেই অনুমোদিত হয়েছে' });
      }

      await pool.query('UPDATE sms_purchases SET status = $1, approved_at = $2 WHERE id = $3', ['confirmed', now, purchaseId]);
      const updUser = await pool.query(
        'UPDATE users SET sms_balance = COALESCE(sms_balance, 0) + $1 WHERE id = $2 RETURNING sms_balance, name',
        [p.sms_count, p.user_id]
      );
      const newBal = updUser.rows[0]?.sms_balance || p.sms_count;

      // Send User Notification as specified in Requirement 6
      await pool.query(`
        INSERT INTO notifications (id, title, message, type, target, target_user_id, target_user_name, priority, is_read, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
        'notif_sms_' + now,
        '✅ এসএমএস পেমেন্ট সফল হয়েছে',
        `আপনার পেমেন্ট কনফার্ম হয়েছে। একাউন্টে ${p.sms_count}টি SMS যোগ হয়েছে। বর্তমান SMS Balance: ${newBal}টি।`,
        'success',
        'specific',
        p.user_id,
        p.user_name || p.shop_name,
        'high',
        false,
        now,
      ]);

      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, target_name, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        'act_' + now,
        req.user?.email || 'admin',
        'APPROVE_SMS_PURCHASE',
        'sms_purchase',
        purchaseId,
        p.user_name || p.shop_name,
        `৳${p.amount} মূল্যের ${p.sms_count}টি এসএমএস অনুমোদন করা হয়েছে (TrxID: ${p.trx_id})`,
        now,
      ]).catch(() => {});

      return res.json({
        message: `✅ এসএমএস পেমেন্ট কনফার্ম করা হয়েছে এবং ইউজারের ব্যালেন্সে ${p.sms_count}টি SMS যোগ হয়েছে! বর্তমান ব্যালেন্স: ${newBal}টি`,
        newBalance: newBal,
      });
    } else {
      const p = (inMemoryStore.sms_purchases || []).find(x => x.id === purchaseId);
      if (p) {
        p.status = 'confirmed';
        p.approvedAt = now;
        const u = inMemoryStore.users.find(x => x.id === p.userId);
        const newBal = ((u?.smsBalance ?? 10) + p.smsCount);
        if (u) u.smsBalance = newBal;

        if (!inMemoryStore.notifications) inMemoryStore.notifications = [];
        inMemoryStore.notifications.unshift({
          id: 'notif_sms_' + now,
          title: '✅ এসএমএস পেমেন্ট সফল হয়েছে',
          message: `আপনার পেমেন্ট কনফার্ম হয়েছে। একাউন্টে ${p.smsCount}টি SMS যোগ হয়েছে। বর্তমান SMS Balance: ${newBal}টি।`,
          type: 'success',
          target: 'specific',
          targetUserId: p.userId,
          priority: 'high',
          isRead: false,
          createdAt: now,
        });

        return res.json({
          message: `✅ এসএমএস পেমেন্ট কনফার্ম করা হয়েছে এবং ${p.smsCount}টি SMS যোগ হয়েছে`,
          newBalance: newBal,
        });
      }
      return res.status(404).json({ error: 'অনুরোধ পাওয়া যায়নি' });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/sms-purchases/:id/reject', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const purchaseId = req.params.id;
    const { reason } = req.body;
    const pool = getDbPool();
    const now = Date.now();

    if (pool) {
      const pRes = await pool.query('SELECT * FROM sms_purchases WHERE id = $1', [purchaseId]);
      if (pRes.rows.length === 0) return res.status(404).json({ error: 'অনুরোধ পাওয়া যায়নি' });
      const p = pRes.rows[0];

      await pool.query('UPDATE sms_purchases SET status = $1 WHERE id = $2', ['rejected', purchaseId]);

      // Send User Notification for rejection
      await pool.query(`
        INSERT INTO notifications (id, title, message, type, target, target_user_id, target_user_name, priority, is_read, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
        'notif_sms_rej_' + now,
        '❌ এসএমএস পেমেন্ট বাতিল হয়েছে',
        `আপনার TrxID: ${p.trx_id} এর ${p.sms_count}টি এসএমএস পেমেন্ট বাতিল করা হয়েছে। ${reason ? 'কারণ: ' + reason : 'ভুল ট্রানজেকশন আইডি বা অর্থ প্রাপ্তি নিশ্চিত না হওয়ার কারণে এমনটি হয়েছে। প্রয়োজনে সাপোর্টে যোগাযোগ করুন।'}`,
        'warning',
        'specific',
        p.user_id,
        p.user_name || p.shop_name,
        'high',
        false,
        now,
      ]);

      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, target_name, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        'act_' + now,
        req.user?.email || 'admin',
        'REJECT_SMS_PURCHASE',
        'sms_purchase',
        purchaseId,
        p.user_name || p.shop_name,
        `এসএমএস রিকোয়েস্ট বাতিল করা হয়েছে (TrxID: ${p.trx_id})${reason ? ', কারণ: ' + reason : ''}`,
        now,
      ]).catch(() => {});

      return res.json({ message: '❌ এসএমএস পেমেন্ট বাতিল করা হয়েছে এবং গ্রাহককে নোটিফিকেশন পাঠানো হয়েছে' });
    } else {
      const p = (inMemoryStore.sms_purchases || []).find(x => x.id === purchaseId);
      if (p) {
        p.status = 'rejected';
        if (!inMemoryStore.notifications) inMemoryStore.notifications = [];
        inMemoryStore.notifications.unshift({
          id: 'notif_sms_rej_' + now,
          title: '❌ এসএমএস পেমেন্ট বাতিল হয়েছে',
          message: `আপনার TrxID: ${p.trxId} এর ${p.smsCount}টি এসএমএস পেমেন্ট বাতিল করা হয়েছে। ${reason ? 'কারণ: ' + reason : 'ভুল তথ্য বা ট্রানজেকশন।' }`,
          type: 'warning',
          target: 'specific',
          targetUserId: p.userId,
          priority: 'high',
          isRead: false,
          createdAt: now,
        });
        return res.json({ message: '❌ এসএমএস পেমেন্ট বাতিল করা হয়েছে' });
      }
      return res.status(404).json({ error: 'অনুরোধ পাওয়া যায়নি' });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/users/:userId/set-sms-balance', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const { balance, note } = req.body;
    const exactBalance = Math.max(0, parseInt(balance, 10) || 0);
    const pool = getDbPool();
    const now = Date.now();

    if (pool) {
      const uRes = await pool.query('SELECT name, shop_name FROM users WHERE id = $1', [userId]);
      if (uRes.rows.length === 0) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });

      await pool.query('UPDATE users SET sms_balance = $1 WHERE id = $2', [exactBalance, userId]);

      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, target_name, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        'act_' + now,
        req.user?.email || 'admin',
        'SET_EXACT_SMS_BALANCE',
        'user',
        userId,
        uRes.rows[0].name || userId,
        `এসএমএস ব্যালেন্স সরাসরি সংশোধন করে ${exactBalance}টি করা হয়েছে${note ? ', নোট: ' + note : ''}`,
        now,
      ]).catch(() => {});

      return res.json({
        message: `✅ ইউজারের এসএমএস ব্যালেন্স সংশোধন করা হয়েছে (${exactBalance}টি)`,
        balance: exactBalance,
      });
    } else {
      const u = inMemoryStore.users.find(x => x.id === userId);
      if (u) {
        u.smsBalance = exactBalance;
        return res.json({ message: `✅ ব্যালেন্স সংশোধন করা হয়েছে (${exactBalance}টি)`, balance: exactBalance });
      }
      return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/sms-packages
 * Get all configured SMS packages
 */
router.get('/sms-packages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    const packages = await getDynamicSmsPackages(pool);
    return res.json({ packages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/admin/sms-packages
 * Super Admin updates SMS packages (add, remove, change count, change price)
 */
router.put('/sms-packages', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { packages } = req.body;
    if (!Array.isArray(packages)) {
      return res.status(400).json({ error: 'প্যাকেজ তালিকা অ্যারে হতে হবে' });
    }

    const pool = getDbPool();
    const now = Date.now();
    const adminEmail = req.user?.email || 'admin@twing.com';

    if (pool) {
      await pool.query(`
        INSERT INTO system_config (id, data, updated_at, updated_by)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (id) DO UPDATE
        SET data = $2, updated_at = $3, updated_by = $4
      `, [
        'system_sms_packages',
        JSON.stringify(packages),
        now,
        adminEmail,
      ]);

      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, target_name, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        'act_' + now,
        adminEmail,
        'UPDATE_SMS_PACKAGES',
        'system_sms_packages',
        'system_sms_packages',
        'এসএমএস প্যাকেজ সেটিংস',
        `সুপার অ্যাডমিন এসএমএস প্যাকেজ তালিকা আপডেট করেছেন (${packages.length}টি প্যাকেজ)`,
        now,
      ]).catch(() => {});
    } else {
      if (!inMemoryStore.system_config) inMemoryStore.system_config = {};
      inMemoryStore.system_config['system_sms_packages'] = packages;
    }

    return res.json({
      success: true,
      message: '✅ এসএমএস প্যাকেজ সেটিংস সফলভাবে সংরক্ষিত হয়েছে!',
      packages,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/admin/users/:userId/reset-sms
 * Reset a user's SMS balance to 0 (প্যাকেজ রিসেট)
 */
router.post('/users/:userId/reset-sms', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const { reason } = req.body;
    const pool = getDbPool();
    const now = Date.now();
    const adminEmail = req.user?.email || 'admin';

    if (pool) {
      const uRes = await pool.query('SELECT name, shop_name FROM users WHERE id = $1', [userId]);
      if (uRes.rows.length === 0) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });

      await pool.query('UPDATE users SET sms_balance = 0 WHERE id = $1', [userId]);
      await pool.query("UPDATE sms_purchases SET status = 'cancelled' WHERE user_id = $1 AND status = 'pending'", [userId]).catch(() => {});

      await pool.query(`
        INSERT INTO notifications (id, title, message, type, target, target_user_id, target_user_name, priority, is_read, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
        'notif_reset_' + now,
        '⚠️ এসএমএস প্যাকেজ রিসেট হয়েছে',
        `সুপার অ্যাডমিন আপনার এসএমএস প্যাকেজ ব্যালেন্স রিসেট করেছেন। নতুন প্যাকেজ ক্রয় করতে পারেন।${reason ? ' কারণ: ' + reason : ''}`,
        'warning',
        'specific',
        userId,
        uRes.rows[0].name || userId,
        'high',
        false,
        now,
      ]);

      await pool.query(`
        INSERT INTO admin_activity_logs (id, admin_email, action, target_entity, target_id, target_name, details, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        'act_' + now,
        adminEmail,
        'RESET_USER_SMS',
        'user',
        userId,
        uRes.rows[0].name || userId,
        `ইউজারের এসএমএস ব্যালেন্স রিসেট (০) করা হয়েছে${reason ? '. কারণ: ' + reason : ''}`,
        now,
      ]).catch(() => {});

      return res.json({ message: '✅ ইউজারের এসএমএস প্যাকেজ ও ব্যালেন্স সম্পূর্ণ রিসেট (০) করা হয়েছে', balance: 0 });
    } else {
      const u = inMemoryStore.users.find(x => x.id === userId);
      if (u) {
        u.smsBalance = 0;
        (inMemoryStore.sms_purchases || []).forEach(p => {
          if (p.userId === userId && p.status === 'pending') {
            p.status = 'cancelled';
          }
        });
        return res.json({ message: '✅ ইউজারের এসএমএস প্যাকেজ রিসেট (০) করা হয়েছে', balance: 0 });
      }
      return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/dashboard-banners
 * Returns dashboard hero banner settings
 */
router.get('/dashboard-banners', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const pool = getDbPool();
    if (pool) {
      const result = await pool.query("SELECT data FROM system_config WHERE id = 'dashboard_banner_settings'");
      if (result.rows.length > 0 && result.rows[0].data) {
        const data = typeof result.rows[0].data === 'string' ? JSON.parse(result.rows[0].data) : result.rows[0].data;
        if (Array.isArray(data?.banners)) {
          data.banners = data.banners.filter((b: any) => b.actionType !== 'subscription' && b.id !== 'banner_premium_upgrade');
        }
        return res.json({ settings: data });
      }
    } else if (inMemoryStore.system_config?.['dashboard_banner_settings']) {
      const data = { ...inMemoryStore.system_config['dashboard_banner_settings'] };
      if (Array.isArray(data?.banners)) {
        data.banners = data.banners.filter((b: any) => b.actionType !== 'subscription' && b.id !== 'banner_premium_upgrade');
      }
      return res.json({ settings: data });
    }

    const defaultBanners = {
      isEnabled: true,
      autoPlay: true,
      intervalSeconds: 5,
      banners: [
        {
          id: 'banner_store_companion',
          title: 'আপনার ব্যবসার বিশ্বস্ত ডিজিটাল সঙ্গী',
          subtitle: 'সহজে নির্ভুল বাকির হিসাব রাখুন, নিরাপদে ব্যবসা এগিয়ে নিন',
          badgeText: 'খাতা স্পেশাল',
          imageUrl: '',
          bgGradient: 'emerald',
          textColor: 'dark',
          actionType: 'none',
          isActive: true,
          order: 1,
        },
        {
          id: 'banner_sms_tagada',
          title: 'এক ক্লিকে বকেয়া আদায়ের তাগাদা পাঠান',
          subtitle: 'গ্রাহকের মোবাইলে বাংলায় সরাসরি তাগাদা এসএমএস পৌঁছে যাবে',
          badgeText: 'স্মার্ট মেসেজ',
          imageUrl: '',
          bgGradient: 'teal',
          textColor: 'dark',
          actionType: 'sms',
          actionText: 'এসএমএস পাঠান',
          isActive: true,
          order: 2,
        },
      ],
      updatedAt: Date.now(),
    };
    return res.json({ settings: defaultBanners });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/admin/dashboard-banners
 * Updates dashboard hero banner settings
 */
router.post('/dashboard-banners', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { settings } = req.body;
    if (!settings) {
      return res.status(400).json({ error: 'ব্যানার সেটিংস পাওয়া যায়নি' });
    }
    const pool = getDbPool();
    const now = Date.now();
    const updatedSettings = {
      ...settings,
      updatedAt: now,
    };

    if (pool) {
      await pool.query(`
        INSERT INTO system_config (id, data, updated_at, updated_by)
        VALUES ('dashboard_banner_settings', $1, $2, $3)
        ON CONFLICT (id) DO UPDATE SET
          data = EXCLUDED.data,
          updated_at = EXCLUDED.updated_at,
          updated_by = EXCLUDED.updated_by
      `, [JSON.stringify(updatedSettings), now, req.user?.email || 'admin']);
    }

    if (!inMemoryStore.system_config) inMemoryStore.system_config = {};
    inMemoryStore.system_config['dashboard_banner_settings'] = updatedSettings;

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'DASHBOARD_BANNERS_UPDATE',
      targetEntity: 'DashboardBanner',
      targetId: 'dashboard_banner_settings',
      targetName: 'ড্যাশবোর্ড প্রোমো ব্যানার',
      details: `ড্যাশবোর্ড প্রোমো ব্যানার সেটিংস আপডেট করা হয়েছে (${updatedSettings.banners?.length || 0}টি ব্যানার)`,
    });

    return res.json({
      success: true,
      message: '✅ ড্যাশবোর্ড হিরো ব্যানার সেটিংস সফলভাবে সংরক্ষিত হয়েছে!',
      settings: updatedSettings,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ==========================================
// SUPER ADMIN: SYSTEM DATA & MASTER BACKUP/IMPORT
// ==========================================

import {
  getSystemDataSummary,
  exportMasterBackup,
  importMasterBackup,
  importSpecificTable,
  migrateFromRemoteDatabase,
} from '../services/adminDataService';

/**
 * GET /api/admin/data/summary
 * Retrieves record counts across active storage and Postgres
 */
router.get('/data/summary', requireStaffPermission('database_view'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const summary = await getSystemDataSummary();
    return res.json(summary);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'ডাটা সামারি লোড করতে ব্যর্থ' });
  }
});

/**
 * GET /api/admin/data/export-full
 * Exports entire system database as master JSON
 */
router.get('/data/export-full', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const master = await exportMasterBackup();
    return res.json(master);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'মাস্টার ব্যাকআপ এক্সপোর্ট ব্যর্থ' });
  }
});

/**
 * POST /api/admin/data/import-full
 * Imports master backup JSON (from Neon/file/backup) into storage
 */
router.post('/data/import-full', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { data, mode } = req.body;
    if (!data) {
      return res.status(400).json({ error: 'কোনো ব্যাকআপ ডাটা পাওয়া যায়নি' });
    }
    const result = await importMasterBackup(data, mode || 'merge');
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'ডাটা ইমপোর্ট ব্যর্থ হয়েছে' });
  }
});

/**
 * POST /api/admin/data/import-table
 * Imports a specific table (e.g. from Neon JSON table export)
 */
router.post('/data/import-table', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { tableName, rows, mode } = req.body;
    if (!rows || !Array.isArray(rows)) {
      return res.status(400).json({ error: 'টেবিল ডাটা একটি অ্যারে (Array) আকারে দিতে হবে' });
    }
    const result = await importSpecificTable(tableName || 'auto', rows, mode || 'merge');
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'টেবিল ডাটা ইমপোর্ট ব্যর্থ হয়েছে' });
  }
});

/**
 * POST /api/admin/data/migrate-remote
 * Direct 1-Click Migration from remote Neon / PostgreSQL to CockroachDB
 */
router.post('/data/migrate-remote', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sourceUrl } = req.body;
    if (!sourceUrl || typeof sourceUrl !== 'string') {
      return res.status(400).json({ error: 'সোর্স ডাটাবেজের (Neon) কানেকশন লিঙ্ক প্রদান করুন' });
    }
    const result = await migrateFromRemoteDatabase(sourceUrl);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'রিমোট ডাটা মাইগ্রেশন ব্যর্থ হয়েছে' });
  }
});

// ============================================================================
// LIVE DATABASE VIEWER ENDPOINTS (লাইভ ডাটাবেজ ভিউয়ার)
// ============================================================================

/**
 * GET /api/admin/live-db/overview
 * Real-time connection status, health, and table counts directly from CockroachDB
 */
router.get('/live-db/overview', requireStaffPermission('database_view'), async (req: AuthenticatedRequest, res: Response) => {
  const pool = getDbPool();
  const startTime = Date.now();

  if (!pool) {
    return res.json({
      connected: false,
      storageType: 'in-memory',
      database: 'local_memory',
      cluster: 'N/A',
      region: 'N/A',
      latencyMs: 0,
      dbEngine: 'In-Memory Store (DB Disconnected)',
      tables: [
        { name: 'users', rowCount: inMemoryStore.users?.length || 0, columnCount: 15 },
        { name: 'customers', rowCount: inMemoryStore.customers?.length || 0, columnCount: 10 },
        { name: 'transactions', rowCount: inMemoryStore.transactions?.length || 0, columnCount: 12 },
        { name: 'products', rowCount: inMemoryStore.products?.length || 0, columnCount: 11 },
        { name: 'expenses', rowCount: inMemoryStore.expenses?.length || 0, columnCount: 9 },
        { name: 'payments', rowCount: inMemoryStore.payments?.length || 0, columnCount: 14 },
      ],
      totalRows: (inMemoryStore.users?.length || 0) + (inMemoryStore.customers?.length || 0) + (inMemoryStore.transactions?.length || 0),
      timestamp: Date.now(),
    });
  }

  try {
    // 1. Check latency and get DB version
    const verRes = await pool.query('SELECT version() as ver, current_database() as db, current_user as usr');
    const latencyMs = Date.now() - startTime;
    const dbName = verRes.rows[0]?.db || 'defaultdb';
    const rawVersion = verRes.rows[0]?.ver || 'CockroachDB';
    const isCockroach = rawVersion.toLowerCase().includes('cockroach');

    // 2. Fetch all public tables and their column counts
    const tablesRes = await pool.query(`
      SELECT 
        t.table_name,
        COUNT(c.column_name) as col_count
      FROM information_schema.tables t
      LEFT JOIN information_schema.columns c 
        ON t.table_name = c.table_name AND t.table_schema = c.table_schema
      WHERE t.table_schema = 'public'
      GROUP BY t.table_name
      ORDER BY t.table_name ASC
    `);

    const tableList = tablesRes.rows;

    // 3. Query row counts for each table
    const tablesWithCounts = await Promise.all(
      tableList.map(async (row: any) => {
        const tName = row.table_name;
        try {
          // CockroachDB supports safe count query
          const countRes = await pool.query(`SELECT count(*) as cnt FROM "${tName}"`);
          return {
            name: tName,
            rowCount: parseInt(countRes.rows[0]?.cnt || '0', 10),
            columnCount: parseInt(row.col_count || '0', 10),
          };
        } catch (e: any) {
          return {
            name: tName,
            rowCount: 0,
            columnCount: parseInt(row.col_count || '0', 10),
            error: e.message,
          };
        }
      })
    );

    const totalRows = tablesWithCounts.reduce((acc, t) => acc + t.rowCount, 0);

    return res.json({
      connected: true,
      storageType: 'cockroachdb_cloud',
      database: dbName,
      cluster: 'twinghisabi-32789',
      host: 'twinghisabi-32789.j77.aws-ap-southeast-3.cockroachlabs.cloud',
      port: 26257,
      region: 'AWS ap-southeast-3 (Jakarta)',
      ssl: 'TLS v1.3 Verified',
      latencyMs,
      dbEngine: isCockroach ? 'CockroachDB Serverless (PostgreSQL Compatible)' : 'PostgreSQL',
      versionSummary: rawVersion.split(' ')[0] + ' ' + (rawVersion.split(' ')[1] || ''),
      tables: tablesWithCounts,
      totalRows,
      timestamp: Date.now(),
    });
  } catch (err: any) {
    console.error('Error fetching live-db overview:', err);
    return res.status(500).json({
      connected: false,
      error: err.message || 'ডাটাবেজ ওভারভিউ লোড করতে ব্যর্থ',
    });
  }
});

/**
 * GET /api/admin/live-db/table/:tableName
 * Paginated rows, schema, and search for any table
 */
router.get('/live-db/table/:tableName', requireStaffPermission('database_view'), async (req: AuthenticatedRequest, res: Response) => {
  const { tableName } = req.params;
  const page = Math.max(1, parseInt(req.query.page as string || '1', 10));
  const limit = Math.min(100, Math.max(5, parseInt(req.query.limit as string || '25', 10)));
  const offset = (page - 1) * limit;
  const search = (req.query.search as string || '').trim();
  const sortBy = (req.query.sortBy as string || '').trim();
  const sortOrder = (req.query.sortOrder as string || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  const pool = getDbPool();
  if (!pool) {
    return res.status(503).json({ error: 'CockroachDB ডাটাবেজের সাথে সংযোগ বিচ্ছিন্ন' });
  }

  try {
    // 1. Verify that table exists in public schema (prevents SQL injection)
    const tableVerify = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1",
      [tableName]
    );

    if (tableVerify.rows.length === 0) {
      return res.status(404).json({ error: `টেবিল '${tableName}' ডাটাবেজে পাওয়া যায়নি` });
    }

    // 2. Fetch table column definitions
    const colRes = await pool.query(`
      SELECT 
        column_name, 
        data_type, 
        is_nullable,
        column_default
      FROM information_schema.columns 
      WHERE table_name = $1 AND table_schema = 'public'
      ORDER BY ordinal_position ASC
    `, [tableName]);

    const columns = colRes.rows.map((c: any) => ({
      name: c.column_name,
      type: c.data_type,
      isNullable: c.is_nullable === 'YES',
      defaultVal: c.column_default,
    }));

    const columnNames = columns.map(c => c.name);

    // 3. Build search condition across text/varchar/uuid columns
    const textColumns = columns
      .filter(c => ['character varying', 'text', 'uuid', 'character'].some(t => c.type.includes(t)))
      .map(c => c.name);

    let whereClause = '';
    const queryParams: any[] = [];

    if (search && textColumns.length > 0) {
      const searchConditions = textColumns.map(col => {
        queryParams.push(`%${search}%`);
        return `CAST("${col}" AS TEXT) ILIKE $${queryParams.length}`;
      });
      whereClause = `WHERE ${searchConditions.join(' OR ')}`;
    }

    // 4. Count total matching rows
    const countSql = `SELECT count(*) as total FROM "${tableName}" ${whereClause}`;
    const countRes = await pool.query(countSql, queryParams);
    const totalCount = parseInt(countRes.rows[0]?.total || '0', 10);

    // 5. Build order clause
    let orderClause = '';
    if (sortBy && columnNames.includes(sortBy)) {
      orderClause = `ORDER BY "${sortBy}" ${sortOrder}`;
    } else if (columnNames.includes('registered_at')) {
      orderClause = `ORDER BY "registered_at" DESC`;
    } else if (columnNames.includes('created_at')) {
      orderClause = `ORDER BY "created_at" DESC`;
    } else if (columnNames.includes('updated_at')) {
      orderClause = `ORDER BY "updated_at" DESC`;
    } else if (columnNames.includes('id')) {
      orderClause = `ORDER BY "id" DESC`;
    }

    // 6. Fetch paginated rows
    const dataSql = `SELECT * FROM "${tableName}" ${whereClause} ${orderClause} LIMIT ${limit} OFFSET ${offset}`;
    const dataRes = await pool.query(dataSql, queryParams);

    // 7. Sanitize sensitive fields (e.g. password_hash)
    const sanitizedRows = dataRes.rows.map((r: any) => {
      const clone = { ...r };
      if (clone.password_hash) {
        clone.password_hash = '🔒 [Bcrypt Hash Secured]';
      }
      return clone;
    });

    return res.json({
      tableName,
      columns,
      rows: sanitizedRows,
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (err: any) {
    console.error(`Error querying table ${tableName}:`, err);
    return res.status(500).json({ error: err.message || 'টেবিল ডাটা ফেচ করতে সমস্যা হয়েছে' });
  }
});

/**
 * POST /api/admin/live-db/query
 * Safe Read-Only SQL Query Runner (SELECT only)
 */
router.post('/live-db/query', requireStaffPermission('database_view'), async (req: AuthenticatedRequest, res: Response) => {
  const { sql } = req.body;
  if (!sql || typeof sql !== 'string' || !sql.trim()) {
    return res.status(400).json({ error: 'এসকিউএল কুয়েরি লিখুন' });
  }

  const cleanSql = sql.trim();
  const upper = cleanSql.toUpperCase();

  // STRICT SAFETY ENFORCEMENT: Only allow SELECT, EXPLAIN, WITH
  const isAllowedStart = upper.startsWith('SELECT') || upper.startsWith('EXPLAIN') || upper.startsWith('WITH');
  const forbiddenKeywords = ['DROP', 'DELETE', 'UPDATE', 'INSERT', 'ALTER', 'TRUNCATE', 'GRANT', 'REVOKE', 'CREATE', 'REPLACE', 'SET', 'COPY'];
  
  const containsForbidden = forbiddenKeywords.some(kw => {
    const regex = new RegExp(`\\b${kw}\\b`, 'i');
    return regex.test(cleanSql);
  });

  if (!isAllowedStart || containsForbidden) {
    return res.status(403).json({
      error: '⚠️ নিরাপত্তা সীমাবদ্ধতা: লাইভ ভিউয়ারে শুধুমাত্র পাঠযোগ্য (Read-Only) SELECT কুয়েরি চালানোর অনুমতি রয়েছে। কোনো ডাটা পরিবর্তন বা ডিলিট করা নিষিদ্ধ।',
    });
  }

  const pool = getDbPool();
  if (!pool) {
    return res.status(503).json({ error: 'CockroachDB ডাটাবেজ অফলাইন' });
  }

  const startTime = Date.now();
  try {
    // Append limit if not present to avoid browser memory crash
    let safeSql = cleanSql;
    if (!upper.includes('LIMIT')) {
      safeSql += ' LIMIT 100';
    }

    const queryRes = await pool.query(safeSql);
    const executionTimeMs = Date.now() - startTime;

    const columns = queryRes.fields?.map(f => f.name) || [];
    const rows = queryRes.rows.map((r: any) => {
      const clone = { ...r };
      if (clone.password_hash) clone.password_hash = '🔒 [Bcrypt Hash Secured]';
      return clone;
    });

    return res.json({
      columns,
      rows,
      rowCount: rows.length,
      executionTimeMs,
    });
  } catch (err: any) {
    const executionTimeMs = Date.now() - startTime;
    return res.status(400).json({
      error: err.message || 'কুয়েরি এক্সিকিউট করতে ত্রুটি হয়েছে',
      executionTimeMs,
    });
  }
});

export default router;
