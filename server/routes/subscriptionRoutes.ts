import { Router, Response, Request } from 'express';
import { COLLECTIONS, col, docToObject, getSystemConfig } from '../db';
import { AuthenticatedRequest, authenticateUser, verifyToken } from '../authMiddleware';
import { SubscriptionEngine } from '../services/subscriptionEngine';
import { realtimeEvents } from '../services/realtimeEvents';
import { getPlatformConfig } from '../services/platformConfigService';

const router = Router();

/**
 * GET /api/subscription/events (Server-Sent Events)
 * Provides real-time synchronization between Super Admin approval and User Panel
 */
router.get('/events', (req: Request, res: Response) => {
  const token =
    (req.query.token as string) ||
    (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : '');
  const decoded = token ? verifyToken(token) : null;
  if (!decoded) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const clientId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  realtimeEvents.addClient(clientId, decoded.userId, res, decoded.role);

  res.write(`event: connected\ndata: ${JSON.stringify({ status: 'connected', userId: decoded.userId })}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': keepalive\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    realtimeEvents.removeClient(clientId);
  });
});

/**
 * GET /api/subscription/plans (Public / Authenticated)
 * Subscriptions are completely disabled; app is permanently free for all users.
 */
router.get('/plans', async (_req, res) => {
  return res.json({
    plans: [],
    isSubscriptionSystemEnabled: false,
    trialConfig: { isTrialEnabled: false, trialDays: 0, trialPlanName: 'ফ্রি আনলিমিটেড' },
    bonusConfig: { isBonusEnabled: false, bonusDays: 0, bonusTitle: '' },
  });
});

/**
 * GET /api/subscription/payment-settings (Public/Authenticated)
 */
router.get('/payment-settings', async (_req, res) => {
  try {
    let rawSettings = await getSystemConfig<any>('system_payment_settings');

    if (!rawSettings) {
      rawSettings = {
        id: 'system_payment_settings',
        bkash: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'বিকাশ অ্যাপ থেকে Send Money করুন' } },
        nagad: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'নগদ অ্যাপ থেকে Send Money করুন' } },
        rocket: { isEnabled: true, personal: { number: '01306908115-8', accountType: 'personal', instructions: 'রকেট অ্যাপ থেকে Send Money করুন' } },
        upay: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'উপায় অ্যাপ থেকে Send Money করুন' } },
        banglaQr: {
          isEnabled: true,
          accountTitle: 'TWING হিসাবি / সুপার এডমিন',
          merchantId: '01306908115',
          bankOrMfsName: 'মিউচুয়াল ট্রাস্ট ব্যাংক / বিকাশ বাংলা কিউআর',
          terminalId: 'TWING-BQR-01',
          routingNumber: '',
          qrCodeUrl: '',
          qrPayload: '',
          instructions: 'যেকোনো ব্যাংক বা এমএফএস অ্যাপ (বিকাশ, নগদ, সেলফিন, সিটিটাচ ইত্যাদি) দিয়ে বাংলা কিউআর স্ক্যান করে পেমেন্ট সম্পন্ন করুন এবং ট্রানজেকশন আইডি দিন।',
        },
        bankTransfer: { isEnabled: true, accounts: [] },
        gateways: [],
      };
    }

    const { paymently: _removedPaymently, gateways: _removedGateways, ...manualOnlySettings } = rawSettings;
    const sanitizedSettings = {
      ...manualOnlySettings,
      ...(manualOnlySettings.banglaQr
        ? { banglaQr: { ...manualOnlySettings.banglaQr, qrCodeUrl: '' } }
        : {}),
      gateways: [],
    };

    return res.json({ settings: sanitizedSettings });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/subscription/my-status (Authenticated)
 * Returns live subscription status, validity date, and pending requests
 */
router.get('/my-status', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'ব্যবহারকারী অনুমোদিত নয়' });
    }

    const status = await SubscriptionEngine.getUserStatus(userId);
    return res.json(status);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/subscription/submit-payment - Disabled (App is permanently free; use /api/sms/purchase for SMS bundles)
 */
router.post('/submit-payment', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({
    error: 'অ্যাপে কোনো সাবস্ক্রিপশন ফি নেই — এটি সম্পূর্ণ ফ্রি! SMS কিনতে মেসেজ অপশন ব্যবহার করুন।',
  });
});

/**
 * GET /api/subscription/my-payments (Authenticated User's payment history)
 */
router.get('/my-payments', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'ব্যবহারকারী অনুমোদিত নয়' });

    const snap = await col(COLLECTIONS.PAYMENTS).where('userId', '==', userId).get();
    const payments = snap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        userName: row.userName,
        userPhone: row.userPhone,
        senderNumber: row.senderNumber || row.senderPhone,
        shopName: row.shopName,
        planId: row.planId,
        planName: row.planName,
        durationDays: row.durationDays,
        amount: Number(row.amount) || 0,
        paymentMethod: row.paymentMethod,
        paymentMode: row.paymentMode,
        trxId: row.trxId,
        status: row.status,
        createdAt: Number(row.createdAt || 0),
        approvedAt: row.approvedAt ? Number(row.approvedAt) : undefined,
        rejectedReason: row.rejectedReason,
        refundReason: row.refundReason,
        refundAmount: row.refundAmount ? Number(row.refundAmount) : undefined,
        adminNotes: row.adminNotes,
      }));

    return res.json({ payments });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * ---------------- DEPRECATED LIVE PAYMENT GATEWAY ROUTES (DISABLED) ----------------
 * All live/automated SMS gateways have been removed. Only manual payment + Super Admin verification is supported.
 */
const DISABLED_GATEWAY_MSG =
  'লাইভ পেমেন্ট গেটওয়ে বন্ধ করা হয়েছে। শুধুমাত্র বিকাশ, নগদ, রকেট, উপায় ও ব্যাংকিংয়ে ম্যানুয়াল পেমেন্ট করে সুপার অ্যাডমিন অনুমোদন নিন।';

router.post('/paymently/checkout', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({ error: DISABLED_GATEWAY_MSG });
});

router.get('/paymently/callback', (_req, res) => {
  return res.redirect('/');
});

router.post('/paymently/callback', (_req, res) => {
  return res.status(410).json({ error: DISABLED_GATEWAY_MSG });
});

router.post('/paymently/verify', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({ success: false, status: 'failed', error: DISABLED_GATEWAY_MSG, message: DISABLED_GATEWAY_MSG });
});

router.get('/paymently/status/:paymentId', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({ error: DISABLED_GATEWAY_MSG });
});

router.post('/paymently/cancel', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({ error: DISABLED_GATEWAY_MSG });
});

router.post('/paymently/webhook', async (_req, res) => {
  return res.status(410).json({ success: false, error: DISABLED_GATEWAY_MSG });
});

router.post('/paymently/test-connection', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({ success: false, message: DISABLED_GATEWAY_MSG });
});

router.get('/paymently/sandbox-checkout', (_req, res) => {
  return res.redirect('/');
});

router.post('/webhook/:provider', async (_req, res) => {
  return res.status(410).json({ success: false, error: DISABLED_GATEWAY_MSG });
});

/**
 * GET /api/subscription/ad-settings
 */
router.get('/ad-settings', async (_req, res) => {
  try {
    const stored = await getSystemConfig<any>('system_ad_settings');

    const defaultAds = {
      isAdsEnabled: true,
      adProvider: 'hybrid',
      adsensePublisherId: 'ca-pub-1640120163217778',
      bannerAdSlotId: '',
      cardAdSlotId: '9936542565',
      footerAdSlotId: '1774981514',
      adFormat: 'horizontal',
      enableAutoAds: true,
      adTestMode: false,
      admobEnabled: true,
      admobAppId: 'ca-app-pub-1640120163217778~1711913089',
      admobBannerUnitId: 'ca-app-pub-1640120163217778/5894700671',
      admobFooterBannerUnitId: 'ca-app-pub-1640120163217778/3485380943',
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
          adsensePublisherId: rest.adsensePublisherId || 'ca-pub-1640120163217778',
          cardAdSlotId: rest.cardAdSlotId || '9936542565',
          footerAdSlotId: rest.footerAdSlotId || '1774981514',
          admobAppId: rest.admobAppId || 'ca-app-pub-1640120163217778~1711913089',
          admobBannerUnitId: rest.admobBannerUnitId || 'ca-app-pub-1640120163217778/5894700671',
          admobFooterBannerUnitId:
            rest.admobFooterBannerUnitId || 'ca-app-pub-1640120163217778/3485380943',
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

/**
 * GET /api/subscription/dashboard-banners
 */
router.get('/dashboard-banners', async (_req, res) => {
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
 * GET /api/subscription/platform-config
 * Public runtime config for categories, feature flags, and maintenance status
 */
router.get('/platform-config', async (_req, res) => {
  try {
    const config = await getPlatformConfig();
    return res.json({ config });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
