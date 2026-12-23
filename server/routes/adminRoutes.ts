import { Router, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import {
  COLLECTIONS,
  ALL_COLLECTION_NAMES,
  FieldValue,
  col,
  docToObject,
  stripSensitiveUserFields,
  sanitizeAutoEmail,
  firestore,
  firebaseProjectId,
  firestoreDatabaseId,
  getSystemConfig,
  setSystemConfig,
  checkFirestoreHealth,
  recordAdminAuditLog,
  deleteDocsByQuery,
  commitChunkedOperations,
} from '../db';
import {
  AuthenticatedRequest,
  generateToken,
  requireAdminOrStaff,
  requireSuperAdmin,
  requireStaffPermission,
  optionalAuth,
  isUserSuperAdmin,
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
import { DEFAULT_DOWNLOADER_SETTINGS } from './downloaderRoutes';
import { realtimeEvents } from '../services/realtimeEvents';
import {
  getSystemDataSummary,
  exportMasterBackup,
  importMasterBackup,
  importSpecificTable,
} from '../services/adminDataService';
import { getPlatformConfig, savePlatformConfig } from '../services/platformConfigService';
import {
  CATEGORY_SANDBOX_DEFS,
  VALID_SANDBOX_CATEGORY_IDS,
  SandboxCategoryId,
  ensureCategorySandboxAccounts,
  isSandboxAccountId,
  isSandboxAccountRecord,
} from '../services/superAdminSandboxService';
import {
  getVisitorAnalyticsReport,
  cleanupOldVisitorData,
} from '../services/visitorAnalyticsService';
import {
  VALID_APP_PLATFORMS,
  detectLinkSource,
  invalidateStoreAppsSeoCache,
  sanitizeAppCategories,
  slugifyAppName,
  validateSafeExternalUrl,
  validateSafeImageUrl,
} from './appsRoutes';
import {
  DEFAULT_NEWS_CATEGORIES,
  invalidateNewsSeoCache,
  sanitizeNewsCategories,
  sanitizeTags,
  slugifyNewsTitle,
  validateNewsCoverImage,
} from './newsRoutes';
import { notifySearchEnginesForNews } from '../services/newsAutoSeoService';
import {
  generateAndPublishViralNews,
  loadAiNewsConfig,
  saveAiNewsConfig,
} from '../services/aiNewsAutoService';
import {
  checkAndUpdateAppVersions,
  discoverAndPublishFreeApps,
  loadAiAppsConfig,
  saveAiAppsConfig,
} from '../services/aiAppsAutoService';
import { isGeminiApiConfigured } from '../utils/geminiClient';

const router = Router();

function maskSensitiveRow(row: Record<string, any>): Record<string, any> {
  const clone = { ...row };
  if (clone.passwordHash) clone.passwordHash = '🔒 [Bcrypt Hash Secured]';
  if (clone.password_hash) clone.password_hash = '🔒 [Bcrypt Hash Secured]';
  if (clone.password) clone.password = '🔒 [Secured]';
  if (clone.pin) clone.pin = '🔒 [Secured]';
  return clone;
}

/**
 * Live Test SMS endpoint (Admin / Staff only)
 */
router.post('/sms-test', requireAdminOrStaff, async (req: AuthenticatedRequest, res: Response) => {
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
router.get('/users', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [usersSnap, custSnap, txSnap] = await Promise.all([
      col(COLLECTIONS.USERS).get(),
      col(COLLECTIONS.CUSTOMERS).get(),
      col(COLLECTIONS.TRANSACTIONS).get(),
    ]);

    const customerCounts = new Map<string, number>();
    custSnap.docs.forEach((d) => {
      const uid = d.data()?.userId;
      if (uid) customerCounts.set(uid, (customerCounts.get(uid) || 0) + 1);
    });

    const txCounts = new Map<string, number>();
    txSnap.docs.forEach((d) => {
      const uid = d.data()?.userId;
      if (uid) txCounts.set(uid, (txCounts.get(uid) || 0) + 1);
    });

    const users = usersSnap.docs
      .map((d) => docToObject(d)!)
      .filter((u) => {
        const email = String(u.email || '').toLowerCase().trim();
        return (
          u.role !== 'super_admin' &&
          u.id !== 'usr_super_admin' &&
          !isSandboxAccountRecord(u) &&
          email !== 'siftibrahim@gmail.com' &&
          email !== 'admin@twing.com'
        );
      })
      .sort((a, b) => Number(b.registeredAt || 0) - Number(a.registeredAt || 0))
      .map((row) => ({
        id: String(row.id || ''),
        name: row.name || 'ইউজার',
        phone: row.phone || '',
        email: sanitizeAutoEmail(row.email),
        shopName: row.shopName || row.shop_name || 'আমার দোকান',
        businessType: row.businessType || row.business_type || 'জেনারেল স্টোর',
        address: row.address || 'বাংলাদেশ',
        role: row.role || 'user',
        status: row.status || 'active',
        subscriptionPlan: row.subscriptionPlan || row.subscription_plan || 'ফ্রি আনলিমিটেড',
        subscriptionStatus: row.subscriptionStatus || row.subscription_status || 'active',
        subscriptionExpiresAt: Number(row.subscriptionExpiresAt ?? row.subscription_expires_at ?? 0),
        registeredAt: Number(row.registeredAt ?? row.registered_at ?? Date.now()),
        lastActiveAt: Number(row.lastActiveAt ?? row.last_active_at ?? Date.now()),
        smsBalance: Number(row.smsBalance ?? row.sms_balance ?? 0),
        totalCustomers: customerCounts.get(row.id) ?? Number(row.totalCustomers || 0),
        totalTransactions: txCounts.get(row.id) ?? Number(row.totalTransactions || 0),
        notes: row.notes || '',
        deviceInfo: row.deviceInfo || '',
        appVersion: row.appVersion || '2.5.0',
      }));

    return res.json({
      users,
      isFirestoreConnected: true,
      isPostgresConnected: true,
      totalCount: users.length,
    });
  } catch (err: any) {
    console.error('❌ Error fetching users from Firestore in /api/admin/users:', err);
    return res.status(500).json({ error: err.message, users: [], isFirestoreConnected: false });
  }
});

/**
 * GET /api/admin/db-status - Check Firebase Firestore database connection status
 */
router.get('/db-status', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [health, usersCountSnap] = await Promise.all([
      checkFirestoreHealth(),
      col(COLLECTIONS.USERS).count().get().catch(() => ({ data: () => ({ count: 0 }) })),
    ]);

    return res.json({
      connected: health.connected,
      message: health.connected
        ? `✅ Firebase Firestore ডাটাবেজ (${health.databaseId}) সফলভাবে সংযুক্ত রয়েছে!`
        : `⚠️ Firestore সংযোগে সমস্যা: ${health.error || 'অজানা ত্রুটি'}`,
      provider: 'Firebase Firestore',
      projectId: health.projectId,
      databaseName: health.databaseId,
      userCount: usersCountSnap.data().count || 0,
      latencyMs: health.latencyMs,
      isQuotaExceeded: false,
      isLocalPersistent: false,
    });
  } catch (err: any) {
    return res.status(500).json({
      connected: false,
      provider: 'Firebase Firestore',
      databaseName: firestoreDatabaseId,
      projectId: firebaseProjectId,
      message: err?.message || 'ডাটাবেজ স্ট্যাটাস চেক ব্যর্থ হয়েছে',
      isLocalPersistent: false,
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
    if (userId === 'usr_super_admin' || isSandboxAccountId(userId)) {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন বা ইন্টারনাল ক্যাটাগরি অ্যাকাউন্ট এখান থেকে পরিবর্তন করা যাবে না' });
    }

    const { name, phone, email, shopName, businessType, status, role, subscriptionPlan, subscriptionStatus, subscriptionExpiresAt, notes } = req.body;
    const now = Date.now();
    const userRef = col(COLLECTIONS.USERS).doc(userId);
    const existingSnap = await userRef.get();

    const updates: Record<string, any> = { updatedAt: now };
    if (name !== undefined) updates.name = name;
    if (phone !== undefined) updates.phone = normalizePhone(String(phone)) || String(phone).trim();
    if (email !== undefined) updates.email = sanitizeAutoEmail(email);
    if (shopName !== undefined) updates.shopName = shopName;
    if (businessType !== undefined) updates.businessType = businessType;
    if (status !== undefined) updates.status = status;
    if (role !== undefined) updates.role = role === 'super_admin' ? 'user' : role;
    if (subscriptionPlan !== undefined) updates.subscriptionPlan = subscriptionPlan;
    if (subscriptionStatus !== undefined) updates.subscriptionStatus = subscriptionStatus;
    if (subscriptionExpiresAt !== undefined) updates.subscriptionExpiresAt = Number(subscriptionExpiresAt);
    if (notes !== undefined) updates.notes = notes;

    if (!existingSnap.exists) {
      updates.id = userId;
      updates.role = updates.role || 'user';
      updates.status = updates.status || 'active';
      updates.smsBalance = 0;
      updates.registeredAt = now;
      updates.lastActiveAt = now;
      updates.email = updates.email ?? '';
      updates.subscriptionPlan = updates.subscriptionPlan || 'ফ্রি আনলিমিটেড';
      updates.subscriptionStatus = updates.subscriptionStatus || 'active';
      updates.subscriptionExpiresAt = updates.subscriptionExpiresAt || now + 36500 * 86400000;
    }

    await userRef.set(updates, { merge: true });

    if (shopName || businessType || subscriptionPlan || subscriptionExpiresAt) {
      const storeUpdates: Record<string, any> = { updatedAt: now };
      if (shopName) storeUpdates.name = shopName;
      if (businessType) storeUpdates.businessType = businessType;
      if (subscriptionPlan) storeUpdates.subscriptionPlan = subscriptionPlan;
      if (subscriptionExpiresAt) storeUpdates.subscriptionExpiresAt = Number(subscriptionExpiresAt);
      await col(COLLECTIONS.STORE_PROFILES).doc(userId).set(storeUpdates, { merge: true }).catch(() => {});
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'UPDATE_USER',
      targetEntity: 'User',
      targetId: userId,
      targetName: name || shopName || userId,
      details: `ইউজার প্রোফাইল ও স্ট্যাটাস (${status || 'updated'}) পরিবর্তন করা হয়েছে`,
    });

    await SubscriptionEngine.recalculateAndSyncUserSubscription(userId).catch(() => {});

    return res.json({ message: '✅ ইউজারের তথ্য সফলভাবে আপডেট হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 2.1 POST /api/admin/users/:id/reset-password - Super Admin resets user PIN/password & sends via SMS
 */
router.post('/users/:id/reset-password', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.params.id;
    if (userId === 'usr_super_admin' || isSandboxAccountId(userId)) {
      return res.status(403).json({
        error: '❌ সুপার অ্যাডমিন বা ইন্টারনাল ক্যাটাগরি অ্যাকাউন্টের কোনো পাসওয়ার্ড নেই।',
      });
    }

    const userRef = col(COLLECTIONS.USERS).doc(userId);
    const userSnap = await userRef.get();
    if (!userSnap.exists) {
      return res.status(404).json({ error: 'ইউজার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি' });
    }

    const userData = docToObject(userSnap)!;
    if (userData.role === 'super_admin') {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন অ্যাকাউন্ট রিসেট করা যাবে না' });
    }

    const cleanPhone = normalizePhone(String(userData.phone || ''));
    if (!cleanPhone || cleanPhone.length !== 11 || !cleanPhone.startsWith('01')) {
      return res.status(400).json({
        error: '❌ এই ইউজারের বৈধ ১১-সংখ্যার মোবাইল নম্বর নেই। তাই SMS-এ পাসওয়ার্ড পাঠানো সম্ভব নয়।',
      });
    }

    const requestedPin = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (requestedPin && requestedPin.length < 4) {
      return res.status(400).json({ error: 'পাসওয়ার্ড বা পিন ন্যূনতম ৪ অক্ষরের হতে হবে' });
    }

    const finalPin = requestedPin || String(crypto.randomInt(100000, 1000000));
    const shopLabel = String(userData.shopName || userData.name || 'Twing Hisabi');
    const smsText = `Twing Hisabi: Your new login PIN for ${shopLabel} (${cleanPhone}) is ${finalPin}. Please login and change your PIN if needed.`;

    const smsRes = await sendSmsNotification(cleanPhone, smsText);
    if (!smsRes.success || smsRes.isSimulated) {
      return res.status(503).json({
        error: `⚠️ ইউজারের মোবাইলে (${cleanPhone}) SMS পাঠানো যায়নি। পাসওয়ার্ড পরিবর্তন বাতিল করা হয়েছে। (${smsRes.error || 'SMS Gateway ত্রুটি'})`,
      });
    }

    const now = Date.now();
    const newHash = await bcrypt.hash(finalPin, 10);
    await userRef.set(
      {
        passwordHash: newHash,
        password: FieldValue.delete(),
        pin: FieldValue.delete(),
        password_hash: FieldValue.delete(),
        passwordResetAt: now,
        updatedAt: now,
      },
      { merge: true }
    );

    const maskedPhone = cleanPhone.substring(0, 3) + '****' + cleanPhone.substring(cleanPhone.length - 4);
    const notifId = `notif_pw_${now}`;
    await col(COLLECTIONS.NOTIFICATIONS)
      .doc(notifId)
      .set({
        id: notifId,
        title: '🔑 পাসওয়ার্ড রিসেট করা হয়েছে',
        message: `সুপার অ্যাডমিন আপনার অ্যাকাউন্টের পাসওয়ার্ড রিসেট করে নিবন্ধিত মোবাইল নম্বরে (${maskedPhone}) SMS-এর মাধ্যমে নতুন পিন পাঠিয়েছেন।`,
        type: 'info',
        target: 'specific',
        targetUserId: userId,
        targetUserName: userData.name || shopLabel,
        priority: 'high',
        isRead: false,
        createdAt: now,
      })
      .catch(() => {});

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'RESET_USER_PASSWORD_SMS',
      targetEntity: 'User',
      targetId: userId,
      targetName: `${shopLabel} (${maskedPhone})`,
      details: `সুপার অ্যাডমিন ইউজারের পাসওয়ার্ড রিসেট করে মোবাইলে (${maskedPhone}) SMS পাঠিয়েছেন`,
      timestamp: now,
    });

    return res.json({
      success: true,
      smsSent: true,
      maskedPhone,
      tempPin: finalPin,
      message: `✅ ইউজারের পাসওয়ার্ড রিসেট করে (${maskedPhone}) নম্বরে SMS পাঠানো হয়েছে!`,
    });
  } catch (err: any) {
    console.error('Admin SMS password reset error:', err);
    return res.status(500).json({ error: err.message || 'পাসওয়ার্ড রিসেট করতে সমস্যা হয়েছে' });
  }
});

/**
 * 3. POST /api/admin/users/:id/extend-subscription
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
router.delete('/users/:id', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.params.id;
    if (userId === 'usr_super_admin' || isSandboxAccountId(userId)) {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন বা ইন্টারনাল ক্যাটাগরি অ্যাকাউন্ট মুছে ফেলা যাবে না' });
    }
    await col(COLLECTIONS.USERS).doc(userId).delete();
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'DELETE_USER',
      targetEntity: 'User',
      targetId: userId,
      targetName: userId,
      details: `ইউজার অ্যাকাউন্ট এবং এর সকল তথ্য স্থায়ীভাবে মুছে ফেলা হয়েছে`,
    });

    return res.json({ message: '✅ ইউজার অ্যাকাউন্ট মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 5. GET /api/admin/payments - List all payment requests
 */
router.get('/payments', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const snap = await col(COLLECTIONS.PAYMENTS).get();
    const payments = snap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: row.userName,
        userPhone: row.userPhone,
        senderNumber: row.senderNumber,
        shopName: row.shopName,
        planId: row.planId,
        planName: row.planName,
        durationDays: row.durationDays,
        amount: Number(row.amount) || 0,
        paymentMethod: row.paymentMethod,
        paymentMode: row.paymentMode,
        trxId: row.trxId,
        bankDetails: (() => {
          if (typeof row.bankDetails !== 'string') return row.bankDetails;
          try {
            return JSON.parse(row.bankDetails);
          } catch {
            return null;
          }
        })(),
        status: row.status,
        refundStatus: row.refundStatus,
        refundReason: row.refundReason,
        refundAmount: row.refundAmount ? Number(row.refundAmount) : undefined,
        createdAt: Number(row.createdAt || 0),
        approvedAt: row.approvedAt ? Number(row.approvedAt) : undefined,
        adminNotes: row.adminNotes,
        rejectedReason: row.rejectedReason,
      }));
    return res.json({ payments });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 6. POST /api/admin/payments/:id/approve
 */
router.post('/payments/:id/approve', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.id;
    const { adminNotes, activateOnlineStore } = req.body;
    const now = Date.now();

    const pRef = col(COLLECTIONS.PAYMENTS).doc(paymentId);
    const pSnap = await pRef.get();
    if (!pSnap.exists) return res.status(404).json({ error: 'পেমেন্ট রেকর্ড পাওয়া যায়নি' });

    const p = docToObject(pSnap)!;
    const baseDays = parseInt(p.durationDays, 10) || 30;
    const bonusDays = parseInt(p.bonusDays, 10) || 0;
    const totalDays = baseDays + bonusDays;

    await pRef.set(
      {
        status: 'approved',
        approvedAt: now,
        ...(adminNotes ? { adminNotes } : {}),
      },
      { merge: true }
    );

    const synced = await SubscriptionEngine.recalculateAndSyncUserSubscription(p.userId);

    if (activateOnlineStore) {
      await col(COLLECTIONS.USERS)
        .doc(p.userId)
        .set(
          {
            isOnlineStoreAllowed: true,
            onlineStoreStatus: 'active',
            onlineStoreNote: 'পেমেন্ট অনুমোদনের সাথে অনলাইন স্টোর সক্রিয় করা হয়েছে',
          },
          { merge: true }
        )
        .catch(() => {});

      realtimeEvents.broadcastToUser(p.userId, 'online_store_status_changed', {
        isAllowed: true,
        status: 'active',
        note: 'পেমেন্ট অনুমোদনের সাথে অনলাইন স্টোর সক্রিয় করা হয়েছে',
      });
    }

    const notifId = 'notif_' + now;
    await col(COLLECTIONS.NOTIFICATIONS).doc(notifId).set({
      id: notifId,
      title: '🎉 আপনার পেমেন্ট সফলভাবে অনুমোদিত হয়েছে!',
      message: `আপনার ৳${p.amount} পেমেন্ট (TrxID: ${p.trxId}) সফলভাবে অনুমোদিত হয়েছে।`,
      type: 'payment_receipt',
      target: 'specific',
      targetUserId: p.userId,
      targetUserName: p.userName || p.shopName,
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
      details: `৳${p.amount} পেমেন্ট অনুমোদন করা হয়েছে (Trx: ${p.trxId}, মোট: ${totalDays} দিন, মেয়াদ: ${new Date(synced.subscriptionExpiresAt).toLocaleDateString('bn-BD')})`,
      timestamp: now,
    });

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
    const now = Date.now();
    const reasonText = rejectedReason || 'ভুল বা অসঙ্গতিপূর্ণ ট্রানজেকশন আইডি';

    const pRef = col(COLLECTIONS.PAYMENTS).doc(paymentId);
    const pSnap = await pRef.get();
    if (pSnap.exists) {
      const p = docToObject(pSnap)!;
      await pRef.set({ status: 'rejected', rejectedReason: reasonText }, { merge: true });

      const notifId = 'notif_rej_' + now;
      await col(COLLECTIONS.NOTIFICATIONS).doc(notifId).set({
        id: notifId,
        title: '⚠️ পেমেন্ট অনুরোধ বাতিল করা হয়েছে',
        message: `আপনার ৳${p.amount} পেমেন্ট অনুরোধ (TrxID: ${p.trxId}) বাতিল করা হয়েছে। কারণ: ${reasonText}। দয়া করে সঠিক তথ্য দিয়ে পুনরায় সাবমিট করুন।`,
        type: 'warning',
        target: 'specific',
        targetUserId: p.userId,
        targetUserName: p.userName || p.shopName,
        priority: 'high',
        isRead: false,
        createdAt: now,
      });

      realtimeEvents.broadcastToUser(p.userId, 'payment_rejected', {
        paymentId,
        amount: p.amount,
        trxId: p.trxId,
        status: 'rejected',
        reason: reasonText,
      });

      await recordAdminAuditLog({
        adminEmail: req.user?.email || 'admin',
        action: 'REJECT_PAYMENT',
        targetEntity: 'Payment',
        targetId: paymentId,
        targetName: p.shopName || p.userName || paymentId,
        details: `৳${p.amount} পেমেন্ট অনুরোধ বাতিল করা হয়েছে (Trx: ${p.trxId})। কারণ: ${reasonText}`,
      });
    }

    return res.json({ message: '✅ পেমেন্ট রিকোয়েস্ট বাতিল করা হয়েছে এবং গ্রাহককে নোটিফাই করা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 7.1 DELETE /api/admin/payments/:id
 */
router.delete('/payments/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.id;
    await col(COLLECTIONS.PAYMENTS).doc(paymentId).delete();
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
    return res.status(500).json({ error: err.message || 'পেমেন্ট মুছতে ব্যর্থ হয়েছে' });
  }
});

/**
 * 7.2 POST /api/admin/payments/:id/refund
 */
router.post('/payments/:id/refund', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.id;
    const { refundStatus, refundReason, refundAmount } = req.body;
    const now = Date.now();

    await col(COLLECTIONS.PAYMENTS)
      .doc(paymentId)
      .set(
        {
          refundStatus: refundStatus || 'completed',
          refundReason: refundReason || 'এডমিন কর্তৃক রিফান্ড',
          refundAmount: Number(refundAmount) || 0,
          updatedAt: now,
        },
        { merge: true }
      );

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
    return res.status(500).json({ error: err.message || 'রিফান্ড প্রক্রিয়াকরণ ব্যর্থ হয়েছে' });
  }
});

/**
 * 8. GET & PUT /api/admin/payment-settings
 */
router.get('/payment-settings', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const settings = (await getSystemConfig<any>('system_payment_settings')) || {};
    const { paymently: _removedPaymently, gateways: _removedGateways, ...manualSettings } = settings;

    const sanitizedSettings = {
      ...manualSettings,
      ...(manualSettings.banglaQr ? { banglaQr: { ...manualSettings.banglaQr, qrCodeUrl: '' } } : {}),
      gateways: [],
    };

    return res.json({
      settings: sanitizedSettings,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/payment-settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { paymently: _removedPaymently, ...restBody } = req.body || {};
    const settings = {
      ...restBody,
      gateways: [],
    };
    if (settings.banglaQr) {
      settings.banglaQr = { ...settings.banglaQr, qrCodeUrl: '' };
    }

    await setSystemConfig('system_payment_settings', settings, req.user?.email || 'admin');

    realtimeEvents.broadcast('payment_settings_updated', { settings });
    realtimeEvents.broadcastToAdmins('payment_settings_updated', { settings });

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'UPDATE_PAYMENT_SETTINGS',
      targetEntity: 'PaymentSettings',
      targetId: 'system_payment_settings',
      targetName: 'SMS ম্যানুয়াল পেমেন্ট সেটিংস',
      details: `সিস্টেম ম্যানুয়াল পেমেন্ট চ্যানেল (বিকাশ/নগদ/রকেট/উপায়/ব্যাংকিং) কনফিগারেশন আপডেট করা হয়েছে`,
    });

    return res.json({ message: '✅ ম্যানুয়াল পেমেন্ট নম্বর ও ব্যাংকিং চ্যানেল সফলভাবে সংরক্ষিত হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 9. Staff Management Routes (Super Admin)
 */
router.get('/staff', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const snap = await col(COLLECTIONS.STAFF).get();
    const staff = snap.docs
      .map((d) => docToObject(d)!)
      .map((row) => ({
        id: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        role: row.role,
        status: row.status,
        permissions: (() => {
          if (Array.isArray(row.permissions)) return row.permissions;
          if (typeof row.permissions === 'string') {
            try {
              const parsed = JSON.parse(row.permissions);
              return Array.isArray(parsed) ? parsed : [];
            } catch {
              return [];
            }
          }
          return [];
        })(),
        createdAt: Number(row.createdAt || 0),
        lastActiveAt: row.lastActiveAt ? Number(row.lastActiveAt) : undefined,
        notes: row.notes || '',
      }));
    return res.json({ staff });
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

    const cleanEmail = email.trim().toLowerCase();
    const existingSnap = await col(COLLECTIONS.STAFF).where('email', '==', cleanEmail).limit(1).get();
    const staffId = !existingSnap.empty
      ? existingSnap.docs[0].id
      : 'stf_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const passwordHash = await bcrypt.hash(password, 10);
    const now = Date.now();

    await col(COLLECTIONS.STAFF).doc(staffId).set(
      {
        id: staffId,
        name: name.trim(),
        phone: phone.trim(),
        email: cleanEmail,
        passwordHash,
        role: role || 'staff',
        status: 'active',
        permissions: Array.isArray(permissions) ? permissions : [],
        createdBy: req.user?.email || 'admin',
        notes: notes || '',
        createdAt: existingSnap.empty ? now : Number(existingSnap.docs[0].data()?.createdAt || now),
      },
      { merge: true }
    );

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'CREATE_STAFF',
      targetEntity: 'Staff',
      targetId: staffId,
      targetName: `${name.trim()} (${cleanEmail})`,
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

    const updates: Record<string, any> = {};
    if (name) updates.name = name.trim();
    if (phone) updates.phone = phone.trim();
    const cleanEmail = email ? email.trim().toLowerCase() : null;
    if (cleanEmail) updates.email = cleanEmail;
    if (password && password.trim()) {
      updates.passwordHash = await bcrypt.hash(password.trim(), 10);
    }
    if (role) updates.role = role;
    if (permissions) updates.permissions = permissions;
    if (status) updates.status = status;
    if (notes !== undefined) updates.notes = notes;

    const docRef = col(COLLECTIONS.STAFF).doc(staffId);
    const snap = await docRef.get();
    if (snap.exists) {
      await docRef.set(updates, { merge: true });
    } else if (cleanEmail) {
      const byEmail = await col(COLLECTIONS.STAFF).where('email', '==', cleanEmail).limit(1).get();
      if (!byEmail.empty) {
        await byEmail.docs[0].ref.set(updates, { merge: true });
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
    await col(COLLECTIONS.STAFF).doc(staffId).delete();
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
    const snap = await col(COLLECTIONS.USERS).doc('usr_super_admin').get();
    const secCfg = await getSystemConfig<any>('super_admin_security');

    const superAdminUser = snap.exists
      ? snap.data()!
      : {
          id: 'usr_super_admin',
          name: secCfg?.name || 'সুপার অ্যাডমিন',
          email: secCfg?.email || req.user?.email || 'admin@twing.com',
          phone: secCfg?.phone || '01306908115',
          role: 'super_admin',
        };

    return res.json({
      id: superAdminUser.id || 'usr_super_admin',
      name: superAdminUser.name,
      email: superAdminUser.email,
      phone: superAdminUser.phone,
      role: superAdminUser.role || 'super_admin',
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/super-admin/credentials', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, email, phone } = req.body;

    const cleanEmail = email ? String(email).trim().toLowerCase() : undefined;
    const rawPhone = phone ? String(phone).trim() : undefined;
    const cleanPhone = rawPhone ? normalizePhone(rawPhone) : undefined;
    if (cleanPhone && (cleanPhone.length !== 11 || !cleanPhone.startsWith('01'))) {
      return res.status(400).json({ error: 'সঠিক ১১-সংখ্যার OTP মোবাইল নম্বর লিখুন (যেমন: 013XXXXXXXX)' });
    }
    const cleanName = name ? String(name).trim() : undefined;
    const now = Date.now();

    const ref = col(COLLECTIONS.USERS).doc('usr_super_admin');
    const existing = await ref.get();
    const payload: Record<string, any> = {
      id: 'usr_super_admin',
      role: 'super_admin',
      status: 'active',
      passwordHash: '',
      password: FieldValue.delete(),
      pin: FieldValue.delete(),
      password_hash: FieldValue.delete(),
      lastActiveAt: now,
    };
    if (cleanName) payload.name = cleanName;
    if (cleanEmail) payload.email = cleanEmail;
    if (cleanPhone) payload.phone = cleanPhone;

    if (!existing.exists) {
      payload.name = cleanName || 'সুপার অ্যাডমিন';
      payload.phone = cleanPhone || '01306908115';
      payload.email = cleanEmail || 'siftraihan@gmail.com';
      payload.shopName = 'সুপার অ্যাডমিন ড্যাশবোর্ড';
      payload.businessType = 'জেনারেল স্টোর';
      payload.address = 'বাংলাদেশ';
      payload.subscriptionPlan = 'আজীবন আনলিমিটেড (সুপার অ্যাডমিন)';
      payload.subscriptionStatus = 'active';
      payload.subscriptionExpiresAt = 9999999999999;
      payload.registeredAt = now;
    }

    await ref.set(payload, { merge: true });

    const existingSec = (await getSystemConfig<any>('super_admin_security')) || {};
    const { passwordHash: _ph, password_hash: _phs, password: _pw, ...cleanExistingSec } = existingSec;
    const secData: any = { ...cleanExistingSec, updatedAt: now };
    if (cleanEmail) secData.email = cleanEmail;
    if (cleanPhone) secData.phone = cleanPhone;
    if (cleanName) secData.name = cleanName;
    await setSystemConfig('super_admin_security', secData, req.user?.email || cleanEmail || 'super_admin');

    await recordAdminAuditLog({
      adminEmail: req.user?.email || cleanEmail || 'super_admin',
      action: 'UPDATE_SUPER_ADMIN_SECURITY',
      targetEntity: 'Security',
      targetId: 'usr_super_admin',
      targetName: cleanEmail || cleanName || 'সুপার অ্যাডমিন',
      details: `সুপার অ্যাডমিন প্রোফাইল ও OTP মোবাইল নম্বর আপডেট করা হয়েছে (${cleanPhone || cleanEmail || 'updated'})`,
    });

    return res.json({
      message: '✅ সুপার অ্যাডমিন নাম, ইমেইল ও OTP মোবাইল নম্বর ডাটাবেজে সফলভাবে সংরক্ষিত হয়েছে!',
      updatedEmail: cleanEmail,
      updatedPhone: cleanPhone,
    });
  } catch (err: any) {
    console.error('Error updating super admin credentials:', err);
    return res.status(500).json({ error: err.message || 'ক্রেডেনশিয়াল আপডেট করতে ত্রুটি হয়েছে' });
  }
});

/**
 * 10. Support Threads & Replies (Admin - Messenger Realtime Ready)
 */
router.get('/support/threads', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [msgSnap, usersSnap, storesSnap, cfgSnap] = await Promise.all([
      col(COLLECTIONS.SUPPORT_MESSAGES).get(),
      col(COLLECTIONS.USERS).get(),
      col(COLLECTIONS.STORE_PROFILES).get(),
      col(COLLECTIONS.SYSTEM_CONFIG).get(),
    ]);

    const usersById = new Map<string, Record<string, any>>();
    usersSnap.docs.forEach((d) => {
      const obj = docToObject<Record<string, any>>(d);
      if (obj?.id) usersById.set(obj.id, obj);
    });

    const storesById = new Map<string, Record<string, any>>();
    storesSnap.docs.forEach((d) => {
      const obj = docToObject<Record<string, any>>(d);
      if (obj?.id) storesById.set(obj.id, obj);
    });

    const metaByUserId = new Map<string, Record<string, any>>();
    cfgSnap.docs.forEach((d) => {
      if (d.id.startsWith('support_thread_meta_')) {
        const uid = d.id.replace('support_thread_meta_', '');
        metaByUserId.set(uid, d.data() || {});
      }
    });

    const threadsMap: Record<string, any> = {};

    msgSnap.docs
      .map((d) => docToObject<any>(d)!)
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))
      .forEach((m) => {
        if (!m.userId) return;
        const uid = String(m.userId);
        const ts = Number(m.createdAt || 0);
        const u = usersById.get(uid) || {};
        const s = storesById.get(uid) || {};
        const meta = metaByUserId.get(uid) || {};

        const resolvedUserName = s.owner || u.name || m.userName || 'ইউজার';
        const resolvedPhone = s.phone || u.phone || m.userPhone || '';
        const resolvedEmail = u.email || '';
        const resolvedShopName = s.name || u.shopName || m.shopName || 'প্রতিষ্ঠান';
        const resolvedBusinessType = s.businessType || u.businessType || '';
        const resolvedPhoto = s.photoUrl || s.ownerPhotoUrl || u.photoUrl || '';
        const resolvedStatus = meta.status === 'closed' ? 'closed' : 'open';

        const isUnreadForAdmin = m.sender === 'user' && m.isReadByAdmin !== true;
        const isUnreadForUser = m.sender === 'admin' && m.isReadByUser !== true;

        if (!threadsMap[uid]) {
          threadsMap[uid] = {
            id: uid,
            userId: uid,
            userName: resolvedUserName,
            userPhone: resolvedPhone,
            userEmail: resolvedEmail,
            shopName: resolvedShopName,
            businessType: resolvedBusinessType,
            photoUrl: resolvedPhoto,
            lastMessage: m.text || '',
            lastSender: m.sender || 'user',
            lastSenderName: m.senderName || (m.sender === 'admin' ? 'সুপার অ্যাডমিন' : resolvedUserName),
            updatedAt: ts,
            status: resolvedStatus,
            unreadAdminCount: isUnreadForAdmin ? 1 : 0,
            unreadUserCount: isUnreadForUser ? 1 : 0,
          };
        } else {
          if (ts >= threadsMap[uid].updatedAt) {
            threadsMap[uid].lastMessage = m.text || '';
            threadsMap[uid].lastSender = m.sender || 'user';
            threadsMap[uid].lastSenderName =
              m.senderName || (m.sender === 'admin' ? 'সুপার অ্যাডমিন' : resolvedUserName);
            threadsMap[uid].updatedAt = ts;
          }
          if (isUnreadForAdmin) threadsMap[uid].unreadAdminCount += 1;
          if (isUnreadForUser) threadsMap[uid].unreadUserCount += 1;
        }
      });

    const threads = Object.values(threadsMap).sort((a: any, b: any) => b.updatedAt - a.updatedAt);
    return res.json({ threads });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/support/:userId/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    if (!targetUserId) return res.status(400).json({ error: 'ইউজার আইডি প্রয়োজন' });

    const snap = await col(COLLECTIONS.SUPPORT_MESSAGES).where('userId', '==', targetUserId).get();

    const unreadUserDocs = snap.docs.filter((d) => {
      const data = d.data() || {};
      return data.sender === 'user' && data.isReadByAdmin !== true;
    });

    if (unreadUserDocs.length > 0) {
      await commitChunkedOperations(
        unreadUserDocs.map((d) => ({
          type: 'set',
          ref: d.ref,
          data: { isReadByAdmin: true },
          merge: true,
        }))
      );
      const readAt = Date.now();
      realtimeEvents.broadcastToUser(targetUserId, 'support:read', {
        userId: targetUserId,
        by: 'admin',
        readAt,
      });
      realtimeEvents.broadcastToAdmins('support:read', {
        userId: targetUserId,
        by: 'admin',
        readAt,
      });
    }

    const messages = snap.docs
      .map((d) => docToObject<any>(d)!)
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: row.userName || 'ইউজার',
        userPhone: row.userPhone || '',
        shopName: row.shopName || 'প্রতিষ্ঠান',
        sender: row.sender === 'admin' ? 'admin' : 'user',
        senderName:
          row.senderName || (row.sender === 'admin' ? 'সুপার অ্যাডমিন' : row.userName || 'ইউজার'),
        text: row.text || '',
        createdAt: Number(row.createdAt || 0),
        isReadByAdmin: row.sender === 'user' ? true : Boolean(row.isReadByAdmin),
        isReadByUser: Boolean(row.isReadByUser),
      }));

    return res.json({ messages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/support/:userId/mark-read', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    if (!targetUserId) return res.status(400).json({ error: 'ইউজার আইডি প্রয়োজন' });

    const snap = await col(COLLECTIONS.SUPPORT_MESSAGES).where('userId', '==', targetUserId).get();
    const unreadUserDocs = snap.docs.filter((d) => {
      const data = d.data() || {};
      return data.sender === 'user' && data.isReadByAdmin !== true;
    });

    if (unreadUserDocs.length > 0) {
      await commitChunkedOperations(
        unreadUserDocs.map((d) => ({
          type: 'set',
          ref: d.ref,
          data: { isReadByAdmin: true },
          merge: true,
        }))
      );
      const readAt = Date.now();
      realtimeEvents.broadcastToUser(targetUserId, 'support:read', {
        userId: targetUserId,
        by: 'admin',
        readAt,
      });
      realtimeEvents.broadcastToAdmins('support:read', {
        userId: targetUserId,
        by: 'admin',
        readAt,
      });
    }

    return res.json({ success: true, markedCount: unreadUserDocs.length });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/support/reply', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = String(req.body?.userId || '').trim();
    const cleanText = String(req.body?.text || '').trim();
    if (!targetUserId || !cleanText) {
      return res.status(400).json({ error: 'ইউজার আইডি ও উত্তর লিখুন' });
    }

    const [uSnap, sSnap] = await Promise.all([
      col(COLLECTIONS.USERS).doc(targetUserId).get(),
      col(COLLECTIONS.STORE_PROFILES).doc(targetUserId).get(),
    ]);

    if (!uSnap.exists && !sSnap.exists) {
      return res.status(404).json({ error: 'ইউজার খুঁজে পাওয়া যায়নি' });
    }

    const u = uSnap.exists ? uSnap.data() || {} : {};
    const s = sSnap.exists ? sSnap.data() || {} : {};

    const now = Date.now();
    const msgId = `msg_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    const adminSenderName = isUserSuperAdmin(req.user)
      ? 'সুপার অ্যাডমিন'
      : req.user?.name
      ? `${req.user.name} (সাপোর্ট)`
      : 'হেল্পডেস্ক সাপোর্ট';

    const supportMessage = {
      id: msgId,
      userId: targetUserId,
      userName: s.owner || u.name || 'ইউজার',
      userPhone: s.phone || u.phone || '',
      shopName: s.name || u.shopName || 'প্রতিষ্ঠান',
      sender: 'admin' as const,
      senderName: adminSenderName,
      text: cleanText,
      isReadByAdmin: true,
      isReadByUser: false,
      createdAt: now,
    };

    await Promise.all([
      col(COLLECTIONS.SUPPORT_MESSAGES).doc(msgId).set(supportMessage),
      setSystemConfig(`support_thread_meta_${targetUserId}`, { status: 'open', updatedAt: now }, adminSenderName),
    ]);

    realtimeEvents.broadcastToUser(targetUserId, 'support:message', supportMessage);
    realtimeEvents.broadcastToAdmins('support:message', supportMessage);

    return res.json({ message: '✅ রিপ্লাই পাঠানো হয়েছে', supportMessage });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.patch('/support/:userId/status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    const rawStatus = String(req.body?.status || '').trim();
    if (!targetUserId || (rawStatus !== 'open' && rawStatus !== 'closed')) {
      return res.status(400).json({ error: 'সঠিক ইউজার আইডি ও স্ট্যাটাস প্রদান করুন' });
    }

    const now = Date.now();
    await setSystemConfig(
      `support_thread_meta_${targetUserId}`,
      { status: rawStatus, updatedAt: now },
      req.user?.email || 'admin'
    );

    const payload = { userId: targetUserId, status: rawStatus, updatedAt: now };
    realtimeEvents.broadcastToUser(targetUserId, 'support:status', payload);
    realtimeEvents.broadcastToAdmins('support:status', payload);

    return res.json({ success: true, ...payload });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/support/:userId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    if (!targetUserId) {
      return res.status(400).json({ error: 'ইউজার আইডি প্রয়োজন' });
    }

    const deletedMessagesCount = await deleteDocsByQuery(
      col(COLLECTIONS.SUPPORT_MESSAGES).where('userId', '==', targetUserId)
    );
    await col(COLLECTIONS.SYSTEM_CONFIG)
      .doc(`support_thread_meta_${targetUserId}`)
      .delete()
      .catch(() => {});

    const payload = { userId: targetUserId, deletedAt: Date.now() };
    realtimeEvents.broadcastToUser(targetUserId, 'support:deleted', payload);
    realtimeEvents.broadcastToAdmins('support:deleted', payload);

    return res.json({ success: true, deletedMessagesCount, userId: targetUserId });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 11. Admin Activity & Audit Logs
 */
router.get('/activity-logs', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const clearedCfg = await getSystemConfig<any>('audit_logs_cleared_at');
    const clearedAt = Number(clearedCfg || 0);
    const logsMap = new Map<string, any>();

    const snap = await col(COLLECTIONS.ADMIN_ACTIVITY_LOGS).get();
    snap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
      .slice(0, 300)
      .forEach((row) => {
        const ts = Number(row.timestamp || Date.now());
        if (clearedAt && ts <= clearedAt) return;
        logsMap.set(row.id, {
          id: row.id,
          adminEmail: row.adminEmail || 'admin@twing.com',
          action: row.action || 'ADMIN_ACTION',
          targetEntity: row.targetEntity || 'System',
          targetId: row.targetId || '',
          targetName: row.targetName || '',
          details: row.details || '',
          timestamp: ts,
        });
      });

    if (logsMap.size <= 1 && !clearedAt) {
      const [smsSnap, usersSnap] = await Promise.all([
        col(COLLECTIONS.SMS_PURCHASES).get(),
        col(COLLECTIONS.USERS).get(),
      ]);

      smsSnap.docs
        .map((d) => docToObject(d)!)
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
        .slice(0, 20)
        .forEach((s) => {
          const synId = `syn_sms_${s.id}`;
          if (!logsMap.has(synId)) {
            const isApp = s.status === 'approved' || s.status === 'confirmed';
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
        });

      usersSnap.docs
        .map((d) => docToObject(d)!)
        .filter((u) => u.role !== 'super_admin')
        .sort((a, b) => Number(b.registeredAt || 0) - Number(a.registeredAt || 0))
        .slice(0, 15)
        .forEach((u) => {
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
        });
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
    await col(COLLECTIONS.SYSTEM_CONFIG).doc('audit_logs_cleared_at').delete().catch(() => {});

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
    const now = Date.now();
    await setSystemConfig('audit_logs_cleared_at', now, req.user?.email || 'admin');
    await deleteDocsByQuery(col(COLLECTIONS.ADMIN_ACTIVITY_LOGS));
    return res.json({ success: true, message: '✅ সকল অ্যাডমিন অডিট লগ সফলভাবে ক্লিয়ার করা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/activity-logs/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const logId = req.params.id;
    await col(COLLECTIONS.ADMIN_ACTIVITY_LOGS).doc(logId).delete();
    return res.json({ success: true, message: 'অডিট লগ মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 12. SMS Gateway Configuration
 */
router.get('/sms-config', requireStaffPermission('sms_gateway_manage'), async (_req: AuthenticatedRequest, res: Response) => {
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
    return res.json({
      message: '✅ SMS গেটওয়ে সেটিংস সংরক্ষিত হয়েছে',
      settings: {
        provider: newSettings.provider,
        senderId: newSettings.senderId,
        username: newSettings.username,
        customUrl: newSettings.customUrl,
        isEnabled: newSettings.isEnabled,
        hasApiKey: Boolean(newSettings.apiKey),
        maskedApiKey: newSettings.apiKey
          ? newSettings.apiKey.substring(0, 4) + '****' + newSettings.apiKey.substring(newSettings.apiKey.length - 4)
          : '',
      },
      serverIp,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Super Admin & Staff Tagada Message Templates Management
 */
router.get('/tagada-templates', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const templates = await getDynamicTagadaTemplates();
    return res.json({ templates });
  } catch {
    return res.json({ templates: DEFAULT_TAGADA_TEMPLATES });
  }
});

router.post('/tagada-templates', requireStaffPermission('tagada_templates_manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { templates } = req.body;
    if (!Array.isArray(templates)) {
      return res.status(400).json({ error: 'টেমপ্লেট তালিকা সঠিকভাবে প্রদান করুন' });
    }

    const updatedBy = req.user?.email || 'super_admin';
    await setSystemConfig('system_tagada_templates', templates, updatedBy);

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
 */
router.post('/impersonate/:userId', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const targetUserId = req.params.userId;
    if (targetUserId === 'usr_super_admin') {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন অ্যাকাউন্টে ইম্পারসোনেট করা যাবে না' });
    }
    const [uSnap, sSnap] = await Promise.all([
      col(COLLECTIONS.USERS).doc(targetUserId).get(),
      col(COLLECTIONS.STORE_PROFILES).doc(targetUserId).get(),
    ]);

    if (!uSnap.exists) {
      return res.status(404).json({ error: 'টার্গেট ইউজার খুঁজে পাওয়া যায়নি' });
    }

    const rawUser = docToObject(uSnap)!;
    if (rawUser.role === 'super_admin') {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন অ্যাকাউন্টে ইম্পারসোনেট করা যাবে না' });
    }
    const targetUser = stripSensitiveUserFields(rawUser)!;
    targetUser.email = sanitizeAutoEmail(targetUser.email);
    targetUser.role = 'user';
    targetUser.isImpersonated = true;
    targetUser.impersonatedBy = req.user?.email || 'admin';

    const existingStore = sSnap.exists ? docToObject<any>(sSnap) : null;
    const targetStore = existingStore
      ? {
          ...existingStore,
          id: existingStore.id || targetUser.id,
          businessType: existingStore.businessType || targetUser.businessType || 'grocery',
        }
      : {
          id: targetUser.id,
          name: targetUser.shopName || targetUser.name || 'দোকান',
          owner: targetUser.name || 'মালিক',
          phone: targetUser.phone || '',
          address: targetUser.address || '',
          businessType: targetUser.businessType || 'grocery',
          currencySymbol: '৳',
        };

    const token = generateToken({
      userId: targetUser.id,
      email: targetUser.email || '',
      phone: targetUser.phone || '',
      name: targetUser.name || '',
      shopName: targetUser.shopName || '',
      role: 'user',
      isImpersonated: true,
      impersonatedBy: req.user?.email || 'admin',
    });

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'IMPERSONATE_USER',
      targetEntity: 'User',
      targetId: targetUser.id,
      targetName: `${targetUser.shopName || targetUser.name} (${targetUser.phone || targetUser.email})`,
      details: `সুপার অ্যাডমিন "${targetUser.shopName || targetUser.name}"-এর অ্যাকাউন্টে পাসওয়ার্ড ছাড়া ১-ক্লিকে সরাসরি প্রবেশ (Impersonate) করেছেন`,
    });

    return res.json({
      message: `✅ আপনি সফলভাবে ${targetUser.name || targetUser.shopName}-এর ড্যাশবোর্ডে প্রবেশ করছেন`,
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
router.get('/ad-settings', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const stored = await getSystemConfig<any>('system_ad_settings');

    const defaultAds = {
      isAdsEnabled: true,
      adProvider: 'hybrid',
      adsensePublisherId: 'ca-pub-1307182840858217',
      bannerAdSlotId: '',
      cardAdSlotId: '4378626379',
      footerAdSlotId: '6701537382',
      adFormat: 'horizontal',
      enableAutoAds: true,
      adTestMode: false,
      admobEnabled: true,
      admobAppId: '',
      admobBannerUnitId: '',
      admobFooterBannerUnitId: '',
      admobInterstitialUnitId: '',
      admobTestMode: false,
      bannerAdEnabled: false,
      dashboardCardAdEnabled: true,
      footerBannerAdEnabled: true,
      updatedAt: Date.now(),
    };

    if (stored) {
      const { customAds: _removed, ...rest } = stored;
      const validProviders = ['hybrid', 'google_adsense', 'admob'];
      const isLegacyAdSenseDoc = rest.adProvider === 'google_adsense' && !('admobEnabled' in rest);
      const resolvedProvider = isLegacyAdSenseDoc
        ? 'hybrid'
        : validProviders.includes(rest.adProvider)
        ? rest.adProvider
        : 'hybrid';
      return res.json({
        settings: {
          ...defaultAds,
          ...rest,
          adsensePublisherId: rest.adsensePublisherId || 'ca-pub-1307182840858217',
          cardAdSlotId: rest.cardAdSlotId || '4378626379',
          footerAdSlotId: rest.footerAdSlotId || '6701537382',
          admobAppId: rest.admobAppId || '',
          admobBannerUnitId: rest.admobBannerUnitId || '',
          admobFooterBannerUnitId: rest.admobFooterBannerUnitId || '',
          adProvider: resolvedProvider,
          admobEnabled: rest.admobEnabled !== false,
          admobTestMode: Boolean(rest.admobTestMode),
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

    let pubId = String(raw.adsensePublisherId || '').trim();
    if (pubId) {
      if (/^\d{16}$/.test(pubId)) pubId = `ca-pub-${pubId}`;
      else if (/^pub-\d{10,}$/i.test(pubId)) pubId = `ca-${pubId.toLowerCase()}`;
      else if (/^ca-pub-\d{10,}$/i.test(pubId)) pubId = pubId.toLowerCase();
      else {
        return res.status(400).json({ error: 'সঠিক Google AdSense Publisher ID দিন (যেমন: ca-pub-1234567890123456)' });
      }
    }

    const admobAppId = String(raw.admobAppId || '').trim();
    const admobBannerUnitId = String(raw.admobBannerUnitId || '').trim();
    const admobFooterBannerUnitId = String(raw.admobFooterBannerUnitId || '').trim();
    const admobInterstitialUnitId = String(raw.admobInterstitialUnitId || '').trim();

    if (admobAppId && !/^ca-app-pub-\d{10,20}~\d{6,15}$/i.test(admobAppId)) {
      return res.status(400).json({ error: 'সঠিক AdMob App ID দিন (যেমন: ca-app-pub-1234567890123456~1234567890)' });
    }
    if (admobBannerUnitId && !/^ca-app-pub-\d{10,20}\/\d{6,15}$/i.test(admobBannerUnitId)) {
      return res.status(400).json({ error: 'সঠিক AdMob Banner Unit ID দিন (যেমন: ca-app-pub-1234567890123456/1234567890)' });
    }
    if (admobFooterBannerUnitId && !/^ca-app-pub-\d{10,20}\/\d{6,15}$/i.test(admobFooterBannerUnitId)) {
      return res.status(400).json({ error: 'সঠিক AdMob দ্বিতীয় Banner Unit ID দিন (ca-app-pub-.../...)' });
    }
    if (admobInterstitialUnitId && !/^ca-app-pub-\d{10,20}\/\d{6,15}$/i.test(admobInterstitialUnitId)) {
      return res.status(400).json({ error: 'সঠিক AdMob Interstitial Unit ID দিন (ca-app-pub-.../...)' });
    }

    const validProviders = ['hybrid', 'google_adsense', 'admob'];
    const sanitizedSettings = {
      isAdsEnabled: raw.isAdsEnabled !== false,
      adProvider: validProviders.includes(raw.adProvider) ? raw.adProvider : 'hybrid',
      adsensePublisherId: pubId,
      bannerAdSlotId: String(raw.bannerAdSlotId || '').trim(),
      cardAdSlotId: String(raw.cardAdSlotId || '').trim(),
      footerAdSlotId: String(raw.footerAdSlotId || '').trim(),
      adFormat: ['auto', 'horizontal', 'rectangle', 'fluid'].includes(raw.adFormat) ? raw.adFormat : 'horizontal',
      enableAutoAds: Boolean(raw.enableAutoAds),
      adTestMode: Boolean(raw.adTestMode),
      admobEnabled: raw.admobEnabled !== false,
      admobAppId,
      admobBannerUnitId,
      admobFooterBannerUnitId,
      admobInterstitialUnitId,
      admobTestMode: Boolean(raw.admobTestMode),
      bannerAdEnabled: Boolean(raw.bannerAdEnabled),
      dashboardCardAdEnabled: raw.dashboardCardAdEnabled !== false,
      footerBannerAdEnabled: raw.footerBannerAdEnabled !== false,
      updatedAt: now,
    };

    await setSystemConfig('system_ad_settings', sanitizedSettings, req.user?.email || 'admin');

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'UPDATE_AD_SETTINGS',
      targetEntity: 'AdsSettings',
      targetId: 'system_ad_settings',
      targetName: 'Google AdSense & AdMob মনিটাইজেশন',
      details: `অ্যাড সেটিংস আপডেট (মোড: ${sanitizedSettings.adProvider}, স্ট্যাটাস: ${sanitizedSettings.isAdsEnabled ? 'চালু' : 'বন্ধ'}, AdSense: ${pubId || 'নাই'}, AdMob App: ${admobAppId || 'নাই'})`,
    });

    return res.json({ message: '✅ Google AdSense ও AdMob সেটিংস সফলভাবে সংরক্ষিত হয়েছে!', settings: sanitizedSettings });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 15b. Standalone ClipSave (clipsave.twinghisabi.site) Adsterra/Monetag & Downloader Settings (Admin)
 */
router.get('/downloader-settings', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const stored = await getSystemConfig<any>('system_downloader_settings');
    const rawKey = String(stored?.rapidApiKey || '').trim();
    const rawSiteName = String(stored?.siteName || '').trim();
    const siteName = !rawSiteName || /^(twingsave|clipsave)$/i.test(rawSiteName) ? 'TwingHisabi' : rawSiteName;
    return res.json({
      settings: {
        siteName,
        taglineEn: String(stored?.taglineEn || 'Free HD video downloader — fast, clean, and no watermark.'),
        taglineBn: String(stored?.taglineBn || 'যেকোনো পাবলিক ভিডিও ও রিলস ডাউনলোড করুন একদম ফ্রি ও ওয়াটারমার্ক ছাড়া।'),
        adsEnabled: stored?.adsEnabled !== false,
        downloadInterstitialEnabled: stored?.downloadInterstitialEnabled !== false,
        appDownloadCountdownSec: Math.min(15, Math.max(5, Number(stored?.appDownloadCountdownSec) || 10)),
        adNetwork: ['adsterra', 'monetag', 'custom', 'none'].includes(stored?.adNetwork)
          ? stored.adNetwork
          : 'adsterra',
        topBannerHtml: String(stored?.topBannerHtml || '').trim() || DEFAULT_DOWNLOADER_SETTINGS.topBannerHtml,
        bottomBannerHtml: String(stored?.bottomBannerHtml || '').trim() || DEFAULT_DOWNLOADER_SETTINGS.bottomBannerHtml,
        nativeBannerHtml: String(stored?.nativeBannerHtml || '').trim() || DEFAULT_DOWNLOADER_SETTINGS.nativeBannerHtml,
        facebookEnabled: stored?.facebookEnabled !== false,
        tiktokEnabled: stored?.tiktokEnabled !== false,
        instagramEnabled: stored?.instagramEnabled !== false,
        youtubeEnabled: Boolean(stored?.youtubeEnabled),
        hasRapidApiKey: Boolean(rawKey),
        rapidApiKeyLast4: rawKey ? rawKey.slice(-4) : '',
        rapidApiHost: String(stored?.rapidApiHost || ''),
        cobaltApiUrl: String(stored?.cobaltApiUrl || ''),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.put('/downloader-settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const raw = req.body || {};
    const existing = (await getSystemConfig<any>('system_downloader_settings')) || {};

    const cobaltApiUrl = String(raw.cobaltApiUrl || '').trim();
    if (cobaltApiUrl) {
      try {
        const parsed = new URL(cobaltApiUrl);
        if (parsed.protocol !== 'https:') {
          return res.status(400).json({ error: 'Cobalt API URL অবশ্যই https:// দিয়ে শুরু হতে হবে।' });
        }
      } catch {
        return res.status(400).json({ error: 'সঠিক Cobalt API URL দিন।' });
      }
    }

    const rapidApiHost = String(raw.rapidApiHost || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '');
    if (rapidApiHost && !rapidApiHost.endsWith('.rapidapi.com')) {
      return res.status(400).json({ error: 'সঠিক RapidAPI Host দিন (যেমন: social-download-all-in-one.p.rapidapi.com)' });
    }

    // Preserve stored key when admin leaves password input blank
    const incomingKey = typeof raw.rapidApiKey === 'string' ? raw.rapidApiKey.trim() : '';
    const finalRapidApiKey = incomingKey || String(existing.rapidApiKey || '').trim();

    const saved = {
      siteName: String(raw.siteName || 'TwingHisabi').trim().slice(0, 60),
      taglineEn: String(raw.taglineEn || '').trim().slice(0, 220),
      taglineBn: String(raw.taglineBn || '').trim().slice(0, 260),
      adsEnabled: raw.adsEnabled !== false,
      downloadInterstitialEnabled: raw.downloadInterstitialEnabled !== false,
      appDownloadCountdownSec: Math.min(15, Math.max(5, Number(raw.appDownloadCountdownSec ?? existing.appDownloadCountdownSec) || 10)),
      adNetwork: ['adsterra', 'monetag', 'custom', 'none'].includes(raw.adNetwork)
        ? raw.adNetwork
        : 'adsterra',
      topBannerHtml: String(raw.topBannerHtml || '').trim().slice(0, 8000),
      bottomBannerHtml: String(raw.bottomBannerHtml || '').trim().slice(0, 8000),
      nativeBannerHtml: String(raw.nativeBannerHtml || '').trim().slice(0, 8000),
      facebookEnabled: raw.facebookEnabled !== false,
      tiktokEnabled: raw.tiktokEnabled !== false,
      instagramEnabled: raw.instagramEnabled !== false,
      youtubeEnabled: Boolean(raw.youtubeEnabled),
      rapidApiKey: finalRapidApiKey,
      rapidApiHost,
      cobaltApiUrl,
      updatedAt: Date.now(),
    };

    await setSystemConfig('system_downloader_settings', saved, req.user?.email || 'admin');

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'UPDATE_DOWNLOADER_SETTINGS',
      targetEntity: 'DownloaderSettings',
      targetId: 'system_downloader_settings',
      targetName: 'ClipSave (clipsave.twinghisabi.site)',
      details: `সাবডোমেন সেটিংস আপডেট (নেটওয়ার্ক: ${saved.adNetwork}, অ্যাড: ${saved.adsEnabled ? 'চালু' : 'বন্ধ'}, YouTube: ${saved.youtubeEnabled ? 'চালু' : 'বন্ধ'})`,
    });

    return res.json({
      message: '✅ ClipSave সেটিংস সংরক্ষিত হয়েছে!',
      settings: {
        ...saved,
        rapidApiKey: undefined,
        hasRapidApiKey: Boolean(finalRapidApiKey),
        rapidApiKeyLast4: finalRapidApiKey ? finalRapidApiKey.slice(-4) : '',
      },
    });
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

    const uRef = col(COLLECTIONS.USERS).doc(userId);
    const uSnap = await uRef.get();
    if (!uSnap.exists) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });

    const userData = uSnap.data() || {};
    const newBalance = await firestore.runTransaction(async (tx) => {
      const latest = await tx.get(uRef);
      const cur = Number(latest.data()?.smsBalance ?? latest.data()?.sms_balance ?? 0);
      const updated = Math.max(0, cur + smsCount);
      tx.set(uRef, { smsBalance: updated }, { merge: true });
      return updated;
    });

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'ADD_SMS_BALANCE',
      targetEntity: 'user',
      targetId: userId,
      targetName: userData.name || userId,
      details: `${smsCount > 0 ? '+' : ''}${smsCount} এসএমএস ব্যালেন্স যোগ করা হয়েছে। নতুন ব্যালেন্স: ${newBalance}টি${note ? ', নোট: ' + note : ''}`,
    });

    return res.json({ message: `✅ ইউজারের এসএমএস ব্যালেন্স আপডেট হয়েছে (${newBalance}টি)`, newBalance });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * Send custom Super Admin greeting / congratulation SMS & in-app notification (with optional free bonus SMS)
 * Works for any registered user OR any arbitrary 11-digit Bangladeshi mobile number.
 */
router.post('/send-greeting-message', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const {
      userId,
      phone,
      recipientName,
      title,
      message,
      sendSms = true,
      sendInApp = true,
      bonusSms = 0,
    } = req.body || {};

    const cleanMessage = String(message || '').trim();
    if (!cleanMessage) {
      return res.status(400).json({ error: 'শুভেচ্ছা মেসেজ লিখুন' });
    }

    let targetUserDoc: Record<string, any> | null = null;
    const requestedUserId = String(userId || '').trim();
    if (requestedUserId) {
      const uSnap = await col(COLLECTIONS.USERS).doc(requestedUserId).get();
      if (!uSnap.exists) {
        return res.status(404).json({ error: 'নির্বাচিত ইউজার পাওয়া যায়নি' });
      }
      targetUserDoc = docToObject<any>(uSnap)!;
    }

    let cleanPhone = normalizePhone(String(phone || targetUserDoc?.phone || ''));
    if (!targetUserDoc && cleanPhone && cleanPhone.length === 11) {
      const byPhoneSnap = await col(COLLECTIONS.USERS).where('phone', '==', cleanPhone).limit(1).get();
      if (!byPhoneSnap.empty) {
        const matched = docToObject<any>(byPhoneSnap.docs[0]);
        if (matched && matched.id !== 'usr_super_admin' && matched.role !== 'super_admin') {
          targetUserDoc = matched;
        }
      }
    }

    if (sendSms) {
      if (!cleanPhone || cleanPhone.length !== 11 || !cleanPhone.startsWith('01')) {
        return res.status(400).json({
          error: 'SMS পাঠানোর জন্য সঠিক ১১-সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)',
        });
      }
    }

    const now = Date.now();
    const safeBonus = Math.max(0, Math.min(1000, parseInt(String(bonusSms || 0), 10) || 0));
    const displayRecipient =
      String(recipientName || targetUserDoc?.name || targetUserDoc?.shopName || cleanPhone || 'ব্যবহারকারী').trim();

    let smsSent = false;
    let smsError = '';
    if (sendSms && cleanPhone) {
      const smsRes = await sendSmsNotification(cleanPhone, cleanMessage);
      smsSent = Boolean(smsRes.success && !smsRes.isSimulated);
      if (!smsSent) {
        smsError = smsRes.error || smsRes.message || 'SMS গেটওয়ে থেকে পাঠানো যায়নি';
      }
    }

    let creditedSms = 0;
    let newSmsBalance: number | undefined;
    if (safeBonus > 0 && targetUserDoc?.id) {
      const uRef = col(COLLECTIONS.USERS).doc(targetUserDoc.id);
      newSmsBalance = await firestore.runTransaction(async (tx) => {
        const latest = await tx.get(uRef);
        const cur = latest.exists ? Number(latest.data()?.smsBalance ?? latest.data()?.sms_balance ?? 0) : 0;
        const updated = cur + safeBonus;
        tx.set(uRef, { smsBalance: updated }, { merge: true });
        return updated;
      });
      creditedSms = safeBonus;
      realtimeEvents.broadcastToUser(targetUserDoc.id, 'sms_balance_updated', {
        smsBalance: newSmsBalance,
        addedSms: safeBonus,
      });
    }

    let inAppSent = false;
    if (sendInApp && targetUserDoc?.id) {
      const notifId = `notif_greet_${now}_${Math.random().toString(36).substring(2, 6)}`;
      const cleanTitle =
        String(title || '').trim() ||
        (creditedSms > 0
          ? `🎉 সুপার অ্যাডমিনের পক্ষ থেকে অভিনন্দন ও ${creditedSms}টি ফ্রি SMS উপহার!`
          : '🎉 সুপার অ্যাডমিনের পক্ষ থেকে আন্তরিক অভিনন্দন ও শুভেচ্ছা');
      await col(COLLECTIONS.NOTIFICATIONS).doc(notifId).set({
        id: notifId,
        title: cleanTitle,
        message: cleanMessage,
        type: 'success',
        target: 'specific',
        targetUserId: targetUserDoc.id,
        targetUserName: targetUserDoc.name || displayRecipient,
        priority: 'high',
        isRead: false,
        createdAt: now,
      });
      inAppSent = true;
    }

    if (sendSms && !smsSent && !inAppSent && creditedSms === 0) {
      return res.status(503).json({
        error: `⚠️ SMS পাঠানো সম্ভব হয়নি: ${smsError}`,
      });
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'SEND_ADMIN_GREETING_MESSAGE',
      targetEntity: targetUserDoc ? 'User' : 'MobilePhone',
      targetId: targetUserDoc?.id || cleanPhone || 'manual',
      targetName: `${displayRecipient}${cleanPhone ? ` (${cleanPhone})` : ''}`,
      details: `শুভেচ্ছা মেসেজ: SMS=${smsSent ? 'পাঠানো হয়েছে' : sendSms ? 'ব্যর্থ' : 'বন্ধ'}, ইন-অ্যাপ=${
        inAppSent ? 'হ্যাঁ' : 'না'
      }${creditedSms > 0 ? `, উপহার=${creditedSms}টি ফ্রি SMS` : ''}`,
    });

    const parts: string[] = [];
    if (smsSent) parts.push(`মোবাইলে (${cleanPhone}) শুভেচ্ছা SMS`);
    if (inAppSent) parts.push('অ্যাপ নোটিফিকেশন');
    if (creditedSms > 0) parts.push(`${creditedSms}টি ফ্রি SMS উপহার`);

    return res.json({
      success: true,
      smsSent,
      smsError: smsSent ? undefined : smsError || undefined,
      inAppSent,
      creditedSms,
      newSmsBalance,
      message:
        parts.length > 0
          ? `✅ ${displayRecipient}-কে সফলভাবে ${parts.join(' ও ')} পাঠানো হয়েছে!${
              sendSms && !smsSent ? ` (তবে SMS গেটওয়ে ত্রুটি: ${smsError})` : ''
            }`
          : '✅ কার্যক্রম সম্পন্ন হয়েছে!',
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'শুভেচ্ছা মেসেজ পাঠাতে সমস্যা হয়েছে' });
  }
});

router.get('/sms-logs', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [logsSnap, usersSnap] = await Promise.all([
      col(COLLECTIONS.SMS_LOGS).get(),
      col(COLLECTIONS.USERS).get(),
    ]);

    const userMap = new Map<string, { name: string; shopName: string }>();
    usersSnap.docs.forEach((d) => {
      const u = d.data() || {};
      userMap.set(d.id, {
        name: u.name || 'ইউজার',
        shopName: u.shopName || 'দোকান',
      });
    });

    const logs = logsSnap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 100)
      .map((row) => {
        const uInfo = userMap.get(row.userId);
        return {
          id: row.id,
          userId: row.userId,
          userName: row.userName || uInfo?.name || 'ইউজার',
          shopName: row.shopName || uInfo?.shopName || 'দোকান',
          customerName: row.customerName,
          customerPhone: row.customerPhone,
          message: row.message,
          smsType: row.smsType,
          status: row.status,
          costSms: Number(row.costSms ?? 1),
          createdAt: Number(row.createdAt || 0),
        };
      });

    return res.json({ logs });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/sms-purchases', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const snap = await col(COLLECTIONS.SMS_PURCHASES).get();
    const purchases = snap.docs
      .map((d) => docToObject(d)!)
      .filter((row) => row.status !== 'initiated')
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 300)
      .map((row) => ({
        id: row.id,
        documentNo: row.documentNo || `SMS-${String(row.createdAt || row.id || '').slice(-8).toUpperCase()}`,
        userId: row.userId,
        userName: row.userName,
        userPhone: row.userPhone,
        senderNumber: row.senderNumber || row.userPhone,
        accountPhone: row.accountPhone || '',
        shopName: row.shopName,
        shopAddress: row.shopAddress || '',
        packageName: row.packageName || '',
        smsCount: Number(row.smsCount || 0),
        amount: Number(row.amount || 0),
        paymentMethod: row.paymentMethod,
        paymentMode: row.paymentMode || 'manual_mfs',
        bankDetails: row.bankDetails || null,
        trxId: row.trxId,
        status: row.status,
        isCredited: Boolean(row.isCredited || row.status === 'confirmed' || row.status === 'approved'),
        rejectedReason: row.rejectedReason || '',
        createdAt: Number(row.createdAt || 0),
        approvedAt: row.approvedAt ? Number(row.approvedAt) : null,
        approvedBy: row.approvedBy || '',
      }));
    return res.json({ purchases });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/sms-purchases/:id/approve', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const purchaseId = req.params.id;
    const now = Date.now();
    const pRef = col(COLLECTIONS.SMS_PURCHASES).doc(purchaseId);

    const txResult = await firestore.runTransaction(async (tx) => {
      const pSnap = await tx.get(pRef);
      if (!pSnap.exists) return { notFound: true as const };

      const p = docToObject(pSnap)!;
      if (p.status === 'approved' || p.status === 'confirmed' || p.isCredited) {
        return { alreadyApproved: true as const, p };
      }

      const uRef = col(COLLECTIONS.USERS).doc(p.userId);
      const uSnap = await tx.get(uRef);
      const curBal = uSnap.exists ? Number(uSnap.data()?.smsBalance ?? uSnap.data()?.sms_balance ?? 0) : 0;
      const addedSms = Number(p.smsCount || 0);
      const newBal = curBal + addedSms;

      const docNo = p.documentNo || `SMS-${String(p.createdAt || now).slice(-8)}`;
      const approver = req.user?.email || req.user?.phone || 'super_admin';
      tx.set(
        pRef,
        {
          documentNo: docNo,
          status: 'confirmed',
          isCredited: true,
          approvedAt: now,
          verifiedAt: now,
          approvedBy: approver,
        },
        { merge: true }
      );
      tx.set(uRef, { id: p.userId, smsBalance: newBal }, { merge: true });

      const notifId = 'notif_sms_' + now;
      tx.set(col(COLLECTIONS.NOTIFICATIONS).doc(notifId), {
        id: notifId,
        title: '✅ এসএমএস পেমেন্ট সফল হয়েছে',
        message: `আপনার পেমেন্ট কনফার্ম হয়েছে। একাউন্টে ${addedSms}টি SMS যোগ হয়েছে। বর্তমান SMS Balance: ${newBal}টি।`,
        type: 'success',
        target: 'specific',
        targetUserId: p.userId,
        targetUserName: p.userName || p.shopName,
        priority: 'high',
        isRead: false,
        createdAt: now,
      });

      return { alreadyApproved: false as const, p, newBal };
    });

    if ('notFound' in txResult) {
      return res.status(404).json({ error: 'অনুরোধ পাওয়া যায়নি' });
    }
    if (txResult.alreadyApproved) {
      return res.json({ message: 'ইতিমধ্যেই অনুমোদিত হয়েছে' });
    }

    const { p, newBal } = txResult;

    realtimeEvents.broadcastToUser(p.userId, 'sms_balance_updated', {
      smsBalance: newBal,
      addedSms: p.smsCount,
      purchaseId,
      status: 'confirmed',
    });
    realtimeEvents.broadcastToUser(p.userId, 'sms_purchase_confirmed', {
      purchaseId,
      smsCount: p.smsCount,
      smsBalance: newBal,
      amount: p.amount,
    });

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'APPROVE_SMS_PURCHASE',
      targetEntity: 'sms_purchase',
      targetId: purchaseId,
      targetName: p.userName || p.shopName,
      details: `৳${p.amount} মূল্যের ${p.smsCount}টি এসএমএস অনুমোদন করা হয়েছে (TrxID: ${p.trxId})`,
      timestamp: now,
    });

    return res.json({
      message: `✅ এসএমএস পেমেন্ট কনফার্ম করা হয়েছে এবং ইউজারের ব্যালেন্সে ${p.smsCount}টি SMS যোগ হয়েছে! বর্তমান ব্যালেন্স: ${newBal}টি`,
      newBalance: newBal,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/sms-purchases/:id/reject', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const purchaseId = req.params.id;
    const { reason } = req.body;
    const now = Date.now();

    const pRef = col(COLLECTIONS.SMS_PURCHASES).doc(purchaseId);
    const pSnap = await pRef.get();
    if (!pSnap.exists) return res.status(404).json({ error: 'অনুরোধ পাওয়া যায়নি' });
    const p = docToObject(pSnap)!;
    if (p.status === 'confirmed' || p.status === 'approved' || p.isCredited) {
      return res.status(400).json({ error: 'এই পেমেন্টটি ইতিমধ্যেই অনুমোদিত ও ব্যালেন্সে যোগ হয়েছে' });
    }

    await pRef.set({ status: 'rejected', isCredited: false, rejectedReason: reason || '' }, { merge: true });

    const notifId = 'notif_sms_rej_' + now;
    await col(COLLECTIONS.NOTIFICATIONS).doc(notifId).set({
      id: notifId,
      title: '❌ এসএমএস পেমেন্ট বাতিল হয়েছে',
      message: `আপনার TrxID: ${p.trxId} এর ${p.smsCount}টি এসএমএস পেমেন্ট বাতিল করা হয়েছে। ${reason ? 'কারণ: ' + reason : 'ভুল ট্রানজেকশন আইডি বা অর্থ প্রাপ্তি নিশ্চিত না হওয়ার কারণে এমনটি হয়েছে। প্রয়োজনে সাপোর্টে যোগাযোগ করুন।'}`,
      type: 'warning',
      target: 'specific',
      targetUserId: p.userId,
      targetUserName: p.userName || p.shopName,
      priority: 'high',
      isRead: false,
      createdAt: now,
    });

    realtimeEvents.broadcastToUser(p.userId, 'sms_balance_updated', {
      purchaseId,
      status: 'rejected',
      rejectedReason: reason || '',
    });

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'REJECT_SMS_PURCHASE',
      targetEntity: 'sms_purchase',
      targetId: purchaseId,
      targetName: p.userName || p.shopName,
      details: `এসএমএস রিকোয়েস্ট বাতিল করা হয়েছে (TrxID: ${p.trxId})${reason ? ', কারণ: ' + reason : ''}`,
      timestamp: now,
    });

    return res.json({ message: '❌ এসএমএস পেমেন্ট বাতিল করা হয়েছে এবং গ্রাহককে নোটিফিকেশন পাঠানো হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/users/:userId/set-sms-balance', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const { balance, note } = req.body;
    const exactBalance = Math.max(0, parseInt(balance, 10) || 0);

    const uRef = col(COLLECTIONS.USERS).doc(userId);
    const uSnap = await uRef.get();
    if (!uSnap.exists) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });

    await uRef.set({ smsBalance: exactBalance }, { merge: true });

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'admin',
      action: 'SET_EXACT_SMS_BALANCE',
      targetEntity: 'user',
      targetId: userId,
      targetName: uSnap.data()?.name || userId,
      details: `এসএমএস ব্যালেন্স সরাসরি সংশোধন করে ${exactBalance}টি করা হয়েছে${note ? ', নোট: ' + note : ''}`,
    });

    return res.json({
      message: `✅ ইউজারের এসএমএস ব্যালেন্স সংশোধন করা হয়েছে (${exactBalance}টি)`,
      balance: exactBalance,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/sms-packages
 */
router.get('/sms-packages', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const packages = await getDynamicSmsPackages();
    return res.json({ packages });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/admin/sms-packages
 */
router.put('/sms-packages', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { packages } = req.body;
    if (!Array.isArray(packages)) {
      return res.status(400).json({ error: 'প্যাকেজ তালিকা অ্যারে হতে হবে' });
    }

    const adminEmail = req.user?.email || 'admin@twing.com';
    await setSystemConfig('system_sms_packages', packages, adminEmail);

    await recordAdminAuditLog({
      adminEmail,
      action: 'UPDATE_SMS_PACKAGES',
      targetEntity: 'system_sms_packages',
      targetId: 'system_sms_packages',
      targetName: 'এসএমএস প্যাকেজ সেটিংস',
      details: `সুপার অ্যাডমিন এসএমএস প্যাকেজ তালিকা আপডেট করেছেন (${packages.length}টি প্যাকেজ)`,
    });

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
 */
router.post('/users/:userId/reset-sms', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { userId } = req.params;
    const { reason } = req.body;
    const now = Date.now();
    const adminEmail = req.user?.email || 'admin';

    const uRef = col(COLLECTIONS.USERS).doc(userId);
    const uSnap = await uRef.get();
    if (!uSnap.exists) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });

    await uRef.set({ smsBalance: 0 }, { merge: true });

    const pendSnap = await col(COLLECTIONS.SMS_PURCHASES).where('userId', '==', userId).get();
    for (const d of pendSnap.docs) {
      if (d.data()?.status === 'pending') {
        await d.ref.set({ status: 'cancelled' }, { merge: true });
      }
    }

    const notifId = 'notif_reset_' + now;
    await col(COLLECTIONS.NOTIFICATIONS).doc(notifId).set({
      id: notifId,
      title: '⚠️ এসএমএস প্যাকেজ রিসেট হয়েছে',
      message: `সুপার অ্যাডমিন আপনার এসএমএস প্যাকেজ ব্যালেন্স রিসেট করেছেন। নতুন প্যাকেজ ক্রয় করতে পারেন।${reason ? ' কারণ: ' + reason : ''}`,
      type: 'warning',
      target: 'specific',
      targetUserId: userId,
      targetUserName: uSnap.data()?.name || userId,
      priority: 'high',
      isRead: false,
      createdAt: now,
    });

    await recordAdminAuditLog({
      adminEmail,
      action: 'RESET_USER_SMS',
      targetEntity: 'user',
      targetId: userId,
      targetName: uSnap.data()?.name || userId,
      details: `ইউজারের এসএমএস ব্যালেন্স রিসেট (০) করা হয়েছে${reason ? '. কারণ: ' + reason : ''}`,
      timestamp: now,
    });

    return res.json({ message: '✅ ইউজারের এসএমএস প্যাকেজ ও ব্যালেন্স সম্পূর্ণ রিসেট (০) করা হয়েছে', balance: 0 });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/dashboard-banners
 */
router.get('/dashboard-banners', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const data = await getSystemConfig<any>('dashboard_banner_settings');
    if (data) {
      const cloned = { ...data };
      if (Array.isArray(cloned.banners)) {
        cloned.banners = cloned.banners
          .filter((b: any) => b.actionType !== 'subscription' && b.id !== 'banner_premium_upgrade')
          .map((b: any) => ({ ...b, imageUrl: '' }));
      }
      return res.json({ settings: cloned });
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
 */
router.post('/dashboard-banners', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { settings } = req.body;
    if (!settings) {
      return res.status(400).json({ error: 'ব্যানার সেটিংস পাওয়া যায়নি' });
    }
    const now = Date.now();
    const cleanedBanners = Array.isArray(settings.banners)
      ? settings.banners.map((b: any) => ({ ...b, imageUrl: '' }))
      : [];
    const updatedSettings = { ...settings, banners: cleanedBanners, updatedAt: now };

    await setSystemConfig('dashboard_banner_settings', updatedSettings, req.user?.email || 'admin');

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

router.get('/data/summary', requireStaffPermission('database_view'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const summary = await getSystemDataSummary();
    return res.json(summary);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'ডাটা সামারি লোড করতে ব্যর্থ' });
  }
});

router.get('/data/export-full', requireSuperAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const master = await exportMasterBackup();
    return res.json(master);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'মাস্টার ব্যাকআপ এক্সপোর্ট ব্যর্থ' });
  }
});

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

// ============================================================================
// LIVE FIRESTORE DATABASE VIEWER ENDPOINTS (লাইভ ফায়ারবেজ ডাটাবেজ ভিউয়ার)
// ============================================================================

router.get('/live-db/overview', requireStaffPermission('database_view'), async (_req: AuthenticatedRequest, res: Response) => {
  const startTime = Date.now();
  try {
    const tablesWithCounts = await Promise.all(
      ALL_COLLECTION_NAMES.map(async (cName) => {
        try {
          const [cntSnap, sampleSnap] = await Promise.all([
            col(cName).count().get(),
            col(cName).limit(5).get(),
          ]);
          const keySet = new Set<string>(['id']);
          sampleSnap.docs.forEach((d) => {
            Object.keys(d.data() || {}).forEach((k) => keySet.add(k));
          });
          return {
            name: cName,
            rowCount: cntSnap.data().count || 0,
            columnCount: keySet.size,
          };
        } catch (e: any) {
          return {
            name: cName,
            rowCount: 0,
            columnCount: 0,
            error: e.message,
          };
        }
      })
    );

    const totalRows = tablesWithCounts.reduce((acc, t) => acc + t.rowCount, 0);
    const latencyMs = Date.now() - startTime;

    return res.json({
      connected: true,
      storageType: 'firebase_firestore',
      database: firestoreDatabaseId,
      cluster: firebaseProjectId,
      host: 'firestore.googleapis.com',
      port: 443,
      region: 'Google Cloud Firestore',
      ssl: 'TLS Managed by Google Cloud',
      latencyMs,
      dbEngine: 'Firebase Cloud Firestore (Named Database)',
      versionSummary: `Project: ${firebaseProjectId}`,
      tables: tablesWithCounts.sort((a, b) => a.name.localeCompare(b.name)),
      totalRows,
      timestamp: Date.now(),
    });
  } catch (err: any) {
    console.error('Error fetching live-db overview:', err);
    return res.status(500).json({
      connected: false,
      error: err.message || 'ফায়ারবেজ ডাটাবেজ ওভারভিউ লোড করতে ব্যর্থ',
    });
  }
});

router.get('/live-db/table/:tableName', requireStaffPermission('database_view'), async (req: AuthenticatedRequest, res: Response) => {
  const { tableName } = req.params;
  const page = Math.max(1, parseInt((req.query.page as string) || '1', 10));
  const limit = Math.min(100, Math.max(5, parseInt((req.query.limit as string) || '25', 10)));
  const search = ((req.query.search as string) || '').trim().toLowerCase();
  const sortBy = ((req.query.sortBy as string) || '').trim();
  const sortOrder = ((req.query.sortOrder as string) || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  if (!ALL_COLLECTION_NAMES.includes(tableName)) {
    return res.status(404).json({ error: `কালেকশন '${tableName}' ডাটাবেজে পাওয়া যায়নি` });
  }

  try {
    const snap = await col(tableName).limit(500).get();
    let allRows = snap.docs.map((d) => docToObject(d)!);

    const keyTypes = new Map<string, string>();
    allRows.forEach((r) => {
      Object.entries(r).forEach(([k, v]) => {
        if (!keyTypes.has(k)) {
          keyTypes.set(k, v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
        }
      });
    });
    if (!keyTypes.has('id')) keyTypes.set('id', 'string');

    const columns = Array.from(keyTypes.entries()).map(([name, type]) => ({
      name,
      type,
      isNullable: true,
      defaultVal: null,
    }));

    if (search) {
      allRows = allRows.filter((row) =>
        Object.values(row).some((val) => {
          if (val === null || val === undefined) return false;
          const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
          return str.toLowerCase().includes(search);
        })
      );
    }

    const defaultSortKey =
      (sortBy && keyTypes.has(sortBy) && sortBy) ||
      (keyTypes.has('registeredAt') && 'registeredAt') ||
      (keyTypes.has('createdAt') && 'createdAt') ||
      (keyTypes.has('updatedAt') && 'updatedAt') ||
      (keyTypes.has('timestamp') && 'timestamp') ||
      'id';

    allRows.sort((a, b) => {
      const va = a[defaultSortKey];
      const vb = b[defaultSortKey];
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va ?? '').localeCompare(String(vb ?? ''));
      }
      return sortOrder === 'ASC' ? cmp : -cmp;
    });

    const totalCount = allRows.length;
    const offset = (page - 1) * limit;
    const pagedRows = allRows.slice(offset, offset + limit).map(maskSensitiveRow);

    return res.json({
      tableName,
      columns,
      rows: pagedRows,
      totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (err: any) {
    console.error(`Error querying collection ${tableName}:`, err);
    return res.status(500).json({ error: err.message || 'কালেকশন ডাটা ফেচ করতে সমস্যা হয়েছে' });
  }
});

/**
 * POST /api/admin/live-db/query
 * Safe Read-Only Query Runner over Firebase Firestore Collections
 * Supports: SELECT * | col1, col2 FROM <collection> [WHERE col = 'val'] [ORDER BY col ASC|DESC] [LIMIT N]
 */
router.post('/live-db/query', requireStaffPermission('database_view'), async (req: AuthenticatedRequest, res: Response) => {
  const { sql } = req.body;
  if (!sql || typeof sql !== 'string' || !sql.trim()) {
    return res.status(400).json({ error: 'কুয়েরি লিখুন (উদাহরণ: SELECT * FROM users LIMIT 20)' });
  }

  const cleanSql = sql.trim().replace(/;+\s*$/, '');
  const upper = cleanSql.toUpperCase();

  const isAllowedStart = upper.startsWith('SELECT');
  const forbiddenKeywords = ['DROP', 'DELETE', 'UPDATE', 'INSERT', 'ALTER', 'TRUNCATE', 'GRANT', 'REVOKE', 'CREATE', 'REPLACE', 'SET', 'COPY'];
  const containsForbidden = forbiddenKeywords.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(cleanSql));

  if (!isAllowedStart || containsForbidden) {
    return res.status(403).json({
      error: '⚠️ নিরাপত্তা সীমাবদ্ধতা: লাইভ ভিউয়ারে শুধুমাত্র পাঠযোগ্য (Read-Only) SELECT কুয়েরি চালানোর অনুমতি রয়েছে।',
    });
  }

  const startTime = Date.now();
  try {
    const match = cleanSql.match(
      /^SELECT\s+(.+?)\s+FROM\s+["'`]?([a-zA-Z0-9_]+)["'`]?(?:\s+WHERE\s+(.+?))?(?:\s+ORDER\s+BY\s+["'`]?([a-zA-Z0-9_]+)["'`]?(?:\s+(ASC|DESC))?)?(?:\s+LIMIT\s+(\d+))?$/i
    );

    if (!match) {
      return res.status(400).json({
        error: 'সিনট্যাক্স সঠিক নয়। উদাহরণ ব্যবহার করুন: SELECT * FROM users ORDER BY registeredAt DESC LIMIT 25',
      });
    }

    const selectPart = match[1].trim();
    const collectionName = match[2].trim();
    const wherePart = match[3]?.trim();
    const orderByCol = match[4]?.trim();
    const orderDir = (match[5] || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    const limitNum = Math.min(200, Math.max(1, parseInt(match[6] || '50', 10)));

    if (!ALL_COLLECTION_NAMES.includes(collectionName)) {
      return res.status(404).json({
        error: `কালেকশন '${collectionName}' পাওয়া যায়নি। উপলব্ধ কালেকশন: ${ALL_COLLECTION_NAMES.join(', ')}`,
      });
    }

    const snap = await col(collectionName).limit(500).get();
    let rows: Record<string, any>[] = snap.docs.map((d) => docToObject(d)!);

    if (wherePart) {
      const wMatch = wherePart.match(/^["'`]?([a-zA-Z0-9_]+)["'`]?\s*=\s*['"]?(.*?)['"]?$/);
      if (wMatch) {
        const wCol = wMatch[1];
        const wVal = wMatch[2];
        rows = rows.filter((r) => String(r[wCol] ?? '') === wVal);
      }
    }

    if (orderByCol) {
      rows.sort((a, b) => {
        const va = a[orderByCol];
        const vb = b[orderByCol];
        let cmp = 0;
        if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
        else cmp = String(va ?? '').localeCompare(String(vb ?? ''));
        return orderDir === 'ASC' ? cmp : -cmp;
      });
    }

    rows = rows.slice(0, limitNum).map(maskSensitiveRow);

    let columns: string[] = [];
    if (selectPart === '*') {
      const keySet = new Set<string>();
      rows.forEach((r) => Object.keys(r).forEach((k) => keySet.add(k)));
      columns = Array.from(keySet);
    } else {
      columns = selectPart.split(',').map((s) => s.trim().replace(/["'`]/g, ''));
      rows = rows.map((r) => {
        const projected: Record<string, any> = {};
        columns.forEach((c) => {
          projected[c] = r[c];
        });
        return projected;
      });
    }

    return res.json({
      columns,
      rows,
      rowCount: rows.length,
      executionTimeMs: Date.now() - startTime,
    });
  } catch (err: any) {
    return res.status(400).json({
      error: err.message || 'কুয়েরি এক্সিকিউট করতে ত্রুটি হয়েছে',
      executionTimeMs: Date.now() - startTime,
    });
  }
});

// =====================================================
// SUPER ADMIN PLATFORM & CATEGORY CONTROL + DIAGNOSTICS
// =====================================================
const VALID_CATEGORIES = new Set([
  'grocery',
  'pharmacy',
  'hardware',
  'ngo_somity',
  'dealer',
  'garments_worker',
  'shopping_mall',
]);

/**
 * GET /api/admin/platform-config
 */
router.get('/platform-config', requireSuperAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const config = await getPlatformConfig();
    return res.json({ config });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'প্ল্যাটফর্ম কনফিগ লোড করতে সমস্যা হয়েছে' });
  }
});

/**
 * PUT /api/admin/platform-config
 */
router.put('/platform-config', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const incoming = req.body?.config || req.body || {};
    const saved = await savePlatformConfig(incoming, req.user?.email || 'super_admin');

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'UPDATE_PLATFORM_CONFIG',
      targetEntity: 'PlatformControl',
      targetId: 'system_platform_config',
      targetName: `Config v${saved.configVersion}`,
      details: `মেইনটেন্যান্স: ${saved.maintenanceMode ? 'চালু' : 'বন্ধ'}, রেজিস্ট্রেশন: ${
        saved.registrationEnabled ? 'চালু' : 'বন্ধ'
      }, অ্যাডমিন অ্যালার্ট SMS: ${saved.notifySuperAdminOnSignup !== false ? 'চালু' : 'বন্ধ'}, অটো শুভেচ্ছা ও ১০ ফ্রি SMS: ${
        saved.sendWelcomeMessageOnSignup !== false ? 'চালু' : 'বন্ধ'
      }`,
    });

    realtimeEvents.broadcast('platform_config_updated', { config: saved });
    realtimeEvents.broadcastToAdmins('platform_config_updated', { config: saved });

    return res.json({
      success: true,
      message: `✅ সকল ক্যাটাগরি ও সিস্টেম সেটিংস সফলভাবে আপডেট হয়েছে (v${saved.configVersion})!`,
      config: saved,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'প্ল্যাটফর্ম কনফিগ সংরক্ষণে ব্যর্থ' });
  }
});

/**
 * POST /api/admin/diagnostics/run - Full DB & Tenant Integrity Audit + Optional Auto-Repair
 */
router.post('/diagnostics/run', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const autoFixAll = Boolean(req.body?.autoFixAll);
    const startMs = Date.now();
    const [health, usersSnap, storeSnap, custSnap, txSnap, foSnap] = await Promise.all([
      checkFirestoreHealth(),
      col(COLLECTIONS.USERS).get(),
      col(COLLECTIONS.STORE_PROFILES).get(),
      col(COLLECTIONS.CUSTOMERS).get(),
      col(COLLECTIONS.TRANSACTIONS).get(),
      col(COLLECTIONS.FIELD_OFFICERS).get(),
    ]);

    const users = usersSnap.docs.map((d) => docToObject<any>(d)!).filter(Boolean);
    const storesMap = new Map<string, any>();
    storeSnap.docs.forEach((d) => {
      const obj = docToObject<any>(d);
      if (obj) storesMap.set(d.id, obj);
    });

    const userIdsSet = new Set(users.map((u) => u.id));
    const custCounts = new Map<string, number>();
    custSnap.docs.forEach((d) => {
      const uid = d.data()?.userId;
      if (uid) custCounts.set(uid, (custCounts.get(uid) || 0) + 1);
    });
    const txCounts = new Map<string, number>();
    txSnap.docs.forEach((d) => {
      const uid = d.data()?.userId;
      if (uid) txCounts.set(uid, (txCounts.get(uid) || 0) + 1);
    });

    const issues: Array<{
      id: string;
      severity: 'warning' | 'error' | 'info';
      type: string;
      userId?: string;
      userName?: string;
      description: string;
      fixed?: boolean;
    }> = [];

    let fixedCount = 0;
    const now = Date.now();

    for (const u of users) {
      if (u.role === 'super_admin' || u.id === 'usr_super_admin' || isSandboxAccountRecord(u)) continue;
      const store = storesMap.get(u.id);
      const userBiz = String(u.businessType || 'grocery').trim();
      const storeBiz = store ? String(store.businessType || '').trim() : '';

      if (!store) {
        issues.push({
          id: `missing_store_${u.id}`,
          severity: 'warning',
          type: 'missing_store_profile',
          userId: u.id,
          userName: u.shopName || u.name,
          description: `${u.shopName || u.name} (${u.phone || u.id})-এর store_profiles ডকুমেন্ট পাওয়া যায়নি।`,
        });
        if (autoFixAll) {
          await col(COLLECTIONS.STORE_PROFILES).doc(u.id).set(
            {
              id: u.id,
              userId: u.id,
              name: u.shopName || u.name || 'আমার প্রতিষ্ঠান',
              owner: u.name || 'মালিক',
              phone: u.phone || '',
              address: u.address || 'বাংলাদেশ',
              businessType: VALID_CATEGORIES.has(userBiz) ? userBiz : 'grocery',
              updatedAt: now,
            },
            { merge: true }
          );
          issues[issues.length - 1].fixed = true;
          fixedCount += 1;
        }
      } else if (storeBiz && userBiz !== storeBiz) {
        issues.push({
          id: `biz_mismatch_${u.id}`,
          severity: 'error',
          type: 'category_mismatch',
          userId: u.id,
          userName: u.shopName || u.name,
          description: `ক্যাটাগরি অমিল: users (${userBiz}) বনাম store_profiles (${storeBiz})`,
        });
        if (autoFixAll) {
          const canonical = VALID_CATEGORIES.has(storeBiz)
            ? storeBiz
            : VALID_CATEGORIES.has(userBiz)
            ? userBiz
            : 'grocery';
          await Promise.all([
            col(COLLECTIONS.USERS).doc(u.id).set({ businessType: canonical, updatedAt: now }, { merge: true }),
            col(COLLECTIONS.STORE_PROFILES).doc(u.id).set({ businessType: canonical, updatedAt: now }, { merge: true }),
          ]);
          issues[issues.length - 1].fixed = true;
          fixedCount += 1;
        }
      }

      const realCusts = custCounts.get(u.id) || 0;
      const realTxs = txCounts.get(u.id) || 0;
      if (Number(u.totalCustomers || 0) !== realCusts || Number(u.totalTransactions || 0) !== realTxs) {
        issues.push({
          id: `count_drift_${u.id}`,
          severity: 'info',
          type: 'stale_counts',
          userId: u.id,
          userName: u.shopName || u.name,
          description: `কাউন্টার অমিল: কাস্টমার (${u.totalCustomers || 0} → ${realCusts}), লেনদেন (${
            u.totalTransactions || 0
          } → ${realTxs})`,
        });
        if (autoFixAll) {
          await col(COLLECTIONS.USERS)
            .doc(u.id)
            .set({ totalCustomers: realCusts, totalTransactions: realTxs, updatedAt: now }, { merge: true });
          issues[issues.length - 1].fixed = true;
          fixedCount += 1;
        }
      }
    }

    const officers = foSnap.docs.map((d) => docToObject<any>(d)!).filter(Boolean);
    for (const fo of officers) {
      if (fo.ownerUserId && !userIdsSet.has(fo.ownerUserId)) {
        issues.push({
          id: `orphan_fo_${fo.id}`,
          severity: 'warning',
          type: 'orphaned_field_officer',
          userId: fo.ownerUserId,
          userName: fo.name,
          description: `মাঠকর্মী "${fo.name}" (${fo.phone})-এর মূল সমিতি অ্যাকাউন্ট (${fo.ownerUserId}) খুঁজে পাওয়া যায়নি।`,
        });
      }
    }

    if (autoFixAll && fixedCount > 0) {
      await recordAdminAuditLog({
        adminEmail: req.user?.email || 'super_admin',
        action: 'SYSTEM_AUTO_REPAIR',
        targetEntity: 'SystemDiagnostics',
        targetId: 'auto_fix_all',
        targetName: `${fixedCount}টি সমস্যা সমাধান`,
        details: `সিস্টেম ডায়াগনস্টিকস চালিয়ে মোট ${fixedCount}টি অসঙ্গতি স্বয়ংক্রিয়ভাবে মেরামত করা হয়েছে`,
      });
    }

    return res.json({
      report: {
        checkedAt: now,
        durationMs: Date.now() - startMs,
        latencyMs: health.latencyMs,
        dbConnected: health.connected,
        summary: {
          totalUsers: users.filter((u) => u.role !== 'super_admin' && u.id !== 'usr_super_admin' && !isSandboxAccountRecord(u)).length,
          totalStoreProfiles: storeSnap.size,
          totalCustomers: custSnap.size,
          totalTransactions: txSnap.size,
          totalFieldOfficers: foSnap.size,
          issuesFound: issues.length,
          fixedCount,
        },
        issues,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'ডায়াগনস্টিকস চালাতে সমস্যা হয়েছে' });
  }
});

/**
 * POST /api/admin/users/:id/repair - Repair single user's profile sync, category, counts, and balances
 */
router.post('/users/:id/repair', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.params.id;
    if (userId === 'usr_super_admin') {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন অ্যাকাউন্ট এখানে পরিবর্তনযোগ্য নয়' });
    }

    const { targetBusinessType, recalculateBalances } = req.body || {};
    const userRef = col(COLLECTIONS.USERS).doc(userId);
    const storeRef = col(COLLECTIONS.STORE_PROFILES).doc(userId);
    const [userSnap, storeSnap, custSnap, txSnap] = await Promise.all([
      userRef.get(),
      storeRef.get(),
      col(COLLECTIONS.CUSTOMERS).where('userId', '==', userId).get(),
      col(COLLECTIONS.TRANSACTIONS).where('userId', '==', userId).get(),
    ]);

    if (!userSnap.exists) {
      return res.status(404).json({ error: 'ইউজার অ্যাকাউন্ট খুঁজে পাওয়া যায়নি' });
    }

    const userData = docToObject<any>(userSnap)!;
    const storeData = storeSnap.exists ? docToObject<any>(storeSnap)! : null;
    const now = Date.now();

    let resolvedBizType = String(userData.businessType || storeData?.businessType || 'grocery').trim();
    if (targetBusinessType && VALID_CATEGORIES.has(String(targetBusinessType).trim())) {
      resolvedBizType = String(targetBusinessType).trim();
    } else if (!VALID_CATEGORIES.has(resolvedBizType)) {
      resolvedBizType = 'grocery';
    }

    await Promise.all([
      userRef.set(
        {
          businessType: resolvedBizType,
          totalCustomers: custSnap.size,
          totalTransactions: txSnap.size,
          updatedAt: now,
        },
        { merge: true }
      ),
      storeRef.set(
        {
          id: userId,
          userId,
          name: storeData?.name || userData.shopName || userData.name || 'আমার প্রতিষ্ঠান',
          owner: storeData?.owner || userData.name || 'মালিক',
          phone: storeData?.phone || userData.phone || '',
          address: storeData?.address || userData.address || 'বাংলাদেশ',
          businessType: resolvedBizType,
          updatedAt: now,
        },
        { merge: true }
      ),
    ]);

    let balancesAdjusted = 0;
    if (recalculateBalances) {
      const txByCustomer = new Map<string, any[]>();
      txSnap.docs.forEach((d) => {
        const tx = docToObject<any>(d);
        if (tx && tx.customerId) {
          if (!txByCustomer.has(tx.customerId)) txByCustomer.set(tx.customerId, []);
          txByCustomer.get(tx.customerId)!.push(tx);
        }
      });

      for (const cDoc of custSnap.docs) {
        const cust = docToObject<any>(cDoc)!;
        const list = (txByCustomer.get(cust.id) || []).sort(
          (a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0)
        );
        if (list.length === 0) continue;

        let computedBalance = 0;
        for (const tx of list) {
          if (tx.type === 'sale') {
            const dueDelta =
              tx.dueAmount !== undefined && tx.dueAmount !== null ? Number(tx.dueAmount) : Number(tx.amount || 0);
            computedBalance += dueDelta;
          } else if (tx.type === 'payment') {
            computedBalance -= Number(tx.amount || 0);
          }
        }
        if (Math.abs(Number(cust.balance || 0) - computedBalance) > 0.01) {
          await cDoc.ref.set({ balance: computedBalance, updatedAt: now }, { merge: true });
          balancesAdjusted += 1;
        }
      }
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'REPAIR_USER_ACCOUNT',
      targetEntity: 'User',
      targetId: userId,
      targetName: userData.shopName || userData.name || userId,
      details: `ক্যাটাগরি: ${resolvedBizType}, কাস্টমার: ${custSnap.size}, লেনদেন: ${txSnap.size}${
        recalculateBalances ? `, ব্যালেন্স রিক্যালকুলেট: ${balancesAdjusted}টি` : ''
      }`,
    });

    return res.json({
      success: true,
      message: `✅ "${userData.shopName || userData.name}"-এর প্রোফাইল ও ডাটা সফলভাবে সিঙ্ক/মেরামত হয়েছে!`,
      businessType: resolvedBizType,
      totalCustomers: custSnap.size,
      totalTransactions: txSnap.size,
      balancesAdjusted,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'ইউজার ডাটা মেরামতে সমস্যা হয়েছে' });
  }
});

/**
 * GET /api/admin/sandbox-accounts
 * Super-Admin-Only: Ensures & lists all 7 passwordless internal category accounts
 */
router.get('/sandbox-accounts', requireSuperAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const provisioned = await ensureCategorySandboxAccounts();
    const sandboxIds = provisioned.map((p) => p.def.userId);

    const [custSnap, prodSnap, txSnap] = await Promise.all([
      col(COLLECTIONS.CUSTOMERS).where('userId', 'in', sandboxIds).get().catch(() => null),
      col(COLLECTIONS.PRODUCTS).where('userId', 'in', sandboxIds).get().catch(() => null),
      col(COLLECTIONS.TRANSACTIONS).where('userId', 'in', sandboxIds).get().catch(() => null),
    ]);

    const custCounts = new Map<string, number>();
    const prodCounts = new Map<string, number>();
    const txCounts = new Map<string, number>();

    custSnap?.docs.forEach((d) => {
      const uid = String(d.data()?.userId || '');
      if (uid) custCounts.set(uid, (custCounts.get(uid) || 0) + 1);
    });
    prodSnap?.docs.forEach((d) => {
      const uid = String(d.data()?.userId || '');
      if (uid) prodCounts.set(uid, (prodCounts.get(uid) || 0) + 1);
    });
    txSnap?.docs.forEach((d) => {
      const uid = String(d.data()?.userId || '');
      if (uid) txCounts.set(uid, (txCounts.get(uid) || 0) + 1);
    });

    const accounts = provisioned.map(({ def, user, store }) => ({
      id: def.userId,
      categoryId: def.categoryId,
      labelBn: def.labelBn,
      subtitleBn: def.subtitleBn,
      shopName: store.name || user.shopName || def.shopName,
      accentColor: def.accentColor,
      isSuperAdminSandbox: true,
      noCredentials: true,
      totalCustomers: custCounts.get(def.userId) || 0,
      totalProducts: prodCounts.get(def.userId) || 0,
      totalTransactions: txCounts.get(def.userId) || 0,
      lastActiveAt: Number(user.lastActiveAt || Date.now()),
    }));

    return res.json({ accounts, total: accounts.length });
  } catch (err: any) {
    console.error('Sandbox Accounts Fetch Error:', err);
    return res.status(500).json({ error: err.message || 'ক্যাটাগরি টেস্ট অ্যাকাউন্ট লোড ব্যর্থ হয়েছে' });
  }
});

/**
 * POST /api/admin/sandbox-accounts/:categoryId/enter
 * Super-Admin-Only: 1-click passwordless entry into a specific category's internal account
 */
router.post('/sandbox-accounts/:categoryId/enter', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const categoryId = String(req.params.categoryId || '').trim();
    if (!VALID_SANDBOX_CATEGORY_IDS.has(categoryId)) {
      return res.status(400).json({ error: 'সঠিক ক্যাটাগরি আইডি পাওয়া যায়নি' });
    }

    const provisioned = await ensureCategorySandboxAccounts(categoryId as SandboxCategoryId);
    const target = provisioned[0];
    if (!target) {
      return res.status(404).json({ error: 'ক্যাটাগরি অ্যাকাউন্ট তৈরি করা যায়নি' });
    }

    const now = Date.now();
    await col(COLLECTIONS.USERS)
      .doc(target.def.userId)
      .set({ lastActiveAt: now, updatedAt: now }, { merge: true })
      .catch(() => {});

    const adminIdentity = req.user?.email || req.user?.phone || 'super_admin';
    const targetUser = {
      ...stripSensitiveUserFields(target.user)!,
      id: target.def.userId,
      name: target.user.name || 'সুপার অ্যাডমিন (ডেভ)',
      phone: '',
      email: '',
      shopName: target.store.name || target.def.shopName,
      businessType: target.def.categoryId,
      role: 'user',
      status: 'active',
      isImpersonated: true,
      isSuperAdminSandbox: true,
      noCredentials: true,
      impersonatedBy: adminIdentity,
    };

    const targetStore = {
      ...target.store,
      id: target.def.userId,
      userId: target.def.userId,
      name: target.store.name || target.def.shopName,
      owner: target.store.owner || 'সুপার অ্যাডমিন (ডেভ)',
      phone: '',
      businessType: target.def.categoryId,
      currencySymbol: target.store.currencySymbol || '৳',
      isSuperAdminSandbox: true,
    };

    const token = generateToken({
      userId: target.def.userId,
      email: '',
      phone: '',
      name: targetUser.name,
      shopName: targetUser.shopName,
      role: 'user',
      isImpersonated: true,
      isSuperAdminSandbox: true,
      impersonatedBy: adminIdentity,
    });

    await recordAdminAuditLog({
      adminEmail: adminIdentity,
      action: 'ENTER_CATEGORY_SANDBOX',
      targetEntity: 'CategorySandbox',
      targetId: target.def.userId,
      targetName: `${target.def.labelBn} (${target.def.categoryId})`,
      details: `সুপার অ্যাডমিন ১-ক্লিকে "${target.def.labelBn}" ক্যাটাগরির ইন্টারনাল ডেভ/টেস্ট অ্যাকাউন্টে প্রবেশ করেছেন`,
    });

    return res.json({
      message: `✅ "${target.def.labelBn}" ক্যাটাগরির ইন্টারনাল অ্যাকাউন্টে প্রবেশ সম্পন্ন!`,
      token,
      user: targetUser,
      store: targetStore,
    });
  } catch (err: any) {
    console.error('Enter Category Sandbox Error:', err);
    return res.status(500).json({ error: err.message || 'ক্যাটাগরি অ্যাকাউন্টে প্রবেশ ব্যর্থ হয়েছে' });
  }
});

// ---------------- USER HISTORY & MOBILE LOOKUP (SUPER ADMIN & AUTHORIZED STAFF) ----------------

const BENGALI_DIGITS_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function toAsciiPhoneDigits(raw: string): string {
  return String(raw || '')
    .replace(/[০-৯]/g, (ch) => BENGALI_DIGITS_MAP[ch] ?? ch)
    .replace(/\D/g, '');
}

function hasAdminHistoryAccess(user: AuthenticatedRequest['user']): boolean {
  if (!user) return false;
  if (isUserSuperAdmin(user) || user.role === 'super_admin') return true;
  if ((user.role === 'staff' || user.role === 'manager' || user.role === 'admin') && Array.isArray(user.permissions)) {
    return (
      user.permissions.includes('*' as any) ||
      user.permissions.includes('all' as any) ||
      user.permissions.includes('users_view') ||
      user.permissions.includes('activity_logs_view') ||
      user.permissions.includes('reports_view') ||
      user.permissions.includes('sms_purchases_manage')
    );
  }
  return false;
}

function isRegularHistoryUser(u: Record<string, any>): boolean {
  const email = String(u.email || '').toLowerCase().trim();
  if (u.role === 'super_admin' || u.id === 'usr_super_admin') return false;
  if (email === 'siftibrahim@gmail.com' || email === 'admin@twing.com') return false;
  if (u.shopName === 'সুপার অ্যাডমিন ড্যাশবোর্ড') return false;
  return true;
}

/**
 * GET /api/admin/user-history/overview
 * Global feed across all users' transactions, cashbook expenses, SMS purchases, and sent SMS logs
 */
router.get('/user-history/overview', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!hasAdminHistoryAccess(req.user)) {
      return res.status(403).json({ error: 'ইউজার হিস্ট্রি দেখার অনুমতি আপনার অ্যাকাউন্টে নেই।' });
    }

    const search = String(req.query.search || '').trim();
    const limitNum = Math.min(400, Math.max(20, parseInt(String(req.query.limit || '200'), 10) || 200));

    const [usersSnap, custSnap, txSnap, expSnap, smsPurchaseSnap, smsLogSnap] = await Promise.all([
      col(COLLECTIONS.USERS).get(),
      col(COLLECTIONS.CUSTOMERS).get(),
      col(COLLECTIONS.TRANSACTIONS).get(),
      col(COLLECTIONS.EXPENSES).get(),
      col(COLLECTIONS.SMS_PURCHASES).get(),
      col(COLLECTIONS.SMS_LOGS).get(),
    ]);

    const userMap = new Map<string, Record<string, any>>();
    usersSnap.docs.forEach((d) => {
      const obj = docToObject<any>(d);
      if (obj) userMap.set(obj.id, obj);
    });

    const customerMap = new Map<string, { name: string; phone: string }>();
    custSnap.docs.forEach((d) => {
      const c = d.data() || {};
      const cid = c.id || d.id;
      customerMap.set(cid, {
        name: c.name || 'গ্রাহক',
        phone: c.phone || '',
      });
    });

    const qLower = search.toLowerCase();
    const qDigits = toAsciiPhoneDigits(search);
    const qNormalized = qDigits.length >= 6 ? normalizePhone(qDigits) : '';

    const matchesQuery = (...fields: Array<unknown>): boolean => {
      if (!search) return true;
      for (const f of fields) {
        const s = String(f || '');
        if (!s) continue;
        if (s.toLowerCase().includes(qLower)) return true;
        if (qDigits.length >= 3) {
          const fd = toAsciiPhoneDigits(s);
          if (fd && (fd.includes(qDigits) || (qNormalized && normalizePhone(fd) === qNormalized))) return true;
        }
      }
      return false;
    };

    const transactions = txSnap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => {
        const owner = userMap.get(row.userId) || {};
        const cust = customerMap.get(row.customerId) || { name: 'খুচরা/সদস্য', phone: '' };
        return {
          id: row.id,
          userId: row.userId,
          userName: owner.name || 'ইউজার',
          userPhone: owner.phone || '',
          shopName: owner.shopName || 'দোকান',
          customerId: row.customerId,
          customerName: cust.name,
          customerPhone: cust.phone,
          type: row.type,
          amount: Number(row.amount || 0),
          paidAmount: row.paidAmount !== undefined ? Number(row.paidAmount) : undefined,
          dueAmount: row.dueAmount !== undefined ? Number(row.dueAmount) : undefined,
          description: row.description || '',
          receiptNo: row.receiptNo || '',
          paymentMethod: row.paymentMethod || 'cash',
          date: row.date || '',
          time: row.time || '',
          recordedByName: row.recordedByName || '',
          createdAt: Number(row.createdAt || 0),
        };
      })
      .filter((t) =>
        matchesQuery(t.userName, t.userPhone, t.shopName, t.customerName, t.customerPhone, t.receiptNo, t.description)
      )
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, limitNum);

    const expenses = expSnap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => {
        const owner = userMap.get(row.userId) || {};
        return {
          id: row.id,
          userId: row.userId,
          userName: owner.name || 'ইউজার',
          userPhone: owner.phone || '',
          shopName: owner.shopName || 'দোকান',
          type: row.type || 'expense',
          category: row.category || 'অন্যান্য',
          amount: Number(row.amount || 0),
          description: row.description || row.title || '',
          date: row.date || '',
          time: row.time || '',
          createdAt: Number(row.createdAt || 0),
        };
      })
      .filter((e) => matchesQuery(e.userName, e.userPhone, e.shopName, e.category, e.description))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, limitNum);

    const smsPurchases = smsPurchaseSnap.docs
      .map((d) => docToObject<any>(d)!)
      .filter((row) => row.status !== 'initiated')
      .map((row) => {
        const owner = userMap.get(row.userId) || {};
        return {
          id: row.id,
          documentNo: row.documentNo || `SMS-${String(row.createdAt || row.id || '').slice(-8).toUpperCase()}`,
          userId: row.userId,
          userName: row.userName || owner.name || 'ইউজার',
          userPhone: row.accountPhone || owner.phone || row.userPhone || '',
          senderNumber: row.senderNumber || row.userPhone || '',
          accountPhone: row.accountPhone || owner.phone || '',
          shopName: row.shopName || owner.shopName || 'দোকান',
          shopAddress: row.shopAddress || owner.address || '',
          packageName: row.packageName || `${Number(row.smsCount || 0)}টি SMS প্যাকেজ`,
          smsCount: Number(row.smsCount || 0),
          amount: Number(row.amount || 0),
          paymentMethod: row.paymentMethod,
          paymentMode: row.paymentMode || 'manual_mfs',
          bankDetails: row.bankDetails || null,
          trxId: row.trxId,
          status: row.status,
          isCredited: Boolean(row.isCredited || row.status === 'confirmed' || row.status === 'approved'),
          rejectedReason: row.rejectedReason || '',
          createdAt: Number(row.createdAt || 0),
          approvedAt: row.approvedAt ? Number(row.approvedAt) : null,
          approvedBy: row.approvedBy || '',
        };
      })
      .filter((p) =>
        matchesQuery(p.userName, p.userPhone, p.senderNumber, p.shopName, p.trxId, p.documentNo, p.packageName)
      )
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, limitNum);

    const smsLogs = smsLogSnap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => {
        const owner = userMap.get(row.userId) || {};
        return {
          id: row.id,
          userId: row.userId,
          userName: row.userName || owner.name || 'ইউজার',
          userPhone: row.userPhone || owner.phone || '',
          shopName: row.shopName || owner.shopName || 'দোকান',
          customerName: row.customerName || 'গ্রাহক',
          customerPhone: row.customerPhone || '',
          message: row.message || '',
          templateId: row.templateId || null,
          smsType: row.smsType || 'tagada',
          status: row.status || 'sent',
          costSms: Number(row.costSms ?? 1),
          createdAt: Number(row.createdAt || 0),
        };
      })
      .filter((l) =>
        matchesQuery(l.userName, l.userPhone, l.shopName, l.customerName, l.customerPhone, l.message)
      )
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, limitNum);

    const activeUsers = Array.from(userMap.values())
      .filter(isRegularHistoryUser)
      .map((u) => stripSensitiveUserFields(u)!)
      .sort((a, b) => Number(b.lastActiveAt || b.registeredAt || 0) - Number(a.lastActiveAt || a.registeredAt || 0))
      .slice(0, 60);

    return res.json({
      transactions,
      expenses,
      smsPurchases,
      smsLogs,
      recentUsers: activeUsers,
      totals: {
        totalUsers: Array.from(userMap.values()).filter(isRegularHistoryUser).length,
        totalTransactions: txSnap.size,
        totalExpenses: expSnap.size,
        totalSmsPurchases: smsPurchaseSnap.docs.filter((d) => d.data()?.status !== 'initiated').length,
        totalSmsLogs: smsLogSnap.size,
      },
    });
  } catch (err: any) {
    console.error('Admin user-history overview error:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/user-history/by-phone
 * Search user by mobile phone number (or userId) and return their complete 360-degree ledger & SMS dossier
 */
router.get('/user-history/by-phone', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!hasAdminHistoryAccess(req.user)) {
      return res.status(403).json({ error: 'ইউজারের তথ্য অনুসন্ধানের অনুমতি আপনার অ্যাকাউন্টে নেই।' });
    }

    const rawPhone = String(req.query.phone || '').trim();
    const explicitUserId = String(req.query.userId || '').trim();

    if (!rawPhone && !explicitUserId) {
      return res.status(400).json({ error: 'অনুসন্ধানের জন্য মোবাইল নম্বর বা ইউজার আইডি প্রদান করুন' });
    }

    const usersSnap = await col(COLLECTIONS.USERS).get();
    const allUsers = usersSnap.docs
      .map((d) => docToObject<any>(d)!)
      .filter((u) => isRegularHistoryUser(u) || (explicitUserId && u.id === explicitUserId));

    const queryDigits = toAsciiPhoneDigits(rawPhone);
    const queryNormalized = queryDigits.length >= 6 ? normalizePhone(queryDigits) : '';
    const queryLower = rawPhone.toLowerCase();

    let matches: any[] = [];
    if (explicitUserId) {
      const found = allUsers.find((u) => u.id === explicitUserId);
      if (found) matches = [stripSensitiveUserFields(found)!];
    }

    if (matches.length === 0 && rawPhone) {
      // Score matches so exact normalized phone appears first
      const scored = allUsers
        .map((u) => {
          const uDigits = toAsciiPhoneDigits(String(u.phone || ''));
          const uNorm = uDigits ? normalizePhone(uDigits) : '';
          let score = 0;
          if (queryNormalized && uNorm && uNorm === queryNormalized) score = 100;
          else if (queryDigits && uDigits && uDigits === queryDigits) score = 95;
          else if (queryDigits.length >= 4 && (uDigits.endsWith(queryDigits) || uNorm.endsWith(queryDigits))) score = 80;
          else if (queryDigits.length >= 3 && (uDigits.includes(queryDigits) || uNorm.includes(queryDigits))) score = 60;
          else if (
            String(u.name || '').toLowerCase().includes(queryLower) ||
            String(u.shopName || '').toLowerCase().includes(queryLower) ||
            String(u.id || '').toLowerCase() === queryLower
          ) {
            score = 40;
          }
          return { user: stripSensitiveUserFields(u)!, score };
        })
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score);

      matches = scored.map((s) => s.user).slice(0, 20);
    }

    if (matches.length === 0) {
      return res.json({
        matches: [],
        selectedUser: null,
        storeProfile: null,
        customers: [],
        transactions: [],
        expenses: [],
        smsPurchases: [],
        smsLogs: [],
        fieldOfficers: [],
        stats: null,
      });
    }

    const selectedUser = (explicitUserId && matches.find((m) => m.id === explicitUserId)) || matches[0];
    const uid = selectedUser.id;

    const [storeSnap, custSnap, txSnap, expSnap, smsPurchaseSnap, smsLogSnap, foSnap] = await Promise.all([
      col(COLLECTIONS.STORE_PROFILES).doc(uid).get(),
      col(COLLECTIONS.CUSTOMERS).where('userId', '==', uid).get(),
      col(COLLECTIONS.TRANSACTIONS).where('userId', '==', uid).get(),
      col(COLLECTIONS.EXPENSES).where('userId', '==', uid).get(),
      col(COLLECTIONS.SMS_PURCHASES).where('userId', '==', uid).get(),
      col(COLLECTIONS.SMS_LOGS).where('userId', '==', uid).get(),
      col(COLLECTIONS.FIELD_OFFICERS).where('ownerUserId', '==', uid).get(),
    ]);

    const storeProfile = storeSnap.exists ? docToObject<any>(storeSnap) : null;

    const customers = custSnap.docs
      .map((d) => docToObject<any>(d)!)
      .map((c) => ({
        id: c.id,
        name: c.name || 'গ্রাহক',
        phone: c.phone || '',
        address: c.address || '',
        balance: Number(c.balance || 0),
        savingsBalance: Number(c.savingsBalance || 0),
        samityCenter: c.samityCenter || '',
        updatedAt: Number(c.updatedAt || c.createdAt || 0),
      }))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    const custLookup = new Map<string, { name: string; phone: string }>();
    customers.forEach((c) => custLookup.set(c.id, { name: c.name, phone: c.phone }));

    const transactions = txSnap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => {
        const cust = custLookup.get(row.customerId) || { name: 'খুচরা/সদস্য', phone: '' };
        return {
          id: row.id,
          userId: uid,
          customerId: row.customerId,
          customerName: cust.name,
          customerPhone: cust.phone,
          type: row.type,
          amount: Number(row.amount || 0),
          paidAmount: row.paidAmount !== undefined ? Number(row.paidAmount) : undefined,
          dueAmount: row.dueAmount !== undefined ? Number(row.dueAmount) : undefined,
          balanceAfter: Number(row.balanceAfter || 0),
          description: row.description || '',
          receiptNo: row.receiptNo || '',
          paymentMethod: row.paymentMethod || 'cash',
          date: row.date || '',
          time: row.time || '',
          recordedByName: row.recordedByName || '',
          createdAt: Number(row.createdAt || 0),
        };
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const expenses = expSnap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => ({
        id: row.id,
        userId: uid,
        type: row.type || 'expense',
        category: row.category || 'অন্যান্য',
        amount: Number(row.amount || 0),
        description: row.description || row.title || '',
        date: row.date || '',
        time: row.time || '',
        recordedByName: row.recordedByName || '',
        createdAt: Number(row.createdAt || 0),
      }))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const smsPurchases = smsPurchaseSnap.docs
      .map((d) => docToObject<any>(d)!)
      .filter((row) => row.status !== 'initiated')
      .map((row) => ({
        id: row.id,
        documentNo: row.documentNo || `SMS-${String(row.createdAt || row.id || '').slice(-8).toUpperCase()}`,
        userId: uid,
        userName: row.userName || selectedUser.name || 'ইউজার',
        userPhone: row.accountPhone || selectedUser.phone || row.userPhone || '',
        senderNumber: row.senderNumber || row.userPhone || '',
        accountPhone: row.accountPhone || selectedUser.phone || '',
        shopName: row.shopName || storeProfile?.name || selectedUser.shopName || 'দোকান',
        shopAddress: row.shopAddress || storeProfile?.address || selectedUser.address || '',
        packageName: row.packageName || `${Number(row.smsCount || 0)}টি SMS প্যাকেজ`,
        smsCount: Number(row.smsCount || 0),
        amount: Number(row.amount || 0),
        paymentMethod: row.paymentMethod,
        paymentMode: row.paymentMode || 'manual_mfs',
        bankDetails: row.bankDetails || null,
        trxId: row.trxId,
        status: row.status,
        isCredited: Boolean(row.isCredited || row.status === 'confirmed' || row.status === 'approved'),
        rejectedReason: row.rejectedReason || '',
        createdAt: Number(row.createdAt || 0),
        approvedAt: row.approvedAt ? Number(row.approvedAt) : null,
        approvedBy: row.approvedBy || '',
      }))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const smsLogs = smsLogSnap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => ({
        id: row.id,
        userId: uid,
        userName: row.userName || selectedUser.name || 'ইউজার',
        userPhone: row.userPhone || selectedUser.phone || '',
        shopName: row.shopName || storeProfile?.name || selectedUser.shopName || 'দোকান',
        customerName: row.customerName || 'গ্রাহক',
        customerPhone: row.customerPhone || '',
        message: row.message || '',
        templateId: row.templateId || null,
        smsType: row.smsType || 'tagada',
        status: row.status || 'sent',
        costSms: Number(row.costSms ?? 1),
        createdAt: Number(row.createdAt || 0),
      }))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const fieldOfficers = foSnap.docs
      .map((d) => maskSensitiveRow(docToObject<any>(d)!))
      .map((fo) => ({
        id: fo.id,
        name: fo.name || 'মাঠকর্মী',
        phone: fo.phone || '',
        status: fo.status || 'active',
        assignedCenters: Array.isArray(fo.assignedCenters) ? fo.assignedCenters : [],
        createdAt: Number(fo.createdAt || 0),
      }));

    let totalSalesAmount = 0;
    let totalCashCollected = 0;
    transactions.forEach((tx) => {
      if (tx.type === 'sale') {
        totalSalesAmount += Number(tx.amount || 0);
        if (tx.paidAmount !== undefined) totalCashCollected += Number(tx.paidAmount || 0);
      } else if (tx.type === 'payment') {
        totalCashCollected += Number(tx.amount || 0);
      }
    });

    let totalExpensesAmount = 0;
    let totalCashbookIncome = 0;
    expenses.forEach((ex) => {
      if (ex.type === 'expense') totalExpensesAmount += Number(ex.amount || 0);
      else if (ex.type === 'income') totalCashbookIncome += Number(ex.amount || 0);
    });

    const confirmedPurchases = smsPurchases.filter((p) => p.status === 'confirmed' || p.status === 'approved');
    const stats = {
      totalCustomers: customers.length,
      totalDue: customers.reduce((sum, c) => sum + Math.max(0, Number(c.balance || 0)), 0),
      totalTransactionsCount: transactions.length,
      totalSalesAmount,
      totalCashCollected,
      totalExpensesAmount,
      totalCashbookIncome,
      totalSmsPurchased: confirmedPurchases.reduce((sum, p) => sum + Number(p.smsCount || 0), 0),
      totalSmsPurchaseAmount: confirmedPurchases.reduce((sum, p) => sum + Number(p.amount || 0), 0),
      totalSmsPurchaseRequests: smsPurchases.length,
      totalSmsSent: smsLogs.filter((l) => l.status === 'sent').length,
      totalSmsFailed: smsLogs.filter((l) => l.status !== 'sent').length,
      fieldOfficersCount: fieldOfficers.length,
    };

    return res.json({
      matches,
      selectedUser,
      storeProfile,
      customers,
      transactions,
      expenses,
      smsPurchases,
      smsLogs,
      fieldOfficers,
      stats,
    });
  } catch (err: any) {
    console.error('Admin user-history by-phone error:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/admin/visitor-analytics (Super Admin ONLY)
 * Returns daily visitor counts, unique visitors, country breakdown, device split,
 * 3-month rolling window summary, and recent visitor IP logs for both TwingHisabi and TwingSave.
 */
router.get('/visitor-analytics', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const appParam = String(req.query.app || 'all').toLowerCase();
    const rangeParam = String(req.query.range || '7d').toLowerCase();
    const search = String(req.query.search || '').slice(0, 80);
    const limit = Number(req.query.limit || 120);

    const report = await getVisitorAnalyticsReport({
      app: appParam === 'twinghisabi' || appParam === 'twingsave' ? appParam : 'all',
      range: rangeParam === 'today' || rangeParam === '7d' || rangeParam === '30d' || rangeParam === '3m' ? rangeParam : '7d',
      search,
      limit,
    });
    return res.json(report);
  } catch (err: any) {
    console.error('Admin visitor-analytics error:', err);
    return res.status(500).json({ error: err?.message || 'ভিজিটর ডাটা লোড করতে সমস্যা হয়েছে।' });
  }
});

/**
 * POST /api/admin/visitor-analytics/cleanup (Super Admin ONLY)
 * Manually triggers rolling 3-month retention cleanup (drops oldest month(s) outside latest 3).
 */
router.post('/visitor-analytics/cleanup', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const result = await cleanupOldVisitorData();
    await recordAdminAuditLog({
      action: 'VISITOR_ANALYTICS_CLEANUP',
      adminEmail: req.user?.email || 'super_admin',
      targetEntity: 'system',
      targetId: 'visitor_analytics',
      details: `Kept months: ${result.keptMonths.join(', ')} | Deleted stats: ${result.deletedStatsCount}, logs: ${result.deletedLogsCount}`,
    }).catch(() => {});
    return res.json({
      ok: true,
      ...result,
    });
  } catch (err: any) {
    console.error('Admin visitor-analytics cleanup error:', err);
    return res.status(500).json({ error: err?.message || 'পুরোনো ডাটা পরিষ্কার করতে সমস্যা হয়েছে।' });
  }
});

/**
 * Super Admin App & Software Store Management (ClipSave /apps)
 * Stores ONLY metadata + validated external download URLs (zero heavy file hosting).
 */
router.get('/apps', requireSuperAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [snap, dlSettings] = await Promise.all([
      col(COLLECTIONS.STORE_APPS).get(),
      getSystemConfig<any>('system_downloader_settings'),
    ]);
    const apps = snap.docs
      .map((d) => docToObject<any>(d))
      .filter((a): a is Record<string, any> => Boolean(a))
      .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));

    const countdownSec = Math.min(15, Math.max(5, Number(dlSettings?.appDownloadCountdownSec) || 10));
    const categories = sanitizeAppCategories(dlSettings?.appCategories);
    return res.json({ apps, categories, countdownSec });
  } catch (err: any) {
    console.error('Admin GET /apps error:', err);
    return res.status(500).json({ error: err?.message || 'অ্যাপ তালিকা লোড করতে সমস্যা হয়েছে।' });
  }
});

router.put('/apps/categories', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawList = req.body?.categories;
    if (!Array.isArray(rawList)) {
      return res.status(400).json({ error: 'ক্যাটাগরি তালিকা সঠিক নয়।' });
    }
    const cleaned = sanitizeAppCategories(rawList);
    const existing = (await getSystemConfig<any>('system_downloader_settings')) || {};
    await setSystemConfig(
      'system_downloader_settings',
      { ...existing, appCategories: cleaned, updatedAt: Date.now() },
      req.user?.email || 'super_admin'
    );
    return res.json({
      ok: true,
      categories: cleaned,
      message: `✅ ক্যাটাগরি তালিকা সংরক্ষণ করা হয়েছে (${cleaned.length}টি)!`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'ক্যাটাগরি সেভ করতে সমস্যা হয়েছে।' });
  }
});

router.put('/apps/countdown', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const sec = Math.min(15, Math.max(5, Math.round(Number(req.body?.countdownSec) || 10)));
    const existing = (await getSystemConfig<any>('system_downloader_settings')) || {};
    await setSystemConfig(
      'system_downloader_settings',
      { ...existing, appDownloadCountdownSec: sec, updatedAt: Date.now() },
      req.user?.email || 'super_admin'
    );
    return res.json({ ok: true, countdownSec: sec, message: `✅ অ্যাড কাউন্টডাউন ${sec} সেকেন্ড সেট করা হয়েছে!` });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'কাউন্টডাউন সেভ করতে সমস্যা হয়েছে।' });
  }
});

// Super Admin AI Auto-App Publisher config & instant discovery trigger
router.get('/apps/ai-config', requireSuperAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const config = await loadAiAppsConfig();
    return res.json({
      ok: true,
      config,
      freeModeReady: true,
      geminiKeyConfigured: isGeminiApiConfigured(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'AI অ্যাপ কনফিগ লোড করতে সমস্যা হয়েছে।' });
  }
});

router.put('/apps/ai-config', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const prev = await loadAiAppsConfig();
    const config = await saveAiAppsConfig({
      ...(body.enabled !== undefined
        ? { enabled: Boolean(body.enabled), manuallyDisabled: !Boolean(body.enabled) }
        : {}),
      ...(body.dailyCount !== undefined ? { dailyCount: Number(body.dailyCount) } : {}),
      ...(body.autoPublish !== undefined ? { autoPublish: Boolean(body.autoPublish) } : {}),
      ...(body.fetchIcons !== undefined ? { fetchIcons: Boolean(body.fetchIcons) } : {}),
      ...(Array.isArray(body.platforms) ? { platforms: body.platforms } : {}),
      ...(body.scheduleMode === 'batch' || body.scheduleMode === 'spread'
        ? { scheduleMode: body.scheduleMode }
        : {}),
    });
    const justEnabled = !prev.enabled && config.enabled;
    const triggeredNow = justEnabled && config.todayGeneratedCount < config.dailyCount;
    if (triggeredNow) {
      setImmediate(() => {
        discoverAndPublishFreeApps({
          count: 1,
          platform: config.platforms[0] || 'android',
          autoPublish: config.autoPublish,
          fetchIcons: config.fetchIcons,
          isScheduled: true,
        }).catch((e) => console.warn('⚠️ Immediate Free App run warning:', e?.message || e));
      });
    }
    return res.json({
      ok: true,
      config,
      freeModeReady: true,
      geminiKeyConfigured: isGeminiApiConfigured(),
      message: config.enabled
        ? triggeredNow
          ? `✅ ১০০% ফ্রি অটো-অ্যাপ চালু হয়েছে! প্রথম অ্যাপটি এখনই ব্যাকগ্রাউন্ডে যোগ হচ্ছে (১ মিনিটের মধ্যে দেখা যাবে)।`
          : `✅ ১০০% ফ্রি অটো-অ্যাপ চালু হয়েছে! প্রতিদিন ${config.dailyCount}টি ফ্রি ও অফিসিয়াল অ্যাপ স্বয়ংক্রিয়ভাবে যোগ হবে।`
        : '⏸️ অটো-অ্যাপ সাময়িকভাবে বন্ধ রাখা হয়েছে।',
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'AI অ্যাপ সেটিংস সংরক্ষণ করতে সমস্যা হয়েছে।' });
  }
});

router.post('/apps/ai-generate', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const count = Math.min(5, Math.max(1, Number(body.count) || 2));
    const result = await discoverAndPublishFreeApps({
      count,
      platform: typeof body.platform === 'string' ? (body.platform as any) : 'all',
      category: typeof body.category === 'string' ? body.category : undefined,
      topicHint: typeof body.topicHint === 'string' ? body.topicHint.slice(0, 160) : undefined,
      autoPublish: body.autoPublish !== undefined ? Boolean(body.autoPublish) : undefined,
      fetchIcons: body.fetchIcons !== undefined ? Boolean(body.fetchIcons) : undefined,
      isScheduled: false,
    });
    const config = await loadAiAppsConfig();
    if (!result.ok) {
      return res.status(result.status === 'missing_api_key' ? 400 : 502).json({
        ...result,
        config,
        geminiKeyConfigured: isGeminiApiConfigured(),
      });
    }
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'AI_GENERATE_APPS',
      targetEntity: 'StoreApp',
      targetId: result.apps[0]?.id || 'batch',
      targetName: `${result.generatedCount} Free Official Apps`,
      details: `AI দিয়ে ${result.generatedCount}টি ফ্রি অ্যাপ যোগ (${result.iconsFound}টি আইকনসহ)`,
    }).catch(() => {});
    return res.json({
      ...result,
      config,
      geminiKeyConfigured: isGeminiApiConfigured(),
    });
  } catch (err: any) {
    console.error('Admin POST /apps/ai-generate error:', err);
    return res.status(500).json({ error: err?.message || 'AI অ্যাপ খুঁজতে সমস্যা হয়েছে।' });
  }
});

router.post('/apps/ai-check-updates', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const limit = Math.min(8, Math.max(1, Math.round(Number(body.limit) || 5)));
    const appId = typeof body.appId === 'string' && body.appId.trim() ? body.appId.trim().slice(0, 140) : undefined;
    const result = await checkAndUpdateAppVersions({ limit, appId });
    const config = await loadAiAppsConfig();

    if (result.updatedCount > 0) {
      await recordAdminAuditLog({
        adminEmail: req.user?.email || 'super_admin',
        action: 'AI_CHECK_APP_VERSIONS',
        targetEntity: 'StoreApp',
        targetId: result.updates[0]?.id || 'batch',
        targetName: `${result.updatedCount} App Version Updates`,
        details: result.updates
          .map((u) => `${u.name}: v${u.oldVersion} → v${u.newVersion}`)
          .join(', ')
          .slice(0, 300),
      }).catch(() => {});
    }

    return res.status(result.ok ? 200 : 502).json({
      ...result,
      config,
      geminiKeyConfigured: isGeminiApiConfigured(),
    });
  } catch (err: any) {
    console.error('Admin POST /apps/ai-check-updates error:', err);
    return res.status(500).json({ error: err?.message || 'অ্যাপ ভার্সন চেক করতে সমস্যা হয়েছে।' });
  }
});

router.post('/apps', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const raw = req.body && typeof req.body === 'object' ? req.body : {};
    const name = String(raw.name || '').trim().slice(0, 120);
    if (!name) return res.status(400).json({ error: 'অ্যাপের নাম দিন।' });

    const dlCheck = validateSafeExternalUrl(raw.downloadUrl, false, { requireHttps: true });
    if (!dlCheck.valid) return res.status(400).json({ error: dlCheck.error || 'সঠিক https:// ডাউনলোড লিংক দিন।' });

    const iconCheck = validateSafeImageUrl(raw.iconUrl, { allowEmpty: true, maxDataBytes: 95 * 1024 });
    if (!iconCheck.valid) return res.status(400).json({ error: `আইকন ছবি: ${iconCheck.error}` });

    const screenshotUrls = (Array.isArray(raw.screenshotUrls) ? raw.screenshotUrls : [])
      .map((u: unknown) => validateSafeImageUrl(u, { allowEmpty: true, maxDataBytes: 220 * 1024 }))
      .filter((r: { valid: boolean; url: string }) => r.valid && r.url)
      .map((r: { valid: boolean; url: string }) => r.url)
      .slice(0, 6);

    const platform = VALID_APP_PLATFORMS.includes(raw.platform) ? raw.platform : 'android';
    const now = Date.now();
    const id = `app_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const slug = `${slugifyAppName(name)}-${id.slice(-5)}`;

    const docData = {
      id,
      slug,
      name,
      developer: String(raw.developer || 'Verified Publisher').trim().slice(0, 100),
      platform,
      category: String(raw.category || 'Tools').trim().slice(0, 60),
      version: String(raw.version || '1.0').trim().slice(0, 40),
      fileSize: String(raw.fileSize || '').trim().slice(0, 40),
      shortDescription: String(raw.shortDescription || '').trim().slice(0, 240),
      fullDescription: String(raw.fullDescription || '').trim().slice(0, 4000),
      iconUrl: iconCheck.url,
      screenshotUrls,
      downloadUrl: dlCheck.url,
      linkSource: String(raw.linkSource || '').trim().slice(0, 60) || detectLinkSource(dlCheck.url),
      rating: Math.min(5, Math.max(1, Number(raw.rating) || 4.8)),
      downloadsCount: 0,
      isFeatured: Boolean(raw.isFeatured),
      isPublished: raw.isPublished !== false,
      createdAt: now,
      updatedAt: now,
    };

    await col(COLLECTIONS.STORE_APPS).doc(id).set(docData);
    invalidateStoreAppsSeoCache();
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'CREATE_STORE_APP',
      targetEntity: 'StoreApp',
      targetId: id,
      targetName: name,
      details: `নতুন অ্যাপ যোগ (${platform}, ${docData.isPublished ? 'Published' : 'Draft'})`,
    }).catch(() => {});

    return res.status(201).json({ app: docData, message: '✅ অ্যাপটি সফলভাবে যুক্ত হয়েছে!' });
  } catch (err: any) {
    console.error('Admin POST /apps error:', err);
    return res.status(500).json({ error: err?.message || 'অ্যাপ যোগ করতে সমস্যা হয়েছে।' });
  }
});

router.put('/apps/:id', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id || id.includes('/')) return res.status(400).json({ error: 'অবৈধ অ্যাপ আইডি।' });
    const ref = col(COLLECTIONS.STORE_APPS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'অ্যাপটি পাওয়া যায়নি।' });

    const existing = snap.data() || {};
    const raw = req.body && typeof req.body === 'object' ? req.body : {};
    const name = String(raw.name ?? existing.name ?? '').trim().slice(0, 120);
    if (!name) return res.status(400).json({ error: 'অ্যাপের নাম দিন।' });

    const dlCheck = validateSafeExternalUrl(raw.downloadUrl ?? existing.downloadUrl, false, { requireHttps: true });
    if (!dlCheck.valid) return res.status(400).json({ error: dlCheck.error || 'সঠিক https:// ডাউনলোড লিংক দিন।' });

    const iconCheck = validateSafeImageUrl(raw.iconUrl ?? existing.iconUrl, { allowEmpty: true, maxDataBytes: 95 * 1024 });
    if (!iconCheck.valid) return res.status(400).json({ error: `আইকন ছবি: ${iconCheck.error}` });

    const screenshotUrls = (Array.isArray(raw.screenshotUrls) ? raw.screenshotUrls : existing.screenshotUrls || [])
      .map((u: unknown) => validateSafeImageUrl(u, { allowEmpty: true, maxDataBytes: 220 * 1024 }))
      .filter((r: { valid: boolean; url: string }) => r.valid && r.url)
      .map((r: { valid: boolean; url: string }) => r.url)
      .slice(0, 6);

    const platform = VALID_APP_PLATFORMS.includes(raw.platform)
      ? raw.platform
      : VALID_APP_PLATFORMS.includes(existing.platform)
        ? existing.platform
        : 'android';

    const updated = {
      ...existing,
      id,
      name,
      developer: String(raw.developer ?? existing.developer ?? 'Verified Publisher').trim().slice(0, 100),
      platform,
      category: String(raw.category ?? existing.category ?? 'Tools').trim().slice(0, 60),
      version: String(raw.version ?? existing.version ?? '1.0').trim().slice(0, 40),
      fileSize: String(raw.fileSize ?? existing.fileSize ?? '').trim().slice(0, 40),
      shortDescription: String(raw.shortDescription ?? existing.shortDescription ?? '').trim().slice(0, 240),
      fullDescription: String(raw.fullDescription ?? existing.fullDescription ?? '').trim().slice(0, 4000),
      iconUrl: iconCheck.url,
      screenshotUrls,
      downloadUrl: dlCheck.url,
      linkSource: String(raw.linkSource ?? existing.linkSource ?? '').trim().slice(0, 60) || detectLinkSource(dlCheck.url),
      rating: Math.min(5, Math.max(1, Number(raw.rating ?? existing.rating) || 4.8)),
      isFeatured: typeof raw.isFeatured === 'boolean' ? raw.isFeatured : Boolean(existing.isFeatured),
      isPublished: typeof raw.isPublished === 'boolean' ? raw.isPublished : existing.isPublished !== false,
      updatedAt: Date.now(),
    };

    await ref.set(updated, { merge: true });
    invalidateStoreAppsSeoCache();
    return res.json({ app: updated, message: '✅ অ্যাপ আপডেট করা হয়েছে!' });
  } catch (err: any) {
    console.error('Admin PUT /apps/:id error:', err);
    return res.status(500).json({ error: err?.message || 'অ্যাপ আপডেট করতে সমস্যা হয়েছে।' });
  }
});

router.patch('/apps/:id/toggle', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id || id.includes('/')) return res.status(400).json({ error: 'অবৈধ অ্যাপ আইডি।' });
    const ref = col(COLLECTIONS.STORE_APPS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'অ্যাপটি পাওয়া যায়নি।' });

    const nextPublished = !Boolean(snap.data()?.isPublished);
    await ref.set({ isPublished: nextPublished, updatedAt: Date.now() }, { merge: true });
    invalidateStoreAppsSeoCache();
    return res.json({ ok: true, id, isPublished: nextPublished });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'স্ট্যাটাস পরিবর্তন করতে সমস্যা হয়েছে।' });
  }
});

router.delete('/apps/:id', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id || id.includes('/')) return res.status(400).json({ error: 'অবৈধ অ্যাপ আইডি।' });
    const ref = col(COLLECTIONS.STORE_APPS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'অ্যাপটি পাওয়া যায়নি।' });

    const appName = String(snap.data()?.name || id);
    await ref.delete();
    invalidateStoreAppsSeoCache();
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'DELETE_STORE_APP',
      targetEntity: 'StoreApp',
      targetId: id,
      targetName: appName,
      details: `অ্যাপ মুছে ফেলা হয়েছে: ${appName}`,
    }).catch(() => {});
    return res.json({ ok: true, id, message: '✅ অ্যাপটি মুছে ফেলা হয়েছে।' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'অ্যাপ মুছতে সমস্যা হয়েছে।' });
  }
});

/**
 * Super Admin News & Blog Management (ClipSave /news)
 * Publishes Prothom Alo–style news stories directly to https://clipsave.twinghisabi.site/news
 */
router.get('/news', requireSuperAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const [snap, dlSettings] = await Promise.all([
      col(COLLECTIONS.NEWS_POSTS).get(),
      getSystemConfig<any>('system_downloader_settings'),
    ]);
    const posts = snap.docs
      .map((d) => docToObject<any>(d))
      .filter((p): p is Record<string, any> => Boolean(p))
      .sort((a, b) => Number(b.publishedAt || b.createdAt || 0) - Number(a.publishedAt || a.createdAt || 0));

    const categories = sanitizeNewsCategories(dlSettings?.newsCategories);
    return res.json({ posts, categories });
  } catch (err: any) {
    console.error('Admin GET /news error:', err);
    return res.status(500).json({ error: err?.message || 'নিউজ তালিকা লোড করতে সমস্যা হয়েছে।' });
  }
});

router.put('/news/categories', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawList = req.body?.categories;
    if (!Array.isArray(rawList)) {
      return res.status(400).json({ error: 'ক্যাটাগরি তালিকা সঠিক নয়।' });
    }
    const cleaned = sanitizeNewsCategories(rawList);
    const existing = (await getSystemConfig<any>('system_downloader_settings')) || {};
    await setSystemConfig(
      'system_downloader_settings',
      { ...existing, newsCategories: cleaned, updatedAt: Date.now() },
      req.user?.email || 'super_admin'
    );
    return res.json({
      ok: true,
      categories: cleaned,
      message: `✅ নিউজ ক্যাটাগরি সংরক্ষণ করা হয়েছে (${cleaned.length}টি)!`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'ক্যাটাগরি সেভ করতে সমস্যা হয়েছে।' });
  }
});

// Super Admin AI Daily Viral News Autopilot config & manual instant trigger
router.get('/news/ai-config', requireSuperAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const config = await loadAiNewsConfig();
    return res.json({
      ok: true,
      config,
      freeModeReady: true,
      geminiKeyConfigured: isGeminiApiConfigured(),
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'AI নিউজ কনফিগ লোড করতে সমস্যা হয়েছে।' });
  }
});

router.put('/news/ai-config', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const prev = await loadAiNewsConfig();
    const config = await saveAiNewsConfig({
      ...(body.enabled !== undefined
        ? { enabled: Boolean(body.enabled), manuallyDisabled: !Boolean(body.enabled) }
        : {}),
      ...(body.autoPublish !== undefined ? { autoPublish: Boolean(body.autoPublish) } : {}),
      ...(body.generateImages !== undefined ? { generateImages: Boolean(body.generateImages) } : {}),
      ...(body.categoryQuotas && typeof body.categoryQuotas === 'object' ? { categoryQuotas: body.categoryQuotas } : {}),
      ...(body.scheduleMode === 'morning_batch' || body.scheduleMode === 'spread'
        ? { scheduleMode: body.scheduleMode }
        : {}),
    });
    const justEnabled = !prev.enabled && config.enabled;
    const triggeredNow = justEnabled && config.todayGeneratedCount < config.dailyCount;
    if (triggeredNow) {
      setImmediate(() => {
        generateAndPublishViralNews({
          count: 1,
          category: 'বাংলাদেশ',
          autoPublish: config.autoPublish,
          generateImages: config.generateImages,
          isScheduled: true,
        }).catch((e) => console.warn('⚠️ Immediate Free News run warning:', e?.message || e));
      });
    }
    return res.json({
      ok: true,
      config,
      freeModeReady: true,
      geminiKeyConfigured: isGeminiApiConfigured(),
      message: config.enabled
        ? triggeredNow
          ? `✅ ১০০% ফ্রি অটো-নিউজ চালু হয়েছে! প্রথম খবরটি এখনই ব্যাকগ্রাউন্ডে তৈরি হচ্ছে (১ মিনিটের মধ্যে দেখা যাবে)।`
          : `✅ ১০০% ফ্রি অটো-নিউজ চালু হয়েছে! প্রতিদিন মোট ${config.dailyCount}টি সংবাদ সব ক্যাটাগরিতে স্বয়ংক্রিয়ভাবে প্রকাশ হবে।`
        : '⏸️ অটো-নিউজ সাময়িকভাবে বন্ধ রাখা হয়েছে।',
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'AI সেটিংস সংরক্ষণ করতে সমস্যা হয়েছে।' });
  }
});

router.post('/news/ai-generate', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const count = Math.min(5, Math.max(1, Number(body.count) || 1));
    const result = await generateAndPublishViralNews({
      count,
      category: typeof body.category === 'string' ? body.category : undefined,
      topicHint: typeof body.topicHint === 'string' ? body.topicHint.slice(0, 160) : undefined,
      autoPublish: body.autoPublish !== undefined ? Boolean(body.autoPublish) : undefined,
      generateImages: body.generateImages !== undefined ? Boolean(body.generateImages) : undefined,
      isScheduled: false,
    });
    const config = await loadAiNewsConfig();
    if (!result.ok) {
      return res.status(result.status === 'missing_api_key' ? 400 : 502).json({
        ...result,
        config,
        geminiKeyConfigured: isGeminiApiConfigured(),
      });
    }
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'AI_GENERATE_NEWS',
      targetEntity: 'NewsPost',
      targetId: result.posts[0]?.id || 'batch',
      targetName: `${result.generatedCount} Viral News`,
      details: `AI দিয়ে ${result.generatedCount}টি সংবাদ তৈরি (${result.imagesCreated}টি ছবিসহ)`,
    }).catch(() => {});
    return res.json({
      ...result,
      config,
      geminiKeyConfigured: isGeminiApiConfigured(),
    });
  } catch (err: any) {
    console.error('Admin POST /news/ai-generate error:', err);
    return res.status(500).json({ error: err?.message || 'AI সংবাদ তৈরি করতে সমস্যা হয়েছে।' });
  }
});

router.post('/news', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const raw = req.body && typeof req.body === 'object' ? req.body : {};
    const title = String(raw.title || '').trim().slice(0, 220);
    if (!title) return res.status(400).json({ error: 'সংবাদের শিরোনাম দিন।' });

    const content = String(raw.content || '').trim().slice(0, 40000);
    if (!content) return res.status(400).json({ error: 'সংবাদের বিস্তারিত বিবরণ লিখুন।' });

    const imgCheck = validateNewsCoverImage(raw.coverImageUrl);
    if (!imgCheck.valid) return res.status(400).json({ error: `কভার ছবি: ${imgCheck.error}` });

    const now = Date.now();
    const id = `news_${now}_${Math.random().toString(36).slice(2, 7)}`;
    const slug = slugifyNewsTitle(raw.slug || title, id.slice(-6));
    const category = String(raw.category || DEFAULT_NEWS_CATEGORIES[0]).trim().slice(0, 40) || DEFAULT_NEWS_CATEGORIES[0];
    const excerpt =
      String(raw.excerpt || '').trim().slice(0, 400) ||
      content.replace(/\s+/g, ' ').trim().slice(0, 180);

    const docData = {
      id,
      slug,
      title,
      category,
      excerpt,
      content,
      coverImageUrl: imgCheck.url,
      imageCaption: String(raw.imageCaption || '').trim().slice(0, 200),
      author: String(raw.author || 'TwingHisabi ডেস্ক').trim().slice(0, 80) || 'TwingHisabi ডেস্ক',
      tags: sanitizeTags(raw.tags),
      isFeatured: Boolean(raw.isFeatured),
      isBreaking: Boolean(raw.isBreaking),
      isPublished: raw.isPublished !== false,
      viewsCount: 0,
      publishedAt: now,
      createdAt: now,
      updatedAt: now,
      createdBy: req.user?.email || 'super_admin',
    };

    await col(COLLECTIONS.NEWS_POSTS).doc(id).set(docData);
    invalidateNewsSeoCache();

    // Auto-notify search engines (IndexNow + Google WebSub RSS hub) without blocking response
    if (docData.isPublished) {
      notifySearchEnginesForNews(slug).catch(() => {});
    }

    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'CREATE_NEWS_POST',
      targetEntity: 'NewsPost',
      targetId: id,
      targetName: title,
      details: `নতুন সংবাদ প্রকাশ: ${title} (${category})`,
    }).catch(() => {});

    return res.status(201).json({
      ok: true,
      post: docData,
      shareUrl: `https://twinghisabi.site/news/${slug}`,
      autoSeoTriggered: docData.isPublished,
      message: docData.isPublished
        ? '✅ সংবাদটি প্রকাশ হয়েছে ও স্বয়ংক্রিয়ভাবে সার্চ ইঞ্জিনে (Sitemap/RSS/IndexNow) পাঠানো হয়েছে!'
        : '✅ খসড়া হিসেবে সংরক্ষণ হয়েছে!',
    });
  } catch (err: any) {
    console.error('Admin POST /news error:', err);
    return res.status(500).json({ error: err?.message || 'সংবাদ প্রকাশ করতে সমস্যা হয়েছে।' });
  }
});

router.put('/news/:id', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id || id.includes('/')) return res.status(400).json({ error: 'অবৈধ সংবাদ আইডি।' });

    const ref = col(COLLECTIONS.NEWS_POSTS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'সংবাদটি পাওয়া যায়নি।' });
    const prev = snap.data() || {};

    const raw = req.body && typeof req.body === 'object' ? req.body : {};
    const title = String(raw.title ?? prev.title ?? '').trim().slice(0, 220);
    if (!title) return res.status(400).json({ error: 'সংবাদের শিরোনাম দিন।' });

    const content = String(raw.content ?? prev.content ?? '').trim().slice(0, 40000);
    if (!content) return res.status(400).json({ error: 'সংবাদের বিস্তারিত বিবরণ লিখুন।' });

    const imgCheck = validateNewsCoverImage(raw.coverImageUrl !== undefined ? raw.coverImageUrl : prev.coverImageUrl);
    if (!imgCheck.valid) return res.status(400).json({ error: `কভার ছবি: ${imgCheck.error}` });

    const now = Date.now();
    const isPublished = raw.isPublished !== undefined ? Boolean(raw.isPublished) : Boolean(prev.isPublished);
    const publishedAt = isPublished && !prev.publishedAt ? now : Number(prev.publishedAt || prev.createdAt || now);

    const updated = {
      ...prev,
      id,
      slug: prev.slug || slugifyNewsTitle(title, id.slice(-6)),
      title,
      category: String(raw.category ?? prev.category ?? DEFAULT_NEWS_CATEGORIES[0]).trim().slice(0, 40),
      excerpt:
        String(raw.excerpt ?? prev.excerpt ?? '').trim().slice(0, 400) ||
        content.replace(/\s+/g, ' ').trim().slice(0, 180),
      content,
      coverImageUrl: imgCheck.url,
      imageCaption: String(raw.imageCaption ?? prev.imageCaption ?? '').trim().slice(0, 200),
      author: String(raw.author ?? prev.author ?? 'TwingHisabi ডেস্ক').trim().slice(0, 80),
      tags: raw.tags !== undefined ? sanitizeTags(raw.tags) : sanitizeTags(prev.tags),
      isFeatured: raw.isFeatured !== undefined ? Boolean(raw.isFeatured) : Boolean(prev.isFeatured),
      isBreaking: raw.isBreaking !== undefined ? Boolean(raw.isBreaking) : Boolean(prev.isBreaking),
      isPublished,
      publishedAt,
      updatedAt: now,
    };

    await ref.set(updated, { merge: true });
    invalidateNewsSeoCache();
    if (updated.isPublished) {
      notifySearchEnginesForNews(updated.slug).catch(() => {});
    }

    return res.json({
      ok: true,
      post: updated,
      shareUrl: `https://twinghisabi.site/news/${updated.slug}`,
      autoSeoTriggered: updated.isPublished,
      message: updated.isPublished
        ? '✅ সংবাদটি আপডেট হয়েছে ও স্বয়ংক্রিয়ভাবে সার্চ ইঞ্জিন আপডেট করা হয়েছে!'
        : '✅ সংবাদটি সফলভাবে আপডেট হয়েছে!',
    });
  } catch (err: any) {
    console.error('Admin PUT /news/:id error:', err);
    return res.status(500).json({ error: err?.message || 'সংবাদ আপডেট করতে সমস্যা হয়েছে।' });
  }
});

router.patch('/news/:id/toggle', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    const field = String(req.body?.field || 'isPublished');
    if (!id || id.includes('/')) return res.status(400).json({ error: 'অবৈধ সংবাদ আইডি।' });
    if (!['isPublished', 'isFeatured', 'isBreaking'].includes(field)) {
      return res.status(400).json({ error: 'অবৈধ ফিল্ড।' });
    }
    const ref = col(COLLECTIONS.NEWS_POSTS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'সংবাদটি পাওয়া যায়নি।' });

    const prev = snap.data() || {};
    const nextVal = !Boolean(prev[field]);
    const patch: Record<string, any> = { [field]: nextVal, updatedAt: Date.now() };
    if (field === 'isPublished' && nextVal && !prev.publishedAt) {
      patch.publishedAt = Date.now();
    }
    await ref.set(patch, { merge: true });
    invalidateNewsSeoCache();
    if (field === 'isPublished' && nextVal && prev.slug) {
      notifySearchEnginesForNews(String(prev.slug)).catch(() => {});
    }
    return res.json({ ok: true, id, field, value: nextVal });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'স্ট্যাটাস পরিবর্তন করতে সমস্যা হয়েছে।' });
  }
});

router.delete('/news/:id', requireSuperAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id || id.includes('/')) return res.status(400).json({ error: 'অবৈধ সংবাদ আইডি।' });
    const ref = col(COLLECTIONS.NEWS_POSTS).doc(id);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'সংবাদটি পাওয়া যায়নি।' });

    const snapData = snap.data() || {};
    const title = String(snapData.title || id);
    const coverMediaId = String(snapData.coverMediaId || '').trim();
    await ref.delete();
    if (coverMediaId) {
      col(COLLECTIONS.MEDIA_STORAGE).doc(coverMediaId).delete().catch(() => {});
    }
    invalidateNewsSeoCache();
    await recordAdminAuditLog({
      adminEmail: req.user?.email || 'super_admin',
      action: 'DELETE_NEWS_POST',
      targetEntity: 'NewsPost',
      targetId: id,
      targetName: title,
      details: `সংবাদ মুছে ফেলা হয়েছে: ${title}`,
    }).catch(() => {});
    return res.json({ ok: true, id, message: '✅ সংবাদটি মুছে ফেলা হয়েছে।' });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'সংবাদ মুছতে সমস্যা হয়েছে।' });
  }
});

export default router;
