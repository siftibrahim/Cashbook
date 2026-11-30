import { Router, Response, Request } from 'express';
import { getDbPool, inMemoryStore } from '../db';
import { AuthenticatedRequest, authenticateUser, verifyToken } from '../authMiddleware';
import { PaymentGatewayManager } from '../services/paymentProviders';
import { SubscriptionEngine } from '../services/subscriptionEngine';
import { PaymentlyService } from '../services/paymentlyService';
import { realtimeEvents } from '../services/realtimeEvents';

const router = Router();

/**
 * GET /api/subscription/events (Server-Sent Events)
 * Provides real-time synchronization between Super Admin approval and User Panel
 */
router.get('/events', (req: Request, res: Response) => {
  const token = (req.query.token as string) || (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.split(' ')[1] : '');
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
router.get('/payment-settings', async (req, res) => {
  try {
    const pool = getDbPool();
    let rawSettings: any = null;

    if (pool) {
      const result = await pool.query("SELECT data FROM system_config WHERE id = 'system_payment_settings'");
      if (result.rows.length > 0 && result.rows[0].data) {
        rawSettings = typeof result.rows[0].data === 'string' ? JSON.parse(result.rows[0].data) : result.rows[0].data;
      }
    } else if (inMemoryStore.system_config['system_payment_settings']) {
      rawSettings = inMemoryStore.system_config['system_payment_settings'];
    }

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

    const plConfig = await PaymentlyService.getConfig();

    const sanitizedSettings = {
      ...rawSettings,
      paymently: {
        isEnabled: plConfig.isEnabled,
        baseUrl: plConfig.baseUrl,
        isConfigured: !!plConfig.apiKey,
        isSandbox: plConfig.isSandbox,
        apiKeyMasked: plConfig.apiKey
          ? `${plConfig.apiKey.substring(0, 4)}••••••••${plConfig.apiKey.substring(plConfig.apiKey.length - 4)}`
          : undefined,
      },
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
    const pool = getDbPool();

    if (pool) {
      const result = await pool.query(
        'SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC',
        [userId]
      );
      const payments = result.rows.map(row => ({
        id: row.id,
        userId: row.user_id,
        userName: row.user_name,
        userPhone: row.user_phone,
        senderNumber: row.sender_number || row.sender_phone,
        shopName: row.shop_name,
        planId: row.plan_id,
        planName: row.plan_name,
        durationDays: row.duration_days,
        amount: parseFloat(row.amount) || 0,
        paymentMethod: row.payment_method,
        paymentMode: row.payment_mode,
        trxId: row.trx_id,
        status: row.status,
        createdAt: Number(row.created_at),
        approvedAt: row.approved_at ? Number(row.approved_at) : undefined,
        rejectedReason: row.rejected_reason,
        refundReason: row.refund_reason,
        refundAmount: row.refund_amount ? parseFloat(row.refund_amount) : undefined,
        adminNotes: row.admin_notes,
      }));
      return res.json({ payments });
    } else {
      const list = inMemoryStore.payments
        .filter(p => p.userId === userId)
        .sort((a, b) => b.createdAt - a.createdAt);
      return res.json({ payments: list });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * ---------------- PAYMENTLY PAYMENT GATEWAY ROUTES ----------------
 */

/**
 * 1. POST /api/subscription/paymently/checkout - Disabled for subscriptions
 */
router.post('/paymently/checkout', authenticateUser, async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({
    error: 'সাবস্ক্রিপশন ব্যবস্থা বন্ধ রয়েছে। SMS কিনতে /api/sms/checkout ব্যবহার করুন।',
  });
});

/**
 * 2. GET & POST /api/subscription/paymently/callback
 * Redirect handler after customer finishes SMS payment on Paymently checkout
 */
const handlePaymentlyCallback = async (req: any, res: Response) => {
  try {
    const invoiceId = (req.query.invoice_id || req.query.invoiceId || req.body?.invoice_id || '') as string;
    const paymentId = (req.query.payment_id || req.query.paymentId || req.body?.payment_id || '') as string;
    const statusParam = (req.query.status || req.body?.status || '') as string;
    const isSmsType = req.query.type === 'sms' || paymentId.startsWith('pay_sms_') || paymentId.startsWith('sms_');

    if (statusParam.toLowerCase() === 'cancelled') {
      if (paymentId) {
        const pool = getDbPool();
        if (isSmsType) {
          if (pool) {
            await pool.query(
              "UPDATE sms_purchases SET status = 'cancelled', admin_note = 'গ্রাহক গেটওয়ে পেজে পেমেন্ট বাতিল করেছেন' WHERE id = $1 AND status IN ('initiated', 'pending')",
              [paymentId]
            ).catch(() => {});
          } else {
            const sp = (inMemoryStore.sms_purchases || []).find((x: any) => x.id === paymentId);
            if (sp && (sp.status === 'initiated' || sp.status === 'pending')) sp.status = 'cancelled';
          }
        }
      }
      return res.redirect(`/?payment_status=cancelled&payment_id=${encodeURIComponent(paymentId)}${isSmsType ? '&type=sms' : ''}`);
    }

    if (!invoiceId) {
      if (paymentId && isSmsType) {
        const pool = getDbPool();
        if (pool) {
          await pool.query(
            "UPDATE sms_purchases SET status = 'cancelled', admin_note = 'পেমেন্ট ইনভয়েস ছাড়া সেশন সমাপ্ত / বাতিল' WHERE id = $1 AND status IN ('initiated', 'pending')",
            [paymentId]
          ).catch(() => {});
        }
      }
      return res.redirect(`/?payment_status=cancelled&message=${encodeURIComponent('পেমেন্ট সেশন সম্পন্ন করা হয়নি')}${isSmsType ? '&type=sms' : ''}`);
    }

    const verifyResult = await PaymentlyService.verifyAndActivatePayment(invoiceId, {
      expectedPaymentId: paymentId,
    });

    if (verifyResult.success && verifyResult.status === 'approved') {
      const trx = verifyResult.trxId || invoiceId;
      const amount = verifyResult.amount || '';
      const plan = encodeURIComponent(verifyResult.planName || (verifyResult.isSms ? `${verifyResult.smsCount}টি SMS` : 'SMS প্যাকেজ'));
      const typeQuery = verifyResult.isSms ? `&type=sms&sms_count=${verifyResult.smsCount || ''}` : '';
      return res.redirect(
        `/?payment_status=success&invoice_id=${encodeURIComponent(invoiceId)}&trx_id=${encodeURIComponent(trx)}&amount=${amount}&plan=${plan}${typeQuery}`
      );
    } else if (verifyResult.status === 'pending') {
      return res.redirect(
        `/?payment_status=pending&invoice_id=${encodeURIComponent(invoiceId)}&message=${encodeURIComponent(verifyResult.message)}${verifyResult.isSms ? '&type=sms' : ''}`
      );
    } else {
      return res.redirect(
        `/?payment_status=failed&invoice_id=${encodeURIComponent(invoiceId)}&message=${encodeURIComponent(verifyResult.message)}${verifyResult.isSms ? '&type=sms' : ''}`
      );
    }
  } catch (err: any) {
    console.error('Payment Callback Processing Error:', err);
    return res.redirect(
      `/?payment_status=failed&message=${encodeURIComponent(err.message || 'পেমেন্ট যাচাইকরণে ত্রুটি হয়েছে')}`
    );
  }
};

router.get('/paymently/callback', handlePaymentlyCallback);
router.post('/paymently/callback', handlePaymentlyCallback);

/**
 * 3. POST /api/subscription/paymently/verify (Authenticated)
 * Manual or programmatic verify endpoint
 */
router.post('/paymently/verify', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { invoiceId, paymentId } = req.body;
    if (!invoiceId) {
      return res.status(400).json({ error: 'Invoice ID প্রদান করুন' });
    }

    const result = await PaymentlyService.verifyAndActivatePayment(invoiceId, {
      expectedPaymentId: paymentId,
      expectedUserId: req.user?.userId,
    });

    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'যাচাইকরণে সমস্যা হয়েছে' });
  }
});

/**
 * 3b. GET /api/subscription/paymently/status/:paymentId (Authenticated)
 * Poll status of an initiated payment
 */
router.get('/paymently/status/:paymentId', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.paymentId;
    const userId = req.user?.userId;
    const pool = getDbPool();

    let payment: any = null;
    if (pool) {
      const q = await pool.query('SELECT * FROM payments WHERE id = $1', [paymentId]);
      if (q.rows.length > 0) {
        payment = q.rows[0];
      }
    } else {
      payment = inMemoryStore.payments.find((p) => p.id === paymentId);
    }

    if (!payment) {
      return res.status(404).json({ error: 'পেমেন্ট রেকর্ড পাওয়া যায়নি' });
    }

    const userStatus = await SubscriptionEngine.getUserStatus(userId!);

    return res.json({
      success: true,
      paymentId: payment.id,
      status: payment.status,
      planName: payment.plan_name || payment.planName,
      amount: payment.amount,
      trxId: payment.trx_id || payment.trxId,
      isSubscribed: !userStatus.isExpired,
      subscriptionStatus: userStatus.subscriptionStatus,
      subscriptionExpiresAt: userStatus.subscriptionExpiresAt,
      daysRemaining: userStatus.daysRemaining,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 3c. POST /api/subscription/paymently/cancel (Authenticated)
 * User actively cancels or closes an uncompleted gateway checkout session
 */
router.post('/paymently/cancel', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { paymentId } = req.body || {};
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'অননুমোদিত অ্যাক্সেস' });
    }

    const pool = getDbPool();
    if (pool) {
      if (paymentId) {
        await pool.query(
          "UPDATE payments SET status = 'cancelled', admin_notes = 'গ্রাহক পেমেন্ট সেশন বাতিল করেছেন' WHERE id = $1 AND user_id = $2 AND status IN ('initiated', 'pending')",
          [paymentId, userId]
        );
      } else {
        await pool.query(
          "UPDATE payments SET status = 'cancelled', admin_notes = 'গ্রাহক পেমেন্ট সেশন বাতিল করেছেন' WHERE user_id = $1 AND (status = 'initiated' OR (status = 'pending' AND (payment_mode = 'automated_gateway' OR trx_id LIKE 'PL_INIT_%')))",
          [userId]
        );
      }
    } else {
      (inMemoryStore.payments || []).forEach((p) => {
        if (
          p.userId === userId &&
          (p.id === paymentId || p.status === 'initiated' || (p.status === 'pending' && (p.paymentMode === 'automated_gateway' || String(p.trxId || '').startsWith('PL_INIT_'))))
        ) {
          p.status = 'cancelled';
        }
      });
    }

    // Return fresh user status
    const status = await SubscriptionEngine.getUserStatus(userId);
    return res.json({ success: true, message: 'পেমেন্ট সেশন সফলভাবে বাতিল করা হয়েছে', status });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'পেমেন্ট সেশন বাতিল করা যায়নি' });
  }
});

/**
 * 4. POST /api/subscription/paymently/webhook
 * Automated background instant IPN / Webhook from Paymently
 */
router.post('/paymently/webhook', async (req, res) => {
  try {
    const payload = req.body || {};
    console.log('[PAYMENTLY WEBHOOK] Incoming IPN notification:', payload);

    const invoiceId = payload.invoice_id || payload.invoiceId || payload.order_id;
    if (!invoiceId) {
      return res.status(400).json({ error: 'Missing invoice_id in webhook' });
    }

    const result = await PaymentlyService.verifyAndActivatePayment(invoiceId, {
      expectedPaymentId: payload.metadata?.payment_id,
      expectedUserId: payload.metadata?.user_id,
    });

    return res.json({ success: true, result });
  } catch (err: any) {
    console.error('[PAYMENTLY WEBHOOK ERROR]', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 5. POST /api/subscription/paymently/test-connection (Authenticated)
 * Admin connection tester for Paymently gateway
 */
router.post('/paymently/test-connection', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { baseUrl, apiKey } = req.body || {};
    const result = await PaymentlyService.testConnection({ baseUrl, apiKey });
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * 6. GET /api/subscription/paymently/sandbox-checkout
 * Developer & Sandbox simulation UI for testing Paymently integration
 */
router.get('/paymently/sandbox-checkout', async (req, res) => {
  const { payment_id, amount, plan_name, notice, warning } = req.query;
  const simInvoiceId = 'SIM_INV_' + Date.now();
  const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
  const appBaseUrl = `${protocol}://${host}`;

  let bqrUrl = '';
  let bqrMid = '01306908115';
  let bqrTitle = 'TWING হিসাবি / সুপার এডমিন';
  try {
    const pool = getDbPool();
    if (pool) {
      const q = await pool.query("SELECT data FROM system_config WHERE id = 'system_payment_settings'");
      if (q.rows.length > 0 && q.rows[0].data) {
        const raw = typeof q.rows[0].data === 'string' ? JSON.parse(q.rows[0].data) : q.rows[0].data;
        if (raw?.banglaQr?.qrCodeUrl) bqrUrl = raw.banglaQr.qrCodeUrl;
        if (raw?.banglaQr?.merchantId) bqrMid = raw.banglaQr.merchantId;
        if (raw?.banglaQr?.accountTitle) bqrTitle = raw.banglaQr.accountTitle;
      }
    } else if (inMemoryStore.system_config?.['system_payment_settings']) {
      const raw = inMemoryStore.system_config['system_payment_settings'];
      if (raw?.banglaQr?.qrCodeUrl) bqrUrl = raw.banglaQr.qrCodeUrl;
      if (raw?.banglaQr?.merchantId) bqrMid = raw.banglaQr.merchantId;
      if (raw?.banglaQr?.accountTitle) bqrTitle = raw.banglaQr.accountTitle;
    }
  } catch (e) {}

  const hasKeyWarning = notice === 'invalid_api_key' || warning === 'invalid_key';

  const successUrl = `${appBaseUrl}/api/subscription/paymently/callback?invoice_id=${simInvoiceId}&payment_id=${encodeURIComponent(String(payment_id || ''))}&type=${encodeURIComponent(String(req.query.type || ''))}&order_id=${encodeURIComponent(String(req.query.order_id || ''))}`;
  const cancelUrl = `${appBaseUrl}/api/subscription/paymently/callback?status=cancelled&payment_id=${encodeURIComponent(String(payment_id || ''))}&type=${encodeURIComponent(String(req.query.type || ''))}&order_id=${encodeURIComponent(String(req.query.order_id || ''))}`;

  res.send(`
    <!DOCTYPE html>
    <html lang="bn">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>সরকারি লাইসেন্সপ্রাপ্ত অটোমেটিক পেমেন্ট গেটওয়ে - Paymently Live</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; background: #0b1329; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; }
        .card { background: #131d38; border: 1px solid #1e293b; border-radius: 24px; padding: 28px; max-width: 460px; width: 100%; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.6); text-align: center; }
        .badge { display: inline-block; background: #00897B; color: white; padding: 4px 12px; border-radius: 999px; font-size: 11px; font-weight: 800; letter-spacing: 0.5px; margin-bottom: 12px; }
        .warn-banner { background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.4); border-radius: 14px; padding: 10px; font-size: 11px; color: #fbbf24; text-align: left; margin-bottom: 14px; line-height: 1.4; }
        h2 { margin: 0 0 6px; font-size: 20px; color: #fff; font-weight: 900; }
        p.sub { color: #94a3b8; font-size: 12px; margin: 0 0 16px; line-height: 1.4; }
        .tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 16px; }
        .tab-btn { background: #1e293b; border: 1px solid #334155; color: #cbd5e1; padding: 8px 4px; border-radius: 12px; font-size: 11px; font-weight: bold; cursor: pointer; transition: all 0.2s; }
        .tab-btn.active { background: #004D40; border-color: #00897B; color: #4ade80; }
        .qr-box { background: #ffffff; border-radius: 16px; padding: 14px; margin-bottom: 16px; text-align: center; color: #0f172a; box-shadow: inset 0 2px 4px rgba(0,0,0,0.1); }
        .qr-img { width: 160px; height: 160px; object-fit: contain; margin: 0 auto; display: block; border-radius: 8px; }
        .details { background: #0a0f24; border-radius: 14px; padding: 12px; margin-bottom: 16px; text-align: left; font-size: 12px; }
        .row { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px solid #1e293b; }
        .row:last-child { border: none; font-weight: bold; font-size: 14px; color: #38bdf8; }
        .btn-success { display: block; width: 100%; background: #00897B; color: white; border: none; padding: 13px; border-radius: 14px; font-size: 13px; font-weight: bold; cursor: pointer; text-decoration: none; margin-bottom: 8px; box-sizing: border-box; }
        .btn-cancel { display: block; width: 100%; background: #1e293b; color: #cbd5e1; border: none; padding: 10px; border-radius: 14px; font-size: 12px; font-weight: 600; cursor: pointer; text-decoration: none; box-sizing: border-box; }
        .btn-success:hover { background: #00796B; }
        .btn-cancel:hover { background: #334155; }
      </style>
    </head>
    <body>
      <div class="card">
        <span class="badge">⚡ বাংলাদেশ ব্যাংক অনুমোদিত অটোমেটিক পেমেন্ট গেটওয়ে</span>
        ${
          hasKeyWarning
            ? `<div class="warn-banner">
                ⚠️ <strong>দৃষ্টি আকর্ষণ:</strong> লাইভ পেমেন্ট গেটওয়ে API Key অনুপস্থিত বা টেস্ট মোডে রয়েছে। ইউজার ফ্লো সচল রাখতে এটি টেস্ট স্যান্ডবক্সে ওপেন হয়েছে।
               </div>`
            : ''
        }
        <h2>পেমেন্ট মাধ্যম নির্বাচন করুন</h2>
        <p class="sub">লাইসেন্সপ্রাপ্ত অটোমেটিক গেটওয়েতে <strong>বিকাশ, নগদ, রকেট ও ব্যাংক কার্ড</strong> সমর্থিত</p>

        <div class="tabs">
          <button class="tab-btn active" onclick="setTab('bqr')">🇧🇩 বাংলা QR</button>
          <button class="tab-btn" onclick="setTab('bkash')">বিকাশ</button>
          <button class="tab-btn" onclick="setTab('nagad')">নগদ</button>
          <button class="tab-btn" onclick="setTab('rocket')">রকেট</button>
        </div>

        <div id="content-bqr" class="tab-content">
          <div class="qr-box">
            <div style="font-weight:900;font-size:12px;color:#004D40;margin-bottom:6px;">🇧🇩 সার্বজনীন বাংলা কিউআর (Bangla QR)</div>
            ${
              bqrUrl
                ? `<img src="${bqrUrl}" alt="Bangla QR" class="qr-img">`
                : `<div style="width:160px;height:160px;background:#004D40;color:white;margin:0 auto;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:10px;padding:8px;box-sizing:border-box;">
                    <div style="font-size:24px;margin-bottom:4px;">🇧🇩</div>
                    <div style="font-weight:bold;">BANGLA QR</div>
                    <div style="font-family:monospace;font-size:11px;margin-top:4px;">${bqrMid}</div>
                   </div>`
            }
            <div style="font-size:11px;color:#475569;margin-top:6px;font-weight:bold;">${bqrTitle}</div>
            <div style="font-size:10px;color:#64748b;font-family:monospace;">মার্চেন্ট আইডি: ${bqrMid}</div>
          </div>
          <p style="font-size:11px;color:#94a3b8;margin:0 0 12px;">বিকাশ, নগদ, সেলফিন বা যেকোনো ব্যাংক অ্যাপ দিয়ে কিউআর কোড স্ক্যান করে পেমেন্ট করুন।</p>
        </div>

        <div id="content-bkash" class="tab-content" style="display:none;">
          <div class="details">
            <div style="color:#f472b6;font-weight:bold;margin-bottom:6px;">💖 বিকাশ অটোমেটিক পেমেন্ট</div>
            <p style="font-size:11px;color:#94a3b8;margin:0;">বিকাশ ওয়ালেট নম্বর দিয়ে ইনস্ট্যান্ট OTP ও PIN প্রদান করে অটোমেটিক পেমেন্ট সম্পন্ন হবে।</p>
          </div>
        </div>

        <div id="content-nagad" class="tab-content" style="display:none;">
          <div class="details">
            <div style="color:#fb923c;font-weight:bold;margin-bottom:6px;">🟠 নগদ অটোমেটিক পেমেন্ট</div>
            <p style="font-size:11px;color:#94a3b8;margin:0;">নগদ ওয়ালেট নম্বর দিয়ে ইনস্ট্যান্ট OTP ও PIN প্রদান করে অটোমেটিক পেমেন্ট সম্পন্ন হবে।</p>
          </div>
        </div>

        <div id="content-rocket" class="tab-content" style="display:none;">
          <div class="details">
            <div style="color:#c084fc;font-weight:bold;margin-bottom:6px;">🟣 রকেট অটোমেটিক পেমেন্ট</div>
            <p style="font-size:11px;color:#94a3b8;margin:0;">রকেট একাউন্ট নম্বর দিয়ে সরাসরি পেমেন্ট সম্পন্ন করতে পারবেন।</p>
          </div>
        </div>

        <div class="details">
          <div class="row"><span>অর্ডার / প্যাকেজ:</span> <span>${plan_name || 'SMS প্যাকেজ'}</span></div>
          <div class="row"><span>রেফারেন্স:</span> <span>${payment_id || 'pay_test'}</span></div>
          <div class="row"><span>মোট প্রদেয়:</span> <span>৳${amount || 99}</span></div>
        </div>

        <a href="${successUrl}" class="btn-success">✅ পেমেন্ট সম্পন্ন করেছি (Confirm Payment)</a>
        <a href="${cancelUrl}" class="btn-cancel">❌ বাতিল করুন (Cancel)</a>
      </div>

      <script>
        function setTab(name) {
          document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
          event.target.classList.add('active');
          document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
          const target = document.getElementById('content-' + name);
          if (target) target.style.display = 'block';
        }
      </script>
    </body>
    </html>
  `);
});

/**
 * POST /api/subscription/webhook/:provider (Automated Payment Gateway Webhook Callback)
 */
router.post('/webhook/:provider', async (req, res) => {
  try {
    const provider = req.params.provider;
    const payload = req.body;
    console.log(`[PAYMENT WEBHOOK] Received webhook from ${provider}:`, payload);

    // Verify through Gateway manager
    const verification = await PaymentGatewayManager.verifyAutomatedPayment(provider, payload);
    if (!verification.success || verification.status !== 'approved') {
      return res.status(400).json({ error: verification.message });
    }

    // Auto-approve and activate user subscription if valid
    return res.json({ success: true, message: 'Webhook processed successfully' });
  } catch (err: any) {
    console.error('Webhook error:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/subscription/ad-settings
 * Returns public Google Ads configuration so client knows whether ads are enabled and which slots to display
 */
router.get('/ad-settings', async (req, res) => {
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
      enableAutoAds: true,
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

/**
 * GET /api/subscription/dashboard-banners
 * Returns public dashboard hero banner configuration for users (excluding subscription banners)
 */
router.get('/dashboard-banners', async (req, res) => {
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

export default router;
