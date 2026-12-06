import crypto from 'crypto';
import { firestore, col, COLLECTIONS, getSystemConfig, setSystemConfig } from '../db';
import { validateSafeExternalUrl } from '../utils/urlGuard';

export interface SmsGatewaySettings {
  provider: 'bulksmsbd' | 'alphasms' | 'greenweb' | 'custom';
  apiKey: string;
  senderId: string;
  username?: string;
  customUrl?: string;
  isEnabled: boolean;
}

const DEFAULT_SMS_SETTINGS: SmsGatewaySettings = {
  provider: (process.env.SMS_PROVIDER as any) || 'bulksmsbd',
  apiKey:
    process.env.BULKSMSBD_API_KEY ||
    process.env.SMS_API_KEY ||
    process.env.ALPHASMS_API_KEY ||
    process.env.GREENWEB_SMS_TOKEN ||
    'NOhILJCtx0DZJWCRBODB',
  senderId: process.env.SMS_SENDER_ID || '8809648910696',
  username: process.env.SMS_USERNAME || '',
  customUrl: process.env.SMS_GATEWAY_URL || '',
  isEnabled: true,
};

/**
 * Normalize Bangladeshi & English/Bengali digits phone numbers
 */
export function normalizeBanglaDigits(input: string): string {
  if (!input) return '';
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  let res = String(input);
  for (let i = 0; i < 10; i++) {
    res = res.replace(new RegExp(bn[i], 'g'), String(i));
  }
  return res;
}

export function normalizePhone(rawPhone: string): string {
  if (!rawPhone) return '';
  let digits = normalizeBanglaDigits(rawPhone).replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length === 13) {
    digits = digits.slice(2);
  } else if (digits.startsWith('880') && digits.length === 14) {
    digits = digits.slice(3);
  } else if (digits.length === 10 && digits.startsWith('1')) {
    digits = '0' + digits;
  }
  return digits;
}

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export async function getServerPublicIp(): Promise<string> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch('https://api.ipify.org?format=json', { signal: controller.signal });
    clearTimeout(timer);
    if (resp.ok) {
      const json: any = await resp.json();
      if (json?.ip) return json.ip;
    }
  } catch {
    // ignore
  }
  return 'N/A';
}

export async function getSuperAdminNotificationPhone(): Promise<string> {
  try {
    const [adminSnap, secCfg] = await Promise.all([
      col(COLLECTIONS.USERS).doc('usr_super_admin').get(),
      getSystemConfig<any>('super_admin_security'),
    ]);
    const row = adminSnap.exists ? adminSnap.data() || {} : {};
    const phone = normalizePhone(
      String(row.phone || secCfg?.phone || process.env.SUPER_ADMIN_PHONE || '01306908115')
    );
    if (phone && phone.length >= 11) {
      return phone;
    }
  } catch (err: any) {
    console.warn('⚠️ Failed to resolve Super Admin notification phone:', err?.message || err);
  }
  return normalizePhone(process.env.SUPER_ADMIN_PHONE || '01306908115') || '01306908115';
}

export async function getSmsGatewaySettings(): Promise<SmsGatewaySettings> {
  const stored = await getSystemConfig<Partial<SmsGatewaySettings>>('system_sms_gateway');
  if (stored && typeof stored === 'object') {
    return {
      ...DEFAULT_SMS_SETTINGS,
      ...stored,
      isEnabled: stored.isEnabled !== undefined ? Boolean(stored.isEnabled) : DEFAULT_SMS_SETTINGS.isEnabled,
    };
  }
  return { ...DEFAULT_SMS_SETTINGS };
}

export async function saveSmsGatewaySettings(settings: SmsGatewaySettings, updatedBy = 'super_admin'): Promise<void> {
  await setSystemConfig(
    'system_sms_gateway',
    { ...settings, migratedBulksms20261206: true },
    updatedBy
  );
}

export async function getSmsGatewayBalance(): Promise<{
  success: boolean;
  balance?: string | number;
  raw?: any;
  error?: string;
}> {
  const settings = await getSmsGatewaySettings();
  if (!settings.apiKey) {
    return { success: false, error: 'API Key অনুপস্থিত' };
  }
  if (settings.provider !== 'bulksmsbd') {
    return { success: false, error: 'শুধুমাত্র BulkSMSBD ব্যালেন্স চেক সাপোর্টেড' };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const params = new URLSearchParams({ api_key: settings.apiKey });
    const resp = await fetch(`https://bulksmsbd.net/api/getBalanceApi?${params.toString()}`, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = await resp.text();
    let parsed: any = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw text
    }
    const bal = parsed?.balance ?? parsed?.data?.balance ?? parsed?.Balance;
    if (resp.ok && bal !== undefined && bal !== null) {
      return { success: true, balance: bal, raw: parsed };
    }
    return { success: false, raw: parsed, error: parsed?.error_message || 'ব্যালেন্স পাওয়া যায়নি' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'গেটওয়ে সংযোগ ব্যর্থ হয়েছে' };
  }
}

/**
 * Send live SMS via configured Bangladesh SMS Gateway
 */
export async function sendSmsNotification(
  rawPhone: string,
  message: string
): Promise<{ success: boolean; isSimulated: boolean; message?: string; error?: string; gatewayResponse?: any }> {
  const phone = normalizePhone(rawPhone);
  if (!phone || phone.length < 11) {
    return { success: false, isSimulated: true, error: 'অবৈধ মোবাইল নম্বর', message: 'অবৈধ মোবাইল নম্বর' };
  }

  const settings = await getSmsGatewaySettings();
  if (!settings.isEnabled || !settings.apiKey) {
    return {
      success: false,
      isSimulated: true,
      message: 'SMS Gateway নিষ্ক্রিয় বা API Key অনুপস্থিত',
      error: 'SMS Gateway নিষ্ক্রিয় বা API Key অনুপস্থিত',
    };
  }

  const target88 = phone.startsWith('88') ? phone : `88${phone}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    let resp: Response;

    if (settings.provider === 'alphasms') {
      resp = await fetch('https://api.sms.net.bd/sendsms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: settings.apiKey,
          msg: message,
          to: target88,
          sender_id: settings.senderId || undefined,
        }),
        signal: controller.signal,
      });
    } else if (settings.provider === 'greenweb') {
      const params = new URLSearchParams({
        token: settings.apiKey,
        to: target88,
        message,
      });
      resp = await fetch(`https://api.greenweb.com.bd/api.php?${params.toString()}`, {
        method: 'GET',
        signal: controller.signal,
      });
    } else if (settings.provider === 'custom' && settings.customUrl) {
      validateSafeExternalUrl(settings.customUrl);
      const url = settings.customUrl
        .replace('{api_key}', encodeURIComponent(settings.apiKey))
        .replace('{sender_id}', encodeURIComponent(settings.senderId || ''))
        .replace('{phone}', encodeURIComponent(target88))
        .replace('{message}', encodeURIComponent(message));
      validateSafeExternalUrl(url);
      resp = await fetch(url, { method: 'GET', signal: controller.signal });
    } else {
      // Default: BulkSMSBD
      const params = new URLSearchParams({
        api_key: settings.apiKey,
        type: 'text',
        number: target88,
        senderid: settings.senderId || '8809648910696',
        message,
      });
      resp = await fetch(`https://bulksmsbd.net/api/smsapi?${params.toString()}`, {
        method: 'GET',
        signal: controller.signal,
      });
    }

    clearTimeout(timer);
    const text = await resp.text();
    let parsed: any = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep string
    }

    const rawCode = parsed?.response_code ?? parsed?.error ?? parsed?.status_code;
    const numCode = rawCode !== undefined && rawCode !== null && rawCode !== '' ? Number(rawCode) : NaN;
    const lowerText = String(text).toLowerCase();
    const hasErrorField =
      Boolean(parsed?.error_message) ||
      (typeof parsed?.error === 'number' && parsed.error !== 0) ||
      (typeof parsed?.error === 'string' && parsed.error !== '' && parsed.error !== '0');

    const isGatewaySuccess =
      resp.ok &&
      !hasErrorField &&
      (numCode === 202 ||
        numCode === 200 ||
        parsed?.error === 0 ||
        (Number.isNaN(numCode) &&
          (lowerText.startsWith('ok') || lowerText.includes('sms submitted') || lowerText.includes('success'))));

    if (isGatewaySuccess) {
      return {
        success: true,
        isSimulated: false,
        message: '✅ গ্রাহকের মোবাইলে সফলভাবে এসএমএস পাঠানো হয়েছে!',
        gatewayResponse: parsed,
      };
    }

    return {
      success: false,
      isSimulated: false,
      gatewayResponse: parsed,
      message: parsed?.error_message || parsed?.msg || 'এসএমএস পাঠাতে ব্যর্থ হয়েছে',
      error: parsed?.error_message || parsed?.msg || `SMS Gateway error (status ${resp.status}, code ${rawCode ?? 'unknown'})`,
    };
  } catch (err: any) {
    console.warn('⚠️ SMS Gateway dispatch warning:', err?.message || err);
    return {
      success: false,
      isSimulated: true,
      message: err?.message || 'SMS Gateway সংযোগ ব্যর্থ হয়েছে',
      error: err?.message || 'SMS Gateway সংযোগ ব্যর্থ হয়েছে',
    };
  }
}

/**
 * Deduct SMS balance atomically in Firestore and write an sms_logs entry
 */
export async function deductUserSmsBalanceAndLog(
  userId: string,
  options: {
    customerName?: string;
    customerPhone: string;
    message: string;
    smsType?: string;
    costSms?: number;
    status?: string;
  }
): Promise<{ remainingBalance: number; logId: string }> {
  const cost = Math.max(1, options.costSms || 1);
  const now = Date.now();
  const logId = `sms_${now}_${Math.random().toString(36).substring(2, 7)}`;

  const userRef = col(COLLECTIONS.USERS).doc(userId);
  const logRef = col(COLLECTIONS.SMS_LOGS).doc(logId);

  const remainingBalance = await firestore.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    const currentBalance = userSnap.exists ? Number(userSnap.data()?.smsBalance ?? 0) : 0;

    if (currentBalance < cost) {
      throw new Error('আপনার এসএমএস ব্যালেন্স পর্যাপ্ত নয়। অনুগ্রহ করে নতুন SMS প্যাকেজ ক্রয় করুন।');
    }

    const nextBalance = currentBalance - cost;
    tx.update(userRef, {
      smsBalance: nextBalance,
      lastActiveAt: now,
    });

    tx.set(logRef, {
      id: logId,
      userId,
      customerName: options.customerName || 'গ্রাহক',
      customerPhone: options.customerPhone,
      message: options.message,
      smsType: options.smsType || 'tagada',
      status: options.status || 'sent',
      costSms: cost,
      createdAt: now,
    });

    return nextBalance;
  });

  return { remainingBalance, logId };
}
