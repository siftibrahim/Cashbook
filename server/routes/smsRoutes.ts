import { Router, Response } from 'express';
import {
  COLLECTIONS,
  col,
  docToObject,
  firestore,
  getSystemConfig,
  setSystemConfig,
  ensureUserDoc,
} from '../db';
import {
  AuthenticatedRequest,
  authenticateUser,
  optionalAuth,
  isUserSuperAdmin,
  getEffectiveTenantUserId,
  isFieldOfficer,
} from '../authMiddleware';
import { sendSmsNotification, normalizePhone } from '../services/smsService';
import { PaymentlyService } from '../services/paymentlyService';

const router = Router();

// Default SMS Packages available for purchase
export const DEFAULT_SMS_PACKAGES = [
  {
    id: 'pack_100',
    name: '১০০ এসএমএস স্টার্টার প্যাক',
    smsCount: 100,
    price: 50,
    badge: 'স্টার্টার',
    ratePerSms: '৳০.৫০/এসএমএস',
    description: 'ছোট দোকানের জন্য সেরা বাকি তাগাদা প্যাক। মেয়াদ আজীবন।',
    isPopular: false,
    isEnabled: true,
    features: ['১০০টি সরাসরি গেটওয়ে এসএমএস', 'আজীবন মেয়াদ', 'ইনস্ট্যান্ট ডেলিভারি রিপোর্ট'],
  },
  {
    id: 'pack_300',
    name: '৩০০ এসএমএস রেগুলার প্যাক',
    smsCount: 300,
    price: 135,
    badge: 'জনপ্রিয় অফার',
    isPopular: true,
    isEnabled: true,
    ratePerSms: '৳০.৪৫/এসএমএস',
    description: 'মাঝারি দোকানের নিয়মিত বকেয়া আদায়ের জন্য সবচেয়ে জনপ্রিয়।',
    features: ['৩০০টি সরাসরি গেটওয়ে এসএমএস', '১০% অতিরিক্ত সাশ্রয়ী', 'আজীবন মেয়াদ', 'ইনস্ট্যান্ট ডেলিভারি রিপোর্ট'],
  },
  {
    id: 'pack_500',
    name: '৫০০ এসএমএস বিজনেস প্যাক',
    smsCount: 500,
    price: 200,
    badge: 'সেরা ভ্যালু',
    ratePerSms: '৳০.৪০/এসএমএস',
    description: 'দ্রুত বাকি আদায়ের জন্য সেরা ভ্যালু বিজনেস প্যাকেজ।',
    isPopular: false,
    isEnabled: true,
    features: ['৫০০টি সরাসরি গেটওয়ে এসএমএস', '২০% বেশি সাশ্রয়', 'আজীবন মেয়াদ', 'ইনস্ট্যান্ট ডেলিভারি রিপোর্ট'],
  },
  {
    id: 'pack_1000',
    name: '১০০০ এসএমএস সুপার সেভার প্যাক',
    smsCount: 1000,
    price: 350,
    badge: 'সুপার সেভার',
    ratePerSms: '৳০.৩৫/এসএমএস',
    description: 'বড় পাইকারি ও খুচরা দোকানের জন্য সবচেয়ে লাভজনক সুপার সেভার প্যাক।',
    isPopular: false,
    isEnabled: true,
    features: ['১০০০টি সরাসরি গেটওয়ে এসএমএস', '৩০% সর্বোচ্চ সাশ্রয়', 'আজীবন মেয়াদ', 'ভিআইপি ডেলিভারি চ্যানেল'],
  },
];

export const DEFAULT_TAGADA_TEMPLATES = [
  {
    id: 'tpl_polite',
    title: 'বকেয়া তাগাদা (বিনম্র ও সাধারণ)',
    message: 'আসসালামু আলাইকুম {customer} ভাই, {store}-এ আপনার বর্তমান বকেয়া বাকি {currency} {amount}। সুবিধাজনক সময়ে পরিশোধ করার জন্য অনুরোধ রইল। ধন্যবাদ, {store}। যোগাযোগ: {phone}',
    isDefault: true,
    isActive: true,
    category: 'regular',
  },
  {
    id: 'tpl_urgent',
    title: 'জরুরি বকেয়া তাগাদা',
    message: 'শ্রদ্ধেয় {customer}, {store}-এ আপনার বকেয়া হিসাব বাকি রয়েছে {currency} {amount} টাকা। অনুগ্রহ করে অতি দ্রুত বকেয়া পরিশোধ করে সহযোগিতা করুন। যোগাযোগ: {phone}',
    isDefault: false,
    isActive: true,
    category: 'urgent',
  },
  {
    id: 'tpl_short',
    title: 'সংক্ষিপ্ত তাগাদা',
    message: 'প্রিয় {customer}, আপনার অবগতির জন্য জানানো যাচ্ছে যে, {store}-এ আপনার বর্তমান জের {currency} {amount} টাকা। ধন্যবাদ, {store}',
    isDefault: false,
    isActive: true,
    category: 'short',
  },
  {
    id: 'tpl_reminder',
    title: 'হিসাব পরিশোধ রিমাইন্ডার',
    message: 'আসসালামু আলাইকুম {customer}, {store} থেকে আপনার বাকি বিল {currency} {amount} টাকা পরিশোধের অনুরোধ করা হচ্ছে। শুভেচ্ছান্তে: {store} ({phone})',
    isDefault: false,
    isActive: true,
    category: 'reminder',
  },
];

export async function getDynamicTagadaTemplates(_unused?: any): Promise<any[]> {
  try {
    const tpls = await getSystemConfig<any[]>('system_tagada_templates');
    if (Array.isArray(tpls) && tpls.length > 0) return tpls;
  } catch (e) {
    console.warn('Error reading dynamic Tagada templates:', e);
  }
  return DEFAULT_TAGADA_TEMPLATES;
}

export const SMS_PACKAGES = DEFAULT_SMS_PACKAGES;

/**
 * Fetch dynamic SMS packages configured by Super Admin
 */
export async function getDynamicSmsPackages(_unused?: any): Promise<any[]> {
  try {
    const pkgs = await getSystemConfig<any[]>('system_sms_packages');
    if (Array.isArray(pkgs) && pkgs.length > 0) return pkgs;
  } catch (e) {
    console.warn('Error reading dynamic SMS packages:', e);
  }
  return DEFAULT_SMS_PACKAGES;
}

/**
 * Public routes: GET /api/sms/packages & GET /api/sms/tagada-templates
 */
router.get('/packages', async (_req, res) => {
  try {
    const pkgs = await getDynamicSmsPackages();
    return res.json({ packages: pkgs });
  } catch {
    return res.json({ packages: DEFAULT_SMS_PACKAGES });
  }
});

router.get('/tagada-templates', async (_req, res) => {
  try {
    const templates = await getDynamicTagadaTemplates();
    return res.json({ templates });
  } catch {
    return res.json({ templates: DEFAULT_TAGADA_TEMPLATES });
  }
});

// All following routes require user authentication
router.use(authenticateUser);

/**
 * GET /api/sms/balance
 * Returns current user's SMS balance, total sent count, pending purchase, and latest confirmed purchase
 */
router.get('/balance', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const [userSnap, logsSnap, purchasesSnap] = await Promise.all([
      col(COLLECTIONS.USERS).doc(userId).get(),
      col(COLLECTIONS.SMS_LOGS).where('userId', '==', userId).get(),
      col(COLLECTIONS.SMS_PURCHASES).where('userId', '==', userId).get(),
    ]);

    const userData = userSnap.exists ? userSnap.data() || {} : {};
    const balance = Number(userData.smsBalance ?? userData.sms_balance ?? 0);
    const totalSent = logsSnap.size;

    const userPurchases = purchasesSnap.docs.map((d) => docToObject(d)!);
    const pendingList = userPurchases
      .filter((p) => p.status === 'pending')
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    const confirmedList = userPurchases
      .filter((p) => p.status === 'confirmed' || p.status === 'approved')
      .sort((a, b) => Number(b.approvedAt || 0) - Number(a.approvedAt || 0));

    const pendingRow = pendingList[0];
    const pendingPurchase = pendingRow
      ? {
          id: pendingRow.id,
          smsCount: Number(pendingRow.smsCount || 0),
          amount: Number(pendingRow.amount || 0),
          paymentMethod: pendingRow.paymentMethod,
          trxId: pendingRow.trxId,
          createdAt: Number(pendingRow.createdAt || 0),
          status: pendingRow.status,
        }
      : null;

    const confRow = confirmedList[0];
    const latestConfirmed = confRow
      ? {
          id: confRow.id,
          smsCount: Number(confRow.smsCount || 0),
          amount: Number(confRow.amount || 0),
          paymentMethod: confRow.paymentMethod,
          trxId: confRow.trxId,
          approvedAt: confRow.approvedAt ? Number(confRow.approvedAt) : null,
          status: confRow.status,
        }
      : null;

    return res.json({
      balance,
      totalSent,
      hasPendingPurchase: Boolean(pendingPurchase),
      pendingCount: pendingList.length,
      pendingPurchase,
      latestConfirmed,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/sms/logs
 * Returns user's SMS history
 */
router.get('/logs', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.SMS_LOGS).where('userId', '==', userId).get();
    const logs = snap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 50)
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        message: row.message,
        smsType: row.smsType,
        status: row.status,
        costSms: Number(row.costSms ?? 1),
        createdAt: Number(row.createdAt || 0),
      }));

    return res.json({ logs });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/sms/send
 * Sends Tagada or payment confirmation SMS to customer
 */
router.post('/send', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { customerName, customerPhone, message, smsType } = req.body;
    if (!customerPhone || !message) {
      return res.status(400).json({ error: 'মোবাইল নম্বর ও মেসেজ আবশ্যক' });
    }

    const userSnap = await col(COLLECTIONS.USERS).doc(userId).get();
    if (!userSnap.exists) {
      return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });
    }
    const userData = userSnap.data() || {};
    const currentBalance = Number(userData.smsBalance ?? userData.sms_balance ?? 20);
    const isSuper = isUserSuperAdmin(req.user);

    if (!isSuper && currentBalance < 1) {
      return res.status(400).json({
        error: 'আপনার এসএমএস ব্যালেন্স শেষ হয়ে গেছে। অনুগ্রহ করে নতুন এসএমএস প্যাকেজ কিনুন।',
        balance: currentBalance,
      });
    }

    const smsResult = await sendSmsNotification(customerPhone, message);
    const logId = 'sms_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const now = Date.now();

    if (!smsResult.success) {
      await col(COLLECTIONS.SMS_LOGS)
        .doc(logId)
        .set({
          id: logId,
          userId,
          customerName: customerName || 'গ্রাহক',
          customerPhone,
          message,
          smsType: smsType || 'tagada',
          status: 'failed',
          costSms: 0,
          createdAt: now,
        })
        .catch(() => {});

      return res.status(200).json({
        success: false,
        message: smsResult.message || 'এসএমএস পাঠাতে ব্যর্থ হয়েছে। অনুগ্রহ করে গেটওয়ে সেটিংস বা ব্যালেন্স চেক করুন।',
        newBalance: currentBalance,
        smsResult,
      });
    }

    const newBalance = await firestore.runTransaction(async (tx) => {
      const uRef = col(COLLECTIONS.USERS).doc(userId);
      const latestSnap = await tx.get(uRef);
      const latestData = latestSnap.exists ? latestSnap.data() || {} : {};
      const latestBal = Number(latestData.smsBalance ?? latestData.sms_balance ?? currentBalance);
      const updatedBal = isSuper ? Math.max(latestBal, 9999) : Math.max(0, latestBal - 1);

      tx.set(uRef, { smsBalance: updatedBal }, { merge: true });
      tx.set(col(COLLECTIONS.SMS_LOGS).doc(logId), {
        id: logId,
        userId,
        customerName: customerName || 'গ্রাহক',
        customerPhone,
        message,
        smsType: smsType || 'tagada',
        status: 'sent',
        costSms: 1,
        createdAt: now,
      });
      return updatedBal;
    });

    return res.json({
      success: true,
      message: smsResult.message || '✅ গ্রাহকের মোবাইলে সফলভাবে এসএমএস পাঠানো হয়েছে!',
      newBalance,
      smsResult,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/sms/test - Send live test SMS to any mobile number (Admin / Staff only)
 */
router.post('/test', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user?.role;
    const isAdmin = isUserSuperAdmin(req.user) || userRole === 'super_admin' || userRole === 'admin' || userRole === 'staff' || userRole === 'manager';
    if (!isAdmin) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন বা অনুমোদিত স্টাফদের জন্য প্রযোজ্য' });
    }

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

/**
 * POST /api/sms/tagada-templates
 * Super Admin updates or creates message templates
 */
router.post('/tagada-templates', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user?.role;
    const isAdmin = isUserSuperAdmin(req.user) || userRole === 'super_admin' || userRole === 'staff' || userRole === 'manager';
    if (!isAdmin) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন বা অনুমোদিত স্টাফদের জন্য প্রযোজ্য' });
    }

    const { templates } = req.body;
    if (!Array.isArray(templates)) {
      return res.status(400).json({ error: 'টেমপ্লেট তালিকা সঠিকভাবে প্রদান করুন' });
    }

    const updatedBy = req.user?.email || 'super_admin';
    await setSystemConfig('system_tagada_templates', templates, updatedBy);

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
 * POST /api/sms/checkout
 * Initiates automated payment gateway checkout (Paymently / Live Gateway) for chosen SMS package
 */
router.post('/checkout', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'এসএমএস প্যাকেজ শুধুমাত্র মূল প্রতিষ্ঠান মালিক ক্রয় করতে পারবেন' });
    }
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { packageId, gatewayId } = req.body;
    if (!packageId) return res.status(400).json({ error: 'এসএমএস প্যাকেজ আইডি আবশ্যক' });

    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
    const appBaseUrl = `${protocol}://${host}`;

    const checkout = await PaymentlyService.createCheckout({
      type: 'sms',
      packageId,
      userId,
      userEmail: req.user?.email,
      userName: req.user?.name,
      userPhone: req.user?.phone,
      shopName: req.user?.shopName,
      appBaseUrl,
      gatewayId,
    });

    return res.json(checkout);
  } catch (err: any) {
    console.error('SMS Gateway Checkout Error:', err);
    return res.status(400).json({ error: err.message || 'এসএমএস পেমেন্ট গেটওয়ে সেশন তৈরিতে ত্রুটি হয়েছে' });
  }
});

/**
 * POST /api/sms/purchase
 * User submits an SMS pack order with payment details
 */
router.post('/purchase', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'এসএমএস প্যাকেজ শুধুমাত্র মূল প্রতিষ্ঠান মালিক ক্রয় করতে পারবেন' });
    }
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { packageId, paymentMethod, trxId, senderNumber } = req.body;
    const dynamicPackages = await getDynamicSmsPackages();
    const pack = dynamicPackages.find((p: any) => p.id === packageId);
    if (!pack) {
      return res.status(400).json({ error: 'অবৈধ এসএমএস প্যাকেজ' });
    }
    if (!trxId || !paymentMethod) {
      return res.status(400).json({ error: 'পেমেন্ট মাধ্যম এবং TrxID প্রদান করুন' });
    }

    const normalizedTrx = String(trxId).trim().toLowerCase();
    const purchasesSnap = await col(COLLECTIONS.SMS_PURCHASES).where('userId', '==', userId).get();
    const duplicateTrx = purchasesSnap.docs.find((d) => {
      const data = d.data() || {};
      return String(data.trxId || '').trim().toLowerCase() === normalizedTrx && data.status !== 'rejected' && data.status !== 'cancelled';
    });
    if (duplicateTrx) {
      return res.status(400).json({
        error: `এই TrxID (${String(trxId).trim()}) দিয়ে ইতিমধ্যে একটি অনুরোধ জমা দেওয়া হয়েছে!`,
      });
    }

    const userDoc = await ensureUserDoc(userId, {
      name: req.user?.name,
      phone: req.user?.phone,
      email: req.user?.email,
      shopName: req.user?.shopName,
    });

    const purchaseId = 'smspay_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const now = Date.now();

    await col(COLLECTIONS.SMS_PURCHASES).doc(purchaseId).set({
      id: purchaseId,
      userId,
      userName: userDoc.name || req.user?.name || 'User',
      userPhone: senderNumber || userDoc.phone || req.user?.phone || '',
      shopName: userDoc.shopName || req.user?.shopName || 'Shop',
      smsCount: Number(pack.smsCount),
      amount: Number(pack.price),
      paymentMethod,
      trxId: String(trxId).trim(),
      status: 'pending',
      createdAt: now,
    });

    return res.json({
      message: '✅ আপনার এসএমএস প্যাকেজ ক্রয়ের অনুরোধ গ্রহণ করা হয়েছে! অ্যাডমিন দ্রুত যাচাই করে ব্যালেন্স যুক্ত করবেন।',
      purchaseId,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/sms/my-purchases
 * Returns user's SMS purchase orders with real-time status (pending, confirmed, rejected)
 */
router.get('/my-purchases', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.SMS_PURCHASES).where('userId', '==', userId).get();
    const purchases = snap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .slice(0, 50)
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: row.userName,
        userPhone: row.userPhone,
        shopName: row.shopName,
        smsCount: Number(row.smsCount || 0),
        amount: Number(row.amount || 0),
        paymentMethod: row.paymentMethod,
        trxId: row.trxId,
        status: row.status,
        createdAt: Number(row.createdAt || 0),
        approvedAt: row.approvedAt ? Number(row.approvedAt) : null,
      }));

    return res.json({ purchases });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
