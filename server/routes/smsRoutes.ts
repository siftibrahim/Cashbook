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
import { sendSmsNotification, normalizePhone, getSuperAdminNotificationPhone } from '../services/smsService';
import { realtimeEvents } from '../services/realtimeEvents';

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
  {
    id: 'tpl_deposit',
    title: 'জমা ও বিল পরিশোধের রশিদ',
    message: 'আসসালামু আলাইকুম {customer}, {store}-এ আপনার {currency} {amount} টাকা জমা গ্রহণ করা হয়েছে। ধন্যবাদ, {store}। যোগাযোগ: {phone}',
    isDefault: false,
    isActive: true,
    category: 'reminder',
  },
  {
    id: 'tpl_ngo_polite',
    title: 'সমিতি কিস্তি রিমাইন্ডার (সাধারণ)',
    message: 'আসসালামু আলাইকুম {customer}, {store}-এ আপনার চলমান ঋণ স্থিতি {currency} {amount} টাকা। নির্ধারিত সময়ে কিস্তি জমা দেওয়ার জন্য অনুরোধ রইল। ধন্যবাদ, {store}। যোগাযোগ: {phone}',
    isDefault: false,
    isActive: true,
    category: 'regular',
  },
  {
    id: 'tpl_ngo_urgent',
    title: 'জরুরি কিস্তি পরিশোধের অনুরোধ',
    message: 'শ্রদ্ধেয় {customer}, {store}-এ আপনার বকেয়া ঋণ/কিস্তি {currency} {amount} টাকা। অনুগ্রহ করে দ্রুত অফিস বা মাঠকর্মীর নিকট কিস্তি পরিশোধ করে সহযোগিতা করুন। যোগাযোগ: {phone}',
    isDefault: false,
    isActive: true,
    category: 'urgent',
  },
  {
    id: 'tpl_ngo_deposit',
    title: 'সমিতি কিস্তি ও সঞ্চয় জমা রশিদ',
    message: 'আসসালামু আলাইকুম {customer}, {store}-এ আপনার কিস্তি/সঞ্চয় বাবদ {currency} {amount} টাকা সফলভাবে জমা হয়েছে। ধন্যবাদ, {store} ({phone})',
    isDefault: false,
    isActive: true,
    category: 'reminder',
  },
];

export function sanitizeSmsPlaceholder(val: unknown, maxLen = 60): string {
  return String(val ?? '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/www\.\S+/gi, '')
    .replace(/[{}]/g, '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeAmountPlaceholder(val: unknown): string {
  const cleaned = String(val ?? '0')
    .replace(/[^\d\u09E6-\u09EF.,-]/g, '')
    .trim()
    .slice(0, 24);
  if (!cleaned) return '0';
  const num = Number(cleaned.replace(/,/g, ''));
  if (Number.isFinite(num)) {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(num);
  }
  return cleaned;
}

export function renderTagadaTemplateMessage(
  rawTemplate: string,
  vars: {
    customer: string;
    amount: string;
    currency: string;
    store: string;
    phone: string;
  }
): string {
  return String(rawTemplate || '')
    .replace(/{customer}/gi, vars.customer)
    .replace(/{amount}/gi, vars.amount)
    .replace(/{currency}/gi, vars.currency)
    .replace(/{store}/gi, vars.store)
    .replace(/{phone}/gi, vars.phone)
    .trim();
}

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
    const active = Array.isArray(templates)
      ? templates.filter((t: any) => t && t.isActive !== false && t.message)
      : [];
    return res.json({ templates: active.length > 0 ? active : DEFAULT_TAGADA_TEMPLATES });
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
      .slice(0, 500)
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: row.userName || '',
        shopName: row.shopName || '',
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        message: row.message,
        templateId: row.templateId || null,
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
 * Sends Super-Admin-approved Tagada / reminder SMS to customer.
 * Regular users across all categories CANNOT send arbitrary custom text;
 * message text is strictly rendered server-side from an active Super Admin template.
 */
router.post('/send', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const {
      customerName,
      customerPhone,
      message,
      smsType,
      templateId,
      dueAmount,
      storeName,
      storePhone,
      currencySymbol,
    } = req.body || {};

    if (!customerPhone || !String(customerPhone).trim()) {
      return res.status(400).json({ error: 'প্রাপকের মোবাইল নম্বর আবশ্যক' });
    }

    const cleanRecipientPhone = normalizePhone(String(customerPhone));
    if (!cleanRecipientPhone || cleanRecipientPhone.length < 11) {
      return res.status(400).json({ error: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর প্রদান করুন' });
    }

    const [userSnap, storeSnap, dynamicTemplates] = await Promise.all([
      col(COLLECTIONS.USERS).doc(userId).get(),
      col(COLLECTIONS.STORE_PROFILES).doc(userId).get(),
      getDynamicTagadaTemplates(),
    ]);

    if (!userSnap.exists) {
      return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি' });
    }

    const userData = userSnap.data() || {};
    const storeData = storeSnap.exists ? storeSnap.data() || {} : {};
    const currentBalance = Number(userData.smsBalance ?? userData.sms_balance ?? 0);
    const isSuper = isUserSuperAdmin(req.user);

    const activeTemplates = (Array.isArray(dynamicTemplates) ? dynamicTemplates : DEFAULT_TAGADA_TEMPLATES).filter(
      (t: any) => t && t.isActive !== false && t.message
    );

    let matchedTpl = templateId
      ? activeTemplates.find((t: any) => String(t.id) === String(templateId).trim())
      : undefined;

    if (!isSuper) {
      if (!templateId || !String(templateId).trim()) {
        return res.status(403).json({
          error: 'কাস্টম মেসেজ পাঠানো অনুমোদিত নয়। শুধুমাত্র সুপার অ্যাডমিন নির্ধারিত তাগাদা টেমপ্লেট পাঠানো যাবে।',
        });
      }
      if (!matchedTpl) {
        return res.status(403).json({
          error: 'নির্বাচিত তাগাদা মেসেজ টেমপ্লেটটি বৈধ বা সক্রিয় নয়। অনুগ্রহ করে সুপার অ্যাডমিনের দেওয়া অপশন বাছাই করুন।',
        });
      }
    }

    const resolvedCustomer = sanitizeSmsPlaceholder(customerName || 'সম্মানিত গ্রাহক', 50) || 'সম্মানিত গ্রাহক';
    const resolvedAmount = sanitizeAmountPlaceholder(dueAmount ?? 0);
    const resolvedStore =
      sanitizeSmsPlaceholder(storeData.name || userData.shopName || storeName || 'আমাদের প্রতিষ্ঠান', 60) ||
      'আমাদের প্রতিষ্ঠান';
    const resolvedPhone = sanitizeSmsPlaceholder(storeData.phone || userData.phone || storePhone || '', 20);
    const resolvedCurrency = sanitizeSmsPlaceholder(storeData.currencySymbol || currencySymbol || '৳', 6) || '৳';

    let finalMessage = '';
    if (matchedTpl) {
      finalMessage = renderTagadaTemplateMessage(matchedTpl.message, {
        customer: resolvedCustomer,
        amount: resolvedAmount,
        currency: resolvedCurrency,
        store: resolvedStore,
        phone: resolvedPhone,
      });
    } else if (isSuper && message && String(message).trim()) {
      finalMessage = String(message).trim();
    } else {
      return res.status(400).json({ error: 'মেসেজ বা টেমপ্লেট নির্বাচন আবশ্যক' });
    }

    if (!finalMessage) {
      return res.status(400).json({ error: 'মেসেজ তৈরি করা যায়নি' });
    }

    if (!isSuper && currentBalance < 1) {
      return res.status(400).json({
        error: 'আপনার এসএমএস ব্যালেন্স শেষ হয়ে গেছে। অনুগ্রহ করে নতুন এসএমএস প্যাকেজ কিনুন।',
        balance: currentBalance,
      });
    }

    const safeSmsType = smsType === 'deposit' ? 'deposit' : smsType === 'reminder' ? 'reminder' : 'tagada';
    const smsResult = await sendSmsNotification(cleanRecipientPhone, finalMessage);
    const logId = 'sms_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const now = Date.now();

    if (!smsResult.success) {
      await col(COLLECTIONS.SMS_LOGS)
        .doc(logId)
        .set({
          id: logId,
          userId,
          userName: userData.name || req.user?.name || 'ইউজার',
          userPhone: userData.phone || req.user?.phone || '',
          shopName: resolvedStore,
          customerName: resolvedCustomer,
          customerPhone: cleanRecipientPhone,
          message: finalMessage,
          templateId: matchedTpl?.id || null,
          smsType: safeSmsType,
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
        userName: userData.name || req.user?.name || 'ইউজার',
        userPhone: userData.phone || req.user?.phone || '',
        shopName: resolvedStore,
        customerName: resolvedCustomer,
        customerPhone: cleanRecipientPhone,
        message: finalMessage,
        templateId: matchedTpl?.id || null,
        smsType: safeSmsType,
        status: 'sent',
        costSms: 1,
        createdAt: now,
      });
      return updatedBal;
    });

    return res.json({
      success: true,
      message: smsResult.message || '✅ গ্রাহকের মোবাইলে সফলভাবে এসএমএস পাঠানো হয়েছে!',
      sentMessage: finalMessage,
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
 * Automated live/sandbox checkout is permanently disabled. Manual payment + Super Admin verification is required.
 */
router.post('/checkout', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({
    error:
      'লাইভ পেমেন্ট গেটওয়ে বন্ধ রয়েছে। শুধুমাত্র বিকাশ, নগদ, রকেট, উপায় বা ব্যাংকিংয়ের মাধ্যমে ম্যানুয়াল পেমেন্ট রিকোয়েস্ট পাঠান — সুপার অ্যাডমিন যাচাই করে অনুমোদন দিলে ব্যালেন্স যোগ হবে।',
  });
});

const ALLOWED_MANUAL_SMS_METHODS = new Set([
  'bkash',
  'nagad',
  'rocket',
  'upay',
  'bank',
  'other_banking',
  'bangla_qr',
]);

/**
 * POST /api/sms/purchase
 * User submits a manual SMS pack order (bKash, Nagad, Rocket, Upay, Bank / Other Banking).
 * SMS balance is NEVER added here — only after Super Admin manually verifies receipt of payment.
 */
router.post('/purchase', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'এসএমএস প্যাকেজ শুধুমাত্র মূল প্রতিষ্ঠান মালিক ক্রয় করতে পারবেন' });
    }
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { packageId, paymentMethod, trxId, senderNumber, bankDetails, bankingChannel } = req.body || {};
    const dynamicPackages = await getDynamicSmsPackages();
    const pack = dynamicPackages.find((p: any) => p.id === packageId);
    if (!pack) {
      return res.status(400).json({ error: 'অবৈধ এসএমএস প্যাকেজ' });
    }

    const normalizedMethod = String(paymentMethod || '').trim().toLowerCase();
    if (!ALLOWED_MANUAL_SMS_METHODS.has(normalizedMethod)) {
      return res.status(400).json({
        error: 'সঠিক পেমেন্ট মাধ্যম (বিকাশ, নগদ, রকেট, উপায় বা ব্যাংকিং) নির্বাচন করুন',
      });
    }

    const cleanTrx = String(trxId || '').trim();
    const cleanSender = String(senderNumber || '').trim();
    if (!cleanTrx || !cleanSender) {
      return res.status(400).json({ error: 'প্রেরক নম্বর/অ্যাকাউন্ট নম্বর এবং ট্রানজেকশন আইডি (TrxID) প্রদান করুন' });
    }

    const normalizedTrx = cleanTrx.toLowerCase();
    const purchasesSnap = await col(COLLECTIONS.SMS_PURCHASES).where('userId', '==', userId).get();
    const duplicateTrx = purchasesSnap.docs.find((d) => {
      const data = d.data() || {};
      return (
        String(data.trxId || '').trim().toLowerCase() === normalizedTrx &&
        data.status !== 'rejected' &&
        data.status !== 'cancelled'
      );
    });
    if (duplicateTrx) {
      return res.status(400).json({
        error: `এই TrxID (${cleanTrx}) দিয়ে ইতিমধ্যে একটি অনুরোধ জমা দেওয়া হয়েছে!`,
      });
    }

    const [userDoc, storeSnap] = await Promise.all([
      ensureUserDoc(userId, {
        name: req.user?.name,
        phone: req.user?.phone,
        email: req.user?.email,
        shopName: req.user?.shopName,
        smsBalance: 0,
      }),
      col(COLLECTIONS.STORE_PROFILES).doc(userId).get(),
    ]);
    const storeData = storeSnap.exists ? storeSnap.data() || {} : {};

    const sanitizedBankDetails =
      bankDetails && typeof bankDetails === 'object'
        ? {
            bankName: String(bankDetails.bankName || bankingChannel || '').trim().slice(0, 120),
            accountName: String(bankDetails.accountName || '').trim().slice(0, 120),
            accountNumber: String(bankDetails.accountNumber || '').trim().slice(0, 60),
            branchName: String(bankDetails.branchName || '').trim().slice(0, 100),
            note: String(bankDetails.note || '').trim().slice(0, 240),
          }
        : bankingChannel
        ? { bankName: String(bankingChannel).trim().slice(0, 120) }
        : undefined;

    const purchaseId = 'smspay_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const now = Date.now();
    const documentNo = `SMS-${now.toString().slice(-8)}`;
    const isBankLike = normalizedMethod === 'bank' || normalizedMethod === 'other_banking';

    const purchaseRecord = {
      id: purchaseId,
      documentNo,
      userId,
      userName: storeData.owner || userDoc.name || req.user?.name || 'User',
      userPhone: cleanSender || userDoc.phone || req.user?.phone || '',
      senderNumber: cleanSender,
      accountPhone: userDoc.phone || storeData.phone || req.user?.phone || '',
      accountEmail: userDoc.email || req.user?.email || '',
      shopName: storeData.name || userDoc.shopName || req.user?.shopName || 'Shop',
      shopAddress: storeData.address || userDoc.address || '',
      packageId: pack.id,
      packageName: pack.name,
      smsCount: Number(pack.smsCount),
      amount: Number(pack.price),
      paymentMethod: normalizedMethod,
      paymentMode: isBankLike ? 'bank_transfer' : 'manual_mfs',
      ...(sanitizedBankDetails ? { bankDetails: sanitizedBankDetails } : {}),
      trxId: cleanTrx,
      status: 'pending',
      isCredited: false,
      createdAt: now,
    };

    await col(COLLECTIONS.SMS_PURCHASES).doc(purchaseId).set(purchaseRecord);

    realtimeEvents.broadcastToAdmins('sms_purchase_created', purchaseRecord);

    // Send instant SMS notification to Super Admin's mobile phone about the payment request
    const methodLabelMap: Record<string, string> = {
      bkash: 'বিকাশ',
      nagad: 'নগদ',
      rocket: 'রকেট',
      upay: 'উপায়',
      bank: 'ব্যাংকিং',
      other_banking: 'ব্যাংকিং',
      bangla_qr: 'বাংলা QR',
    };
    const safeShop = sanitizeSmsPlaceholder(purchaseRecord.shopName || purchaseRecord.userName, 24) || 'দোকান';
    const bankLabel = sanitizedBankDetails?.bankName
      ? sanitizeSmsPlaceholder(sanitizedBankDetails.bankName, 24)
      : '';
    const methodLabel =
      bankLabel && isBankLike ? bankLabel : methodLabelMap[normalizedMethod] || normalizedMethod;
    const safeSender = sanitizeSmsPlaceholder(cleanSender, 22);
    const safeTrx = sanitizeSmsPlaceholder(cleanTrx, 26);

    const adminAlertSms =
      `Twing খাতা পেমেন্ট রিকোয়েস্ট: ${safeShop} - ৳${purchaseRecord.amount} (${purchaseRecord.smsCount} SMS), ` +
      `মাধ্যম: ${methodLabel}, নম্বর: ${safeSender}, TrxID: ${safeTrx}। প্যানেল থেকে যাচাই করুন।`;

    try {
      const superAdminPhone = await getSuperAdminNotificationPhone();
      const adminAlertRes = await sendSmsNotification(superAdminPhone, adminAlertSms);
      await col(COLLECTIONS.SMS_PURCHASES)
        .doc(purchaseId)
        .set({ adminSmsNotified: Boolean(adminAlertRes.success) }, { merge: true })
        .catch(() => {});
      if (!adminAlertRes.success) {
        console.warn(`⚠️ Super Admin SMS alert failed for ${purchaseId}:`, adminAlertRes.error || adminAlertRes.message);
      }
    } catch (smsErr: any) {
      console.warn(`⚠️ Super Admin SMS alert exception for ${purchaseId}:`, smsErr?.message || smsErr);
    }

    return res.json({
      message:
        '✅ আপনার পেমেন্ট রিকোয়েস্ট সুপার অ্যাডমিনের কাছে পাঠানো হয়েছে! সুপার অ্যাডমিন পেমেন্ট যাচাই করে ভেরিফাই করলে আপনার একাউন্টে SMS ব্যালেন্স যোগ হবে।',
      purchaseId,
      documentNo,
      purchase: purchaseRecord,
      status: 'pending',
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/sms/my-purchases
 * Returns user's SMS purchase orders with real-time status & formal document numbers
 */
router.get('/my-purchases', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.SMS_PURCHASES).where('userId', '==', userId).get();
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
      }));

    return res.json({ purchases });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
