import { getSystemConfig } from '../db';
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

  static async createCheckout(_params: any): Promise<never> {
    throw new Error('লাইভ/অটোমেটিক পেমেন্ট গেটওয়ে বন্ধ করা হয়েছে। ম্যানুয়াল পেমেন্ট ব্যবহার করুন।');
  }

  static async verifyAndActivatePayment(
    _invoiceId: string,
    _options?: { expectedPaymentId?: string; expectedUserId?: string }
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
    return {
      success: false,
      status: 'failed',
      message: 'অটোমেটিক পেমেন্ট গেটওয়ে বন্ধ রয়েছে। সুপার অ্যাডমিন ম্যানুয়াল যাচাইয়ের পর SMS ব্যালেন্স যোগ হবে।',
    };
  }
}
