import { firestore, col, COLLECTIONS, getSystemConfig } from '../db';
import { realtimeEvents } from './realtimeEvents';
import { DEFAULT_SMS_PACKAGES } from '../routes/smsRoutes';
import { validateSafeExternalUrl } from '../utils/urlGuard';

export interface PaymentlyConfig {
  isEnabled: boolean;
  baseUrl: string;
  apiKey: string;
  isSandbox: boolean;
}

export const DEFAULT_PAYMENTLY_CONFIG: PaymentlyConfig = {
  isEnabled: true,
  baseUrl: process.env.PAYMENTLY_BASE_URL || 'https://api.paymently.io/v1',
  apiKey: normalizePaymentlyKey(process.env.PAYMENTLY_API_KEY || process.env.PAYMENTLY_KEY || ''),
  isSandbox: false,
};

export function normalizePaymentlyKey(rawKey?: string): string {
  const trimmed = (rawKey || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/^Bearer\s+/i, '').trim();
}

export async function getEffectivePaymentlyConfig(): Promise<PaymentlyConfig> {
  try {
    const settings = await getSystemConfig<any>('system_payment_settings');
    if (settings?.paymently) {
      const envKey = process.env.PAYMENTLY_API_KEY || process.env.PAYMENTLY_KEY || '';
      const rawKey = settings.paymently.apiKey || envKey || DEFAULT_PAYMENTLY_CONFIG.apiKey;
      return {
        isEnabled: settings.paymently.isEnabled !== undefined ? Boolean(settings.paymently.isEnabled) : true,
        baseUrl: (settings.paymently.baseUrl || DEFAULT_PAYMENTLY_CONFIG.baseUrl).replace(/\/+$/, ''),
        apiKey: normalizePaymentlyKey(rawKey),
        isSandbox: Boolean(settings.paymently.isSandbox),
      };
    }
  } catch (err) {
    console.warn('⚠️ Could not load Paymently settings from Firestore:', (err as any)?.message || err);
  }
  return { ...DEFAULT_PAYMENTLY_CONFIG };
}

export class PaymentlyService {
  static async getConfig(): Promise<PaymentlyConfig> {
    return await getEffectivePaymentlyConfig();
  }

  static async testConnection(override?: { baseUrl?: string; apiKey?: string }): Promise<{
    success: boolean;
    message: string;
  }> {
    const current = await getEffectivePaymentlyConfig();
    const baseUrl = (override?.baseUrl || current.baseUrl).replace(/\/+$/, '');
    const apiKey = normalizePaymentlyKey(override?.apiKey || current.apiKey);

    if (!apiKey) {
      return {
        success: false,
        message: 'Paymently API Key কনফিগার করা নেই। স্যান্ডবক্স মোডে অথবা ম্যানুয়াল MFS পেমেন্ট চালু রয়েছে।',
      };
    }

    try {
      validateSafeExternalUrl(baseUrl);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const resp = await fetch(`${baseUrl}/checkout/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'MH-API-KEY': apiKey,
        },
        body: JSON.stringify({ invoice_id: 'PING_TEST' }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (resp.status === 401 || resp.status === 403) {
        return { success: false, message: '❌ Paymently API Key সঠিক নয় বা অননুমোদিত।' };
      }

      return {
        success: true,
        message: `✅ Paymently API গেটওয়ের সাথে সংযোগ সফল হয়েছে (HTTP ${resp.status})`,
      };
    } catch (err: any) {
      return {
        success: false,
        message: `⚠️ Paymently সার্ভারে সংযোগ পাওয়া যায়নি: ${err?.message || err}`,
      };
    }
  }

  static async createCheckout(params: {
    type?: 'sms';
    packageId: string;
    userId: string;
    userEmail?: string;
    userName?: string;
    userPhone?: string;
    shopName?: string;
    appBaseUrl: string;
    gatewayId?: string;
  }): Promise<{
    success: boolean;
    paymentUrl: string;
    paymentId: string;
    amount: number;
    smsCount: number;
    packageName: string;
    isSandbox?: boolean;
  }> {
    const config = await getEffectivePaymentlyConfig();
    const dynamicPackages = (await getSystemConfig<any[]>('system_sms_packages')) || DEFAULT_SMS_PACKAGES;
    const pack = dynamicPackages.find((p: any) => p.id === params.packageId);
    if (!pack) {
      throw new Error('অবৈধ এসএমএস প্যাকেজ নির্বাচিত হয়েছে');
    }

    const now = Date.now();
    const purchaseId = `pay_sms_${now}_${Math.random().toString(36).substring(2, 7)}`;
    const amount = Number(pack.price || 0);
    const smsCount = Number(pack.smsCount || 0);

    await col(COLLECTIONS.SMS_PURCHASES).doc(purchaseId).set({
      id: purchaseId,
      userId: params.userId,
      userName: params.userName || 'User',
      userPhone: params.userPhone || '',
      shopName: params.shopName || 'Shop',
      packageId: pack.id,
      packageName: pack.name,
      smsCount,
      amount,
      paymentMethod: params.gatewayId || 'paymently',
      paymentMode: 'automated_gateway',
      trxId: `PL_INIT_${now}`,
      status: 'initiated',
      createdAt: now,
    });

    const successUrl = `${params.appBaseUrl}/api/subscription/paymently/callback?payment_id=${encodeURIComponent(purchaseId)}&type=sms`;
    const cancelUrl = `${params.appBaseUrl}/api/subscription/paymently/callback?status=cancelled&payment_id=${encodeURIComponent(purchaseId)}&type=sms`;
    const webhookUrl = `${params.appBaseUrl}/api/subscription/paymently/webhook`;

    if (config.isEnabled && config.apiKey && !config.isSandbox) {
      try {
        validateSafeExternalUrl(config.baseUrl);
        const resp = await fetch(`${config.baseUrl}/checkout/create`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${config.apiKey}`,
            'MH-API-KEY': config.apiKey,
          },
          body: JSON.stringify({
            full_name: params.userName || 'TwingHisabi Shop',
            email: params.userEmail || 'noreply@twinghisabi.site',
            phone: params.userPhone || '01700000000',
            amount,
            currency: 'BDT',
            invoice_id: purchaseId,
            redirect_url: successUrl,
            cancel_url: cancelUrl,
            webhook_url: webhookUrl,
            metadata: {
              payment_id: purchaseId,
              user_id: params.userId,
              type: 'sms',
              package_id: pack.id,
              sms_count: smsCount,
            },
          }),
        });

        const data: any = await resp.json().catch(() => ({}));
        const paymentUrl = data?.payment_url || data?.checkout_url || data?.url || data?.data?.payment_url;
        if (resp.ok && paymentUrl) {
          return {
            success: true,
            paymentUrl,
            paymentId: purchaseId,
            amount,
            smsCount,
            packageName: pack.name,
            isSandbox: false,
          };
        }
      } catch (err) {
        console.warn('⚠️ Paymently live checkout fallback to sandbox page:', (err as any)?.message || err);
      }
    }

    const sandboxUrl = `${params.appBaseUrl}/api/subscription/paymently/sandbox-checkout?payment_id=${encodeURIComponent(purchaseId)}&amount=${amount}&plan_name=${encodeURIComponent(pack.name)}&type=sms`;
    return {
      success: true,
      paymentUrl: sandboxUrl,
      paymentId: purchaseId,
      amount,
      smsCount,
      packageName: pack.name,
      isSandbox: true,
    };
  }

  static async verifyAndActivatePayment(
    invoiceId: string,
    options?: { expectedPaymentId?: string; expectedUserId?: string }
  ): Promise<{
    success: boolean;
    status: 'approved' | 'pending' | 'failed';
    message: string;
    trxId?: string;
    amount?: number;
    planName?: string;
    isSms?: boolean;
    smsCount?: number;
  }> {
    const purchaseId = options?.expectedPaymentId || invoiceId;
    const isSimulated = String(invoiceId).startsWith('SIM_INV_');
    const config = await getEffectivePaymentlyConfig();

    let verified = isSimulated;
    let trxId = invoiceId;

    if (!isSimulated && config.apiKey) {
      try {
        validateSafeExternalUrl(config.baseUrl);
        const resp = await fetch(`${config.baseUrl}/checkout/verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${config.apiKey}`,
            'MH-API-KEY': config.apiKey,
          },
          body: JSON.stringify({ invoice_id: invoiceId, transaction_id: invoiceId }),
        });
        const data: any = await resp.json().catch(() => ({}));
        const status = String(data?.status || data?.data?.status || '').toLowerCase();
        verified = resp.ok && (status === 'completed' || status === 'success' || status === 'paid');
        trxId = data?.transaction_id || data?.trx_id || invoiceId;
      } catch (err: any) {
        return {
          success: false,
          status: 'failed',
          message: err?.message || 'গেটওয়ে যাচাইকরণ ব্যর্থ হয়েছে',
        };
      }
    }

    if (!verified) {
      return {
        success: false,
        status: 'pending',
        message: 'পেমেন্ট এখনো সম্পন্ন বা নিশ্চিত হয়নি।',
      };
    }

    if (!purchaseId) {
      return {
        success: true,
        status: 'approved',
        message: 'পেমেন্ট যাচাই সম্পন্ন হয়েছে।',
        trxId,
      };
    }

    const purchaseRef = col(COLLECTIONS.SMS_PURCHASES).doc(purchaseId);
    const now = Date.now();

    const txResult = await firestore.runTransaction(async (tx) => {
      const pSnap = await tx.get(purchaseRef);
      if (!pSnap.exists) {
        return null;
      }
      const p = pSnap.data()!;
      if (options?.expectedUserId && p.userId !== options.expectedUserId) {
        throw new Error('অ্যাক্সেস অস্বীকৃত');
      }

      if (p.status === 'confirmed' || p.status === 'approved' || p.isCredited) {
        return {
          alreadyConfirmed: true,
          userId: p.userId,
          smsCount: Number(p.smsCount || 0),
          amount: Number(p.amount || 0),
          packageName: p.packageName || `${p.smsCount}টি SMS`,
          nextBal: undefined as number | undefined,
        };
      }

      const userRef = col(COLLECTIONS.USERS).doc(p.userId);
      const uSnap = await tx.get(userRef);
      const curBal = uSnap.exists
        ? Number(uSnap.data()?.smsBalance ?? uSnap.data()?.sms_balance ?? 0)
        : 0;
      const addedSms = Number(p.smsCount || 0);
      const nextBal = curBal + addedSms;

      tx.update(purchaseRef, {
        status: 'confirmed',
        isCredited: true,
        trxId,
        approvedAt: now,
      });

      if (uSnap.exists) {
        tx.update(userRef, { smsBalance: nextBal, lastActiveAt: now });
      } else {
        tx.set(userRef, { id: p.userId, smsBalance: nextBal, lastActiveAt: now }, { merge: true });
      }

      const notifId = `notif_sms_${now}`;
      tx.set(col(COLLECTIONS.NOTIFICATIONS).doc(notifId), {
        id: notifId,
        title: '✅ এসএমএস পেমেন্ট সফল হয়েছে',
        message: `আপনার পেমেন্ট কনফার্ম হয়েছে। একাউন্টে ${addedSms}টি SMS যোগ হয়েছে। বর্তমান SMS Balance: ${nextBal}টি।`,
        type: 'success',
        target: 'specific',
        targetUserId: p.userId,
        targetUserName: p.userName || p.shopName || 'User',
        priority: 'high',
        isRead: false,
        createdAt: now,
      });

      return {
        alreadyConfirmed: false,
        userId: p.userId,
        smsCount: addedSms,
        amount: Number(p.amount || 0),
        packageName: p.packageName || `${addedSms}টি SMS`,
        nextBal,
      };
    });

    if (!txResult) {
      return {
        success: false,
        status: 'failed',
        message: 'এসএমএস অর্ডার রেকর্ড খুঁজে পাওয়া যায়নি।',
      };
    }

    if (!txResult.alreadyConfirmed) {
      realtimeEvents.broadcastToUser(txResult.userId, 'sms_purchase_confirmed', {
        purchaseId,
        smsCount: txResult.smsCount,
        smsBalance: txResult.nextBal,
        amount: txResult.amount,
      });
      realtimeEvents.broadcastToUser(txResult.userId, 'sms_balance_updated', {
        smsBalance: txResult.nextBal,
        addedSms: txResult.smsCount,
        purchaseId,
        status: 'confirmed',
      });
    }

    return {
      success: true,
      status: 'approved',
      message: `✅ ${txResult.smsCount}টি SMS সফলভাবে অ্যাকাউন্টে যুক্ত হয়েছে!`,
      trxId,
      amount: txResult.amount,
      planName: txResult.packageName,
      isSms: true,
      smsCount: txResult.smsCount,
    };
  }
}
