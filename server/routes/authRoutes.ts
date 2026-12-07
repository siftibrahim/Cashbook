import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import {
  COLLECTIONS,
  FieldValue,
  col,
  docToObject,
  stripSensitiveUserFields,
  sanitizeAutoEmail,
  getSystemConfig,
  deleteDocsByQuery,
} from '../db';
import { generateToken, AuthenticatedRequest, authenticateUser, SUPER_ADMIN_EMAILS } from '../authMiddleware';
import {
  sendSmsNotification,
  getSuperAdminNotificationPhone,
  normalizePhone,
  generateOtp,
  normalizeBanglaDigits,
} from '../services/smsService';
import { SubscriptionEngine } from '../services/subscriptionEngine';
import { getPlatformConfig } from '../services/platformConfigService';
import { isSandboxAccountId, isSandboxAccountRecord } from '../services/superAdminSandboxService';

const router = Router();

/**
 * Universal password & PIN comparator:
 * - Checks bcrypt hashes with raw input, English digits, and Bengali digits
 * - Checks SHA-256 salted hashes (matching securityService.ts)
 * - Checks legacy plain-text entries
 */
async function compareAnyPasswordFormat(candidatePlain: string, storedHashOrPlain: string): Promise<boolean> {
  if (!candidatePlain || !storedHashOrPlain) return false;

  const raw = candidatePlain.trim();
  const en = normalizeBanglaDigits(raw);
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const bn = en.replace(/[0-9]/g, (d) => bnDigits[parseInt(d, 10)]);

  const variants = Array.from(new Set([raw, en, bn]));

  if (storedHashOrPlain.startsWith('$2a$') || storedHashOrPlain.startsWith('$2b$') || storedHashOrPlain.startsWith('$2y$')) {
    for (const v of variants) {
      try {
        if (await bcrypt.compare(v, storedHashOrPlain)) {
          return true;
        }
      } catch {}
    }
    return false;
  }

  const SALT = 'khata_app_secure_salt_2026_';
  for (const v of variants) {
    const sha = crypto.createHash('sha256').update(SALT + v).digest('hex');
    if (sha === storedHashOrPlain) {
      return true;
    }
  }

  for (const v of variants) {
    if (storedHashOrPlain === v) {
      return true;
    }
  }

  return false;
}

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@twing.com';
const DEFAULT_ADMIN_EMAIL = ADMIN_EMAIL;

const authRateLimitMap = new Map<string, { count: number; firstAttempt: number; lockedUntil?: number }>();

function checkRateLimit(
  key: string,
  maxAttempts: number = 15,
  windowMs: number = 15 * 60 * 1000
): { isBlocked: boolean; remainingAttempts: number; retryAfterSec: number } {
  const now = Date.now();

  if (authRateLimitMap.size > 500) {
    for (const [k, rec] of authRateLimitMap.entries()) {
      if (now - rec.firstAttempt > windowMs && (!rec.lockedUntil || rec.lockedUntil <= now)) {
        authRateLimitMap.delete(k);
      }
    }
  }

  const record = authRateLimitMap.get(key);

  if (!record) {
    authRateLimitMap.set(key, { count: 1, firstAttempt: now });
    return { isBlocked: false, remainingAttempts: maxAttempts - 1, retryAfterSec: 0 };
  }

  if (record.lockedUntil && record.lockedUntil > now) {
    return {
      isBlocked: true,
      remainingAttempts: 0,
      retryAfterSec: Math.ceil((record.lockedUntil - now) / 1000),
    };
  }

  if (now - record.firstAttempt > windowMs) {
    authRateLimitMap.set(key, { count: 1, firstAttempt: now });
    return { isBlocked: false, remainingAttempts: maxAttempts - 1, retryAfterSec: 0 };
  }

  record.count += 1;
  if (record.count > maxAttempts) {
    record.lockedUntil = now + windowMs;
    return {
      isBlocked: true,
      remainingAttempts: 0,
      retryAfterSec: Math.ceil(windowMs / 1000),
    };
  }

  return { isBlocked: false, remainingAttempts: maxAttempts - record.count, retryAfterSec: 0 };
}

function safeCompareOtp(candidate: string, expected: string): boolean {
  const a = Buffer.from(String(candidate || '').trim(), 'utf8');
  const b = Buffer.from(String(expected || '').trim(), 'utf8');
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isRateLimited(
  key: string,
  maxAttempts: number = 10,
  windowMs: number = 15 * 60 * 1000
): { isBlocked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const record = authRateLimitMap.get(key);
  if (!record) return { isBlocked: false, retryAfterSec: 0 };
  if (record.lockedUntil && record.lockedUntil > now) {
    return { isBlocked: true, retryAfterSec: Math.ceil((record.lockedUntil - now) / 1000) };
  }
  if (now - record.firstAttempt > windowMs) {
    authRateLimitMap.delete(key);
    return { isBlocked: false, retryAfterSec: 0 };
  }
  if (record.count >= maxAttempts) {
    record.lockedUntil = now + windowMs;
    return { isBlocked: true, retryAfterSec: Math.ceil(windowMs / 1000) };
  }
  return { isBlocked: false, retryAfterSec: 0 };
}

function recordRateFailure(
  key: string,
  maxAttempts: number = 10,
  windowMs: number = 15 * 60 * 1000
): { isBlocked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const record = authRateLimitMap.get(key);
  if (!record || now - record.firstAttempt > windowMs) {
    authRateLimitMap.set(key, { count: 1, firstAttempt: now });
    return { isBlocked: false, retryAfterSec: 0 };
  }
  record.count += 1;
  if (record.count >= maxAttempts) {
    record.lockedUntil = now + windowMs;
    return { isBlocked: true, retryAfterSec: Math.ceil(windowMs / 1000) };
  }
  return { isBlocked: false, retryAfterSec: 0 };
}

function clearRateLimit(key: string) {
  authRateLimitMap.delete(key);
}

async function getDynamicSuperAdminConfig(): Promise<{ phone: string; email: string; name: string }> {
  const [adminSnap, secCfg] = await Promise.all([
    col(COLLECTIONS.USERS).doc('usr_super_admin').get(),
    getSystemConfig<any>('super_admin_security'),
  ]);
  const row = adminSnap.exists ? adminSnap.data() || {} : {};
  const phone = normalizePhone(String(row.phone || secCfg?.phone || '01306908115')) || '01306908115';
  const email = String(row.email || secCfg?.email || DEFAULT_ADMIN_EMAIL || 'siftraihan@gmail.com')
    .trim()
    .toLowerCase();
  const name = String(row.name || secCfg?.name || 'সুপার অ্যাডমিন').trim();
  return { phone, email, name };
}

function isDynamicSuperAdminIdentifier(identifier: string, saCfg?: { phone: string; email: string }): boolean {
  if (isSuperAdminIdentifierOrPhone(identifier)) return true;
  if (!identifier || !saCfg) return false;
  const raw = identifier.trim().toLowerCase();
  const digits = normalizePhone(raw);
  const clean10 = digits.length >= 10 ? digits.slice(-10) : '';
  if (saCfg.email && raw === saCfg.email.toLowerCase()) return true;
  if (saCfg.phone && (digits === saCfg.phone || (clean10 && saCfg.phone.endsWith(clean10)))) return true;
  return false;
}

function mergeDocsById(snaps: FirebaseFirestore.QuerySnapshot[]): any[] {
  const map = new Map<string, any>();
  for (const snap of snaps) {
    for (const d of snap.docs) {
      const obj = docToObject(d);
      if (obj && obj.id) map.set(obj.id, obj);
    }
  }
  return Array.from(map.values());
}

function normalizeAllowedBusinessType(raw?: any): string {
  const v = String(raw || '').trim().toLowerCase();
  if (
    v === 'shopping_mall' ||
    v === 'mall' ||
    v === 'super_shop' ||
    v === 'supershop' ||
    v === 'departmental' ||
    v === 'fashion' ||
    v.includes('শপিং মল') ||
    v.includes('সুপারশপ') ||
    v.includes('সুপার শপ') ||
    v.includes('ডিপার্টমেন্টাল') ||
    v.includes('শো-রুম') ||
    v.includes('শোরুম')
  ) {
    return 'shopping_mall';
  }
  if (
    v === 'garments_worker' ||
    v === 'garments' ||
    v === 'overtime' ||
    v.includes('গার্মেন্টস') ||
    v.includes('ওভারটাইম') ||
    v.includes('শ্রমিক') ||
    v.includes('হাজিরা')
  ) {
    return 'garments_worker';
  }
  if (v === 'pharmacy' || v.includes('ফার্মেসি') || v.includes('ওষুধ') || v.includes('মেডিকেল')) {
    return 'pharmacy';
  }
  if (
    v === 'hardware' ||
    v.includes('হার্ডওয়্যার') ||
    v.includes('হার্ডওয়্যার') ||
    v.includes('ইলেকট্রিক') ||
    v.includes('ইলেকট্রনিক্স') ||
    v.includes('স্যানিটারি')
  ) {
    return 'hardware';
  }
  if (
    v === 'ngo_somity' ||
    v === 'ngo' ||
    v === 'somity' ||
    v.includes('এনজিও') ||
    v.includes('সমিতি') ||
    v.includes('কিস্তি') ||
    v.includes('মাইক্রোফাইন্যান্স')
  ) {
    return 'ngo_somity';
  }
  if (
    v === 'dealer' ||
    v.includes('ডিলার') ||
    v.includes('পাইকারি') ||
    v.includes('হোলসেল') ||
    v.includes('ডিস্ট্রিবিউশন')
  ) {
    return 'dealer';
  }
  return 'grocery';
}

function toBanglaDigits(str: string): string {
  const bn = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(str || '').replace(/[0-9]/g, (d) => bn[parseInt(d, 10)] ?? d);
}

async function queryUserCandidates(params: {
  rawIdentifier?: string;
  cleanEmail?: string;
  cleanPhone?: string;
  clean10?: string;
  phoneDerivedEmail?: string;
}): Promise<any[]> {
  const { rawIdentifier = '', cleanEmail = '', cleanPhone = '', clean10 = '', phoneDerivedEmail = '' } = params;
  const phoneVariants = Array.from(
    new Set(
      [
        cleanPhone,
        cleanPhone ? toBanglaDigits(cleanPhone) : '',
        rawIdentifier.trim(),
        clean10,
        clean10 ? `0${clean10}` : '',
        cleanPhone ? `88${cleanPhone}` : '',
        cleanPhone ? `+88${cleanPhone}` : '',
        clean10 ? `880${clean10}` : '',
        clean10 ? `+880${clean10}` : '',
      ].filter((v) => v && v.length >= 6)
    )
  ).slice(0, 10);

  const emailVariants = Array.from(new Set([cleanEmail, phoneDerivedEmail].filter(Boolean))).slice(0, 10);
  const queries: Promise<FirebaseFirestore.QuerySnapshot>[] = [];

  if (phoneVariants.length === 1) {
    queries.push(col(COLLECTIONS.USERS).where('phone', '==', phoneVariants[0]).get());
  } else if (phoneVariants.length > 1) {
    queries.push(col(COLLECTIONS.USERS).where('phone', 'in', phoneVariants).get());
  }

  if (emailVariants.length === 1) {
    queries.push(col(COLLECTIONS.USERS).where('email', '==', emailVariants[0]).get());
  } else if (emailVariants.length > 1) {
    queries.push(col(COLLECTIONS.USERS).where('email', 'in', emailVariants).get());
  }

  const trimmedRaw = rawIdentifier.trim();
  if (trimmedRaw.length > 2 && !trimmedRaw.includes('@') && !cleanPhone) {
    queries.push(col(COLLECTIONS.USERS).where('name', '==', trimmedRaw).limit(5).get());
  }

  const results = await Promise.all(queries);
  const merged = mergeDocsById(results);

  if (trimmedRaw && !trimmedRaw.includes('/') && trimmedRaw.length <= 64) {
    const byId = await col(COLLECTIONS.USERS).doc(trimmedRaw).get();
    if (byId.exists) {
      const obj = docToObject(byId);
      if (obj && !merged.some((u) => u.id === obj.id)) merged.push(obj);
    }
  }

  return merged;
}

async function queryStaffCandidates(params: {
  cleanEmail?: string;
  cleanPhone?: string;
  rawIdentifier?: string;
}): Promise<any[]> {
  const { cleanEmail = '', cleanPhone = '', rawIdentifier = '' } = params;
  const phoneVariants = Array.from(
    new Set(
      [
        cleanPhone,
        rawIdentifier.trim(),
        cleanPhone ? `88${cleanPhone}` : '',
        cleanPhone ? `+88${cleanPhone}` : '',
      ].filter((v) => v && v.length >= 6)
    )
  ).slice(0, 10);

  const queries: Promise<FirebaseFirestore.QuerySnapshot>[] = [];
  if (phoneVariants.length === 1) {
    queries.push(col(COLLECTIONS.STAFF).where('phone', '==', phoneVariants[0]).get());
  } else if (phoneVariants.length > 1) {
    queries.push(col(COLLECTIONS.STAFF).where('phone', 'in', phoneVariants).get());
  }
  if (cleanEmail) {
    queries.push(col(COLLECTIONS.STAFF).where('email', '==', cleanEmail).get());
  }

  const results = await Promise.all(queries);
  const merged = mergeDocsById(results);

  const trimmedRaw = rawIdentifier.trim();
  if (trimmedRaw && !trimmedRaw.includes('/') && trimmedRaw.length <= 64) {
    const byId = await col(COLLECTIONS.STAFF).doc(trimmedRaw).get();
    if (byId.exists) {
      const obj = docToObject(byId);
      if (obj && !merged.some((s) => s.id === obj.id)) merged.push(obj);
    }
  }

  return merged;
}

async function queryOtpCandidates(params: {
  cleanPhone: string;
  rawTarget: string;
  isSuperAdmin: boolean;
}): Promise<any[]> {
  const { cleanPhone, rawTarget, isSuperAdmin } = params;
  const phoneVariants = Array.from(
    new Set(
      [
        cleanPhone,
        rawTarget.trim(),
        isSuperAdmin ? '01306908115' : '',
        cleanPhone ? `88${cleanPhone}` : '',
        cleanPhone ? `+88${cleanPhone}` : '',
      ].filter(Boolean)
    )
  ).slice(0, 10);

  const queries: Promise<FirebaseFirestore.QuerySnapshot>[] = [];
  if (phoneVariants.length === 1) {
    queries.push(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', phoneVariants[0]).get());
  } else if (phoneVariants.length > 1) {
    queries.push(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', 'in', phoneVariants).get());
  }
  if (isSuperAdmin) {
    queries.push(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin').get());
  }

  const results = await Promise.all(queries);
  return mergeDocsById(results);
}

function matchesUserByIdentifier(u: any, rawIdentifier: string, cleanEmail: string, cleanPhone: string, clean10: string, phoneDerivedEmail: string): boolean {
  const uPhone = normalizePhone(u.phone || '');
  const uEmail = (u.email || '').toLowerCase().trim();
  const uId = u.id || '';
  const uName = (u.name || '').toLowerCase().trim();
  const rawIdLower = rawIdentifier.toLowerCase();
  return (
    (cleanPhone !== '' && uPhone === cleanPhone) ||
    (clean10 !== '' && uPhone.endsWith(clean10)) ||
    (cleanEmail !== '' && uEmail === cleanEmail) ||
    (phoneDerivedEmail !== '' && uEmail === phoneDerivedEmail) ||
    uId === rawIdentifier ||
    (rawIdentifier.length > 2 && uName === rawIdLower)
  );
}

/**
 * Helper to identify if an identifier or phone belongs to Super Admin
 */
export function isSuperAdminIdentifierOrPhone(identifier: string): boolean {
  if (!identifier) return false;
  const raw = identifier.trim().toLowerCase();
  const digits = normalizePhone(raw);
  const clean10 = digits.length >= 10 ? digits.slice(-10) : '';
  const superPhones = ['01306908115', '01619665875'];
  const superEmails = ['siftraihan@gmail.com', 'siftibrahim@gmail.com', 'admin@twing.com', 'admin@gmail.com'];
  const superUsernames = ['admin', 'usr_super_admin', 'superadmin'];

  if (superUsernames.includes(raw)) return true;
  if (superEmails.includes(raw)) return true;
  if (superPhones.includes(digits) || superPhones.includes(raw)) return true;
  if (clean10 && superPhones.some((p) => p.slice(-10) === clean10)) return true;
  return false;
}

/**
 * 0. Send Registration Mobile SMS OTP
 */
router.post('/send-registration-otp', async (req, res) => {
  try {
    const platformCfg = await getPlatformConfig();
    if (!platformCfg.registrationEnabled) {
      return res.status(403).json({
        error: '⚠️ অ্যাডমিন কর্তৃক নতুন অ্যাকাউন্ট রেজিস্ট্রেশন সাময়িকভাবে বন্ধ রাখা হয়েছে।',
      });
    }

    const { shopName, phone, businessType } = req.body;
    if (businessType) {
      const catId = normalizeAllowedBusinessType(businessType);
      const catCfg = platformCfg.categories[catId];
      if (catCfg && (!catCfg.isEnabled || !catCfg.allowSignup)) {
        return res.status(403).json({
          error: `⚠️ "${catCfg.labelBn}" ক্যাটাগরিতে নতুন রেজিস্ট্রেশন এই মুহূর্তে বন্ধ রয়েছে।`,
        });
      }
    }
    const rawPhone = (phone || '').trim();
    const cleanShop = (shopName || '').trim();

    if (!cleanShop) {
      return res.status(400).json({ error: 'প্রতিষ্ঠান / কারখানা / দোকানের নাম আবশ্যক' });
    }
    if (!rawPhone) {
      return res.status(400).json({ error: '১১-সংখ্যার মোবাইল নম্বর আবশ্যক' });
    }

    const cleanPhone = normalizePhone(rawPhone);
    if (!cleanPhone || cleanPhone.length !== 11 || !cleanPhone.startsWith('01')) {
      return res.status(400).json({
        error: '❌ অনুগ্রহ করে ১১-সংখ্যার সঠিক বাংলাদেশি মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX)',
      });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    if (isDynamicSuperAdminIdentifier(cleanPhone, saCfg)) {
      return res.status(400).json({
        error: '❌ এই নম্বরটি সুপার অ্যাডমিন অ্যাকাউন্ট হিসেবে সংরক্ষিত। সুপার অ্যাডমিন প্যানেল থেকে লগইন করুন।',
      });
    }

    const rateKey = `reg_otp_${cleanPhone}_${req.ip}`;
    const rateLimit = checkRateLimit(rateKey, 4, 10 * 60 * 1000);
    if (rateLimit.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত OTP অনুরোধের কারণে সাময়িক বিরতি দেওয়া হয়েছে। দয়া করে ${Math.ceil(rateLimit.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const legacyDerivedEmail = `${cleanPhone}@twing.com`;
    const clean10 = cleanPhone.slice(-10);
    const candidateUsers = await queryUserCandidates({
      rawIdentifier: rawPhone,
      cleanEmail: legacyDerivedEmail,
      cleanPhone,
      clean10,
      phoneDerivedEmail: legacyDerivedEmail,
    });
    const exists = candidateUsers.find((u) => {
      const uPhone = normalizePhone(u.phone || '');
      const uEmail = (u.email || '').toLowerCase().trim();
      return uPhone === cleanPhone || (clean10 && uPhone.endsWith(clean10)) || uEmail === legacyDerivedEmail;
    });

    if (exists) {
      return res.status(400).json({
        error: `❌ "${cleanPhone}" নম্বরটি দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট খোলা রয়েছে। একটি মোবাইল নম্বর দিয়ে দ্বিতীয়বার অ্যাকাউন্ট খোলা যাবে না — অনুগ্রহ করে লগইন করুন।`,
      });
    }

    const otpCode = generateOtp();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const sessionToken = 'reg_sess_' + now.toString(36) + crypto.randomBytes(4).toString('hex');

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', cleanPhone));
    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'reg_' + cleanPhone));
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(sessionToken).set({
      id: sessionToken,
      phone: cleanPhone,
      userId: 'reg_' + cleanPhone,
      purpose: 'registration',
      otp: otpCode,
      expiresAt,
      verified: false,
      attempts: 0,
      maxAttempts: 5,
      createdAt: now,
    });

    const smsText = `Your Twing Hisabi verification OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
    const smsRes = await sendSmsNotification(cleanPhone, smsText);
    if (!smsRes.success || smsRes.isSimulated) {
      await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(sessionToken).delete().catch(() => {});
      return res.status(503).json({
        error: '⚠️ আপনার মোবাইল নম্বরে SMS OTP পাঠানো সম্ভব হয়নি। SMS গেটওয়ে সংযোগ পরীক্ষা করে পুনরায় চেষ্টা করুন।',
      });
    }

    const maskedPhone = cleanPhone.substring(0, 3) + '****' + cleanPhone.substring(cleanPhone.length - 4);

    return res.json({
      success: true,
      message: `✅ আপনার মোবাইল নম্বরে (${maskedPhone}) ৬-সংখ্যার ভেরিফিকেশন কোড পাঠানো হয়েছে!`,
      phone: cleanPhone,
      maskedPhone,
      sessionToken,
      expiresInSeconds: 900,
    });
  } catch (err: any) {
    console.error('Send Registration OTP Error:', err);
    return res.status(500).json({ error: err.message || 'OTP পাঠাতে সমস্যা হয়েছে' });
  }
});

router.post('/check-registration-phone', async (req, res) => {
  try {
    const rawPhone = String(req.body?.phone || '').trim();
    const cleanPhone = normalizePhone(rawPhone);
    if (!cleanPhone || cleanPhone.length !== 11 || !cleanPhone.startsWith('01')) {
      return res.json({ available: false, invalid: true });
    }
    const saCfg = await getDynamicSuperAdminConfig();
    if (isDynamicSuperAdminIdentifier(cleanPhone, saCfg)) {
      return res.json({
        available: false,
        message: '❌ এই নম্বরটি সংরক্ষিত। একটি নম্বর দিয়ে দ্বিতীয়বার অ্যাকাউন্ট খোলা যাবে না।',
      });
    }
    const clean10 = cleanPhone.slice(-10);
    const legacyDerivedEmail = `${cleanPhone}@twing.com`;
    const candidateUsers = await queryUserCandidates({
      rawIdentifier: rawPhone,
      cleanEmail: legacyDerivedEmail,
      cleanPhone,
      clean10,
      phoneDerivedEmail: legacyDerivedEmail,
    });
    const exists = candidateUsers.find((u) => {
      const uPhone = normalizePhone(u.phone || '');
      const uEmail = (u.email || '').toLowerCase().trim();
      return uPhone === cleanPhone || (clean10 && uPhone.endsWith(clean10)) || uEmail === legacyDerivedEmail;
    });
    if (exists) {
      return res.json({
        available: false,
        message: `❌ "${cleanPhone}" নম্বর দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট খোলা রয়েছে। একটি নম্বর দিয়ে দ্বিতীয়বার অ্যাকাউন্ট করা যাবে না — অনুগ্রহ করে লগইন করুন।`,
      });
    }
    return res.json({ available: true });
  } catch {
    return res.json({ available: true });
  }
});

/**
 * 1. User Registration (New Account with 11-digit Mobile, PIN & OTP Verification)
 */
router.post('/register', async (req, res) => {
  try {
    const platformCfg = await getPlatformConfig();
    if (!platformCfg.registrationEnabled) {
      return res.status(403).json({
        error: '⚠️ অ্যাডমিন কর্তৃক নতুন অ্যাকাউন্ট রেজিস্ট্রেশন সাময়িকভাবে বন্ধ রাখা হয়েছে।',
      });
    }

    const { name, shopName, phone, email, password, pin, otp, sessionToken, businessType, address } = req.body;
    const requestedCatId = normalizeAllowedBusinessType(businessType);
    const requestedCatCfg = platformCfg.categories[requestedCatId];
    if (requestedCatCfg && (!requestedCatCfg.isEnabled || !requestedCatCfg.allowSignup)) {
      return res.status(403).json({
        error: `⚠️ "${requestedCatCfg.labelBn}" ক্যাটাগরিতে নতুন রেজিস্ট্রেশন এই মুহূর্তে বন্ধ রয়েছে।`,
      });
    }
    const rawPass = (password || pin || '').trim();
    const rawPhone = (phone || '').trim();
    const rawShop = (shopName || '').trim();
    const rawName = (name || '').trim();
    const isGarmentsCat = requestedCatId === 'garments_worker';

    if (isGarmentsCat && !rawName && !rawShop) {
      return res.status(400).json({ error: 'আপনার নাম (কর্মীর পূর্ণ নাম) আবশ্যক' });
    }
    if (!isGarmentsCat && !rawShop) {
      return res.status(400).json({ error: 'প্রতিষ্ঠান / দোকানের নাম আবশ্যক' });
    }

    const cleanName = (rawName || rawShop || 'ব্যবহারকারী').trim();
    const cleanShop = isGarmentsCat
      ? rawShop || `${cleanName}-এর ওভারটাইম খাতা`
      : rawShop;

    if (!rawPhone) {
      return res.status(400).json({ error: '১১-সংখ্যার মোবাইল নম্বর আবশ্যক' });
    }

    const cleanPhone = normalizePhone(rawPhone);
    if (!cleanPhone || cleanPhone.length !== 11 || !cleanPhone.startsWith('01')) {
      return res.status(400).json({
        error: '❌ অনুগ্রহ করে ১১-সংখ্যার সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)',
      });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    if (isDynamicSuperAdminIdentifier(cleanPhone, saCfg) || (email && isDynamicSuperAdminIdentifier(String(email), saCfg))) {
      return res.status(400).json({
        error: '❌ এই তথ্যটি সুপার অ্যাডমিন অ্যাকাউন্ট হিসেবে সংরক্ষিত।',
      });
    }

    if (!rawPass || rawPass.length < 4) {
      return res.status(400).json({ error: 'গোপন পিন বা পাসওয়ার্ড ন্যূনতম ৪ সংখ্যার হতে হবে' });
    }

    const cleanOtp = normalizeBanglaDigits((otp || '').trim());
    const cleanSessionToken = String(sessionToken || '').trim();
    if (!/^\d{6}$/.test(cleanOtp) || !cleanSessionToken) {
      return res.status(400).json({
        error: '❌ মোবাইল নম্বর ভেরিফিকেশনের জন্য SMS-এ প্রাপ্ত ৬-সংখ্যার OTP কোড আবশ্যক।',
      });
    }

    const now = Date.now();
    const otpRef = col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(cleanSessionToken);
    const otpSnap = await otpRef.get();
    if (!otpSnap.exists) {
      return res.status(400).json({
        error: '❌ ভুল অথবা মেয়াদোত্তীর্ণ ওটিপি সেশন! অনুগ্রহ করে পুনরায় OTP পাঠান।',
      });
    }

    const otpDoc = docToObject(otpSnap)!;
    const otpAttempts = Number(otpDoc.attempts || 0);
    if (
      otpDoc.purpose !== 'registration' ||
      otpDoc.phone !== cleanPhone ||
      otpDoc.verified === true ||
      Number(otpDoc.expiresAt || 0) <= now
    ) {
      return res.status(400).json({
        error: '❌ ওটিপি কোডের মেয়াদ শেষ হয়েছে অথবা নম্বর মেলেনি। পুনরায় OTP পাঠান।',
      });
    }
    if (otpAttempts >= Number(otpDoc.maxAttempts || 5)) {
      await otpRef.delete().catch(() => {});
      return res.status(429).json({
        error: '⚠️ অতিরিক্ত ভুল OTP চেষ্টার কারণে এই কোডটি বাতিল করা হয়েছে। অনুগ্রহ করে নতুন OTP পাঠান।',
      });
    }

    if (!safeCompareOtp(cleanOtp, String(otpDoc.otp || ''))) {
      const nextAttempts = otpAttempts + 1;
      if (nextAttempts >= Number(otpDoc.maxAttempts || 5)) {
        await otpRef.delete().catch(() => {});
        return res.status(429).json({
          error: '⚠️ অতিরিক্ত ভুল OTP চেষ্টার কারণে এই কোডটি বাতিল করা হয়েছে। অনুগ্রহ করে নতুন OTP পাঠান।',
        });
      }
      await otpRef.set({ attempts: nextAttempts }, { merge: true });
      return res.status(400).json({
        error: '❌ ভুল ওটিপি কোড! মোবাইলে প্রাপ্ত সঠিক ৬-সংখ্যার কোডটি দিন।',
      });
    }

    const cleanEmail = email && String(email).includes('@') ? sanitizeAutoEmail(email) : '';
    const legacyDerivedEmail = `${cleanPhone}@twing.com`;
    const clean10 = cleanPhone.slice(-10);
    const candidateUsers = await queryUserCandidates({
      rawIdentifier: rawPhone,
      cleanEmail,
      cleanPhone,
      clean10,
      phoneDerivedEmail: legacyDerivedEmail,
    });
    const exists = candidateUsers.find((u) => {
      const uPhone = normalizePhone(u.phone || '');
      const uEmail = (u.email || '').toLowerCase().trim();
      return (
        uPhone === cleanPhone ||
        (clean10 && uPhone.endsWith(clean10)) ||
        uEmail === legacyDerivedEmail ||
        (cleanEmail && uEmail === cleanEmail)
      );
    });
    if (exists) {
      return res.status(400).json({
        error: '❌ এই মোবাইল নম্বর দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট রয়েছে। একটি মোবাইল নম্বর দিয়ে দ্বিতীয়বার অ্যাকাউন্ট খোলা যাবে না — দয়া করে লগইন করুন।',
      });
    }

    await otpRef.delete().catch(() => {});

    const passwordHash = await bcrypt.hash(rawPass, 10);
    const userId = 'usr_' + now.toString(36) + Math.random().toString(36).substring(2, 6);
    const initialPlanName = 'ফ্রি আনলিমিটেড';
    const subscriptionExpiresAt = now + 36500 * 86400000;
    const initialStatus = 'active';

    const resolvedBusinessType = normalizeAllowedBusinessType(businessType);

    const welcomeGiftEnabled = platformCfg.sendWelcomeMessageOnSignup !== false;
    const initialWelcomeSms = welcomeGiftEnabled ? 10 : 0;

    await col(COLLECTIONS.USERS).doc(userId).set({
      id: userId,
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
      phoneVerified: true,
      passwordHash,
      shopName: cleanShop,
      businessType: resolvedBusinessType,
      address: address || 'বাংলাদেশ',
      role: 'user',
      status: 'active',
      subscriptionPlan: initialPlanName,
      subscriptionStatus: initialStatus,
      subscriptionExpiresAt,
      registeredAt: now,
      lastActiveAt: now,
      totalCustomers: 0,
      totalTransactions: 0,
      smsBalance: initialWelcomeSms,
      welcomeBonusSms: initialWelcomeSms,
      isOnlineStoreAllowed: false,
      onlineStoreStatus: 'disabled',
    });

    await col(COLLECTIONS.STORE_PROFILES)
      .doc(userId)
      .set({
        id: userId,
        userId,
        name: cleanShop,
        owner: cleanName,
        phone: cleanPhone,
        address: address || 'বাংলাদেশ',
        businessType: resolvedBusinessType,
        currencySymbol: '৳',
        themeColor: 'teal',
        updatedAt: now,
      })
      .catch(() => {});

    const notifId = 'notif_reg_' + now;
    const isGarmentsWelcome = resolvedBusinessType === 'garments_worker';
    await col(COLLECTIONS.NOTIFICATIONS)
      .doc(notifId)
      .set({
        id: notifId,
        title: welcomeGiftEnabled
          ? '🎉 অভিনন্দন! সুপার অ্যাডমিনের পক্ষ থেকে শুভেচ্ছা ও ১০টি ফ্রি SMS'
          : '🎉 স্বাগতম TWING হিসাবিতে',
        message: welcomeGiftEnabled
          ? isGarmentsWelcome
            ? `অভিনন্দন ${cleanName}! TWING হিসাবি পরিবারে যুক্ত হওয়ায় সুপার অ্যাডমিনের পক্ষ থেকে আন্তরিক শুভেচ্ছা ও ভালোবাসা। আপনার প্রতিদিনের হাজিরা ও ওভারটাইম হিসাব এখন থাকবে নিরাপদ ও নির্ভুল! স্বাগতম উপহার হিসেবে আপনার অ্যাকাউন্টে ১০টি ফ্রি SMS যোগ করা হয়েছে।`
            : `অভিনন্দন ${cleanName}! TWING হিসাবি পরিবারে "${cleanShop}" যুক্ত হওয়ায় সুপার অ্যাডমিনের পক্ষ থেকে আন্তরিক শুভেচ্ছা। আপনার ব্যবসার হিসাব হোক আরও সহজ, দ্রুত ও সমৃদ্ধ! স্বাগতম উপহার হিসেবে আপনার অ্যাকাউন্টে ১০টি ফ্রি SMS যোগ করা হয়েছে।`
          : `স্বাগতম ${cleanName}! TWING হিসাবি অ্যাপে আপনার অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে। প্রয়োজনে ম্যানুয়াল পেমেন্টের মাধ্যমে SMS প্যাকেজ কিনতে পারবেন।`,
        type: 'success',
        target: 'specific',
        targetUserId: userId,
        targetUserName: cleanName,
        priority: welcomeGiftEnabled ? 'high' : 'normal',
        isRead: false,
        createdAt: now,
      })
      .catch(() => {});

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', cleanPhone)).catch(() => {});

    const cleanSmsField = (v: string, maxLen = 32) =>
      String(v || '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, maxLen);

    const safeName = cleanSmsField(cleanName, 30) || 'ইউজার';
    const safeShop = cleanSmsField(cleanShop, 32) || 'প্রতিষ্ঠান';
    const safeRawShop = cleanSmsField(rawShop, 32);

    // Send automatic congratulatory SMS from Super Admin (when switch enabled) + Super Admin signup alert SMS concurrently
    const userWelcomeSms =
      resolvedBusinessType === 'garments_worker'
        ? `অভিনন্দন ${safeName}! Twing হিসাবিতে যুক্ত হওয়ায় সুপার অ্যাডমিনের পক্ষ থেকে আন্তরিক শুভেচ্ছা। আপনার শ্রম ও ওভারটাইম হিসাবের সাথী হয়ে উপহার হিসেবে পেলেন ১০টি ফ্রি SMS!`
        : `অভিনন্দন ${safeName}! Twing হিসাবি পরিবারে "${safeShop}" যুক্ত হওয়ায় সুপার অ্যাডমিনের পক্ষ থেকে শুভেচ্ছা। আপনার ব্যবসার সাফল্য কামনায় উপহার হিসেবে পেলেন ১০টি ফ্রি SMS!`;

    const sendUserWelcomePromise = welcomeGiftEnabled
      ? sendSmsNotification(cleanPhone, userWelcomeSms)
          .then((res) => {
            if (!res.success) {
              console.warn(`⚠️ User welcome SMS failed for ${userId}:`, res.error || res.message);
            }
            return Boolean(res.success);
          })
          .catch((err: any) => {
            console.warn(`⚠️ User welcome SMS error for ${userId}:`, err?.message || err);
            return false;
          })
      : Promise.resolve(false);

    const sendAdminAlertPromise = (async () => {
      if (platformCfg.notifySuperAdminOnSignup === false) return null;
      try {
        const superAdminPhone = saCfg?.phone || (await getSuperAdminNotificationPhone());
        if (!superAdminPhone || superAdminPhone === cleanPhone) return null;

        const categoryLabels: Record<string, string> = {
          grocery: 'মুদি ও রিটেইল',
          pharmacy: 'ফার্মেসি',
          hardware: 'হার্ডওয়্যার',
          dealer: 'ডিলার ও পাইকারি',
          ngo_somity: 'এনজিও ও সমিতি',
          garments_worker: 'গার্মেন্টস কর্মী',
          shopping_mall: 'শপিং মল',
        };
        const categoryLabelBn =
          platformCfg.categories[resolvedBusinessType]?.labelBn ||
          categoryLabels[resolvedBusinessType] ||
          resolvedBusinessType;

        const adminAlertSms =
          resolvedBusinessType === 'garments_worker'
            ? `Twing হিসাবি নতুন অ্যাকাউন্ট: নাম: ${safeName}, মোবাইল: ${cleanPhone}, ক্যাটাগরি: ${categoryLabelBn}${safeRawShop ? `, কারখানা: ${safeRawShop}` : ''}।`
            : `Twing হিসাবি নতুন অ্যাকাউন্ট: প্রতিষ্ঠান: ${safeShop}, নাম: ${safeName}, মোবাইল: ${cleanPhone}, ক্যাটাগরি: ${categoryLabelBn}।`;

        const adminAlertRes = await sendSmsNotification(superAdminPhone, adminAlertSms);
        if (!adminAlertRes.success) {
          console.warn(
            `⚠️ Super Admin new user SMS alert failed for ${userId}:`,
            adminAlertRes.error || adminAlertRes.message
          );
        }
        return Boolean(adminAlertRes.success);
      } catch (smsAlertErr: any) {
        console.warn(`⚠️ Super Admin new user SMS alert error for ${userId}:`, smsAlertErr?.message || smsAlertErr);
        return false;
      }
    })();

    const [welcomeSmsNotified, adminRegSmsNotified] = await Promise.all([
      sendUserWelcomePromise,
      sendAdminAlertPromise,
    ]);

    const smsAuditUpdate: Record<string, any> = { welcomeSmsNotified };
    if (adminRegSmsNotified !== null) {
      smsAuditUpdate.adminRegistrationSmsNotified = adminRegSmsNotified;
    }
    await col(COLLECTIONS.USERS).doc(userId).set(smsAuditUpdate, { merge: true }).catch(() => {});

    const token = generateToken({
      userId,
      email: cleanEmail,
      phone: cleanPhone,
      name: cleanName,
      role: 'user',
      shopName: cleanShop,
    });

    return res.status(201).json({
      message: welcomeGiftEnabled
        ? resolvedBusinessType === 'garments_worker'
          ? '🎉 অভিনন্দন! আপনার ওভারটাইম খাতা তৈরি হয়েছে এবং সুপার অ্যাডমিনের পক্ষ থেকে ১০টি ফ্রি SMS উপহার দেওয়া হয়েছে!'
          : '🎉 অভিনন্দন! আপনার অ্যাকাউন্ট তৈরি হয়েছে এবং সুপার অ্যাডমিনের পক্ষ থেকে ১০টি ফ্রি SMS উপহার দেওয়া হয়েছে!'
        : resolvedBusinessType === 'garments_worker'
        ? '🎉 আপনার ওভারটাইম ও হাজিরা খাতা সফলভাবে তৈরি হয়েছে!'
        : '🎉 আপনার অ্যাকাউন্ট সফলভাবে খোলা হয়েছে! কোনো সাবস্ক্রিপশন ছাড়াই সম্পূর্ণ ফ্রি ব্যবহার করুন।',
      token,
      user: {
        id: userId,
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        shopName: cleanShop,
        businessType: resolvedBusinessType,
        role: 'user',
        status: 'active',
        subscriptionPlan: initialPlanName,
        subscriptionStatus: initialStatus,
        subscriptionExpiresAt,
        smsBalance: initialWelcomeSms,
      },
      store: {
        id: userId,
        userId,
        name: cleanShop,
        owner: cleanName,
        phone: cleanPhone,
        address: address || 'বাংলাদেশ',
        businessType: resolvedBusinessType,
        currencySymbol: '৳',
        themeColor: 'teal',
        updatedAt: now,
      },
    });
  } catch (err: any) {
    console.error('Registration Error:', err);
    return res.status(500).json({ error: err.message || 'দোকান রেজিস্ট্রেশনে সমস্যা হয়েছে' });
  }
});

/**
 * 2. Unified Login (Shop User, Super Admin & Staff Member)
 */
router.post('/login', async (req, res) => {
  try {
    const rawIdentifier = (req.body.identifier || req.body.email || req.body.phone || '').trim();
    const rawPassword = (req.body.password || req.body.pin || '').trim();
    const normalizedPassword = normalizeBanglaDigits(rawPassword);

    if (!rawIdentifier) {
      return res.status(400).json({ error: 'মোবাইল নম্বর/ইমেইল আবশ্যক' });
    }

    if (isSandboxAccountId(rawIdentifier)) {
      return res.status(403).json({
        error: '🔐 এই ইন্টারনাল ক্যাটাগরি অ্যাকাউন্টের কোনো ইউজারনেম বা পাসওয়ার্ড নেই। শুধুমাত্র সুপার অ্যাডমিন প্যানেল থেকে প্রবেশযোগ্য।',
      });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    if (isDynamicSuperAdminIdentifier(rawIdentifier, saCfg)) {
      return res.status(403).json({
        requiresOtpOnly: true,
        role: 'super_admin',
        error: '🔐 সুপার অ্যাডমিনের কোনো পাসওয়ার্ড নেই! শুধুমাত্র মোবাইল OTP ব্যবহার করে প্রবেশ করুন।',
      });
    }

    if (!rawPassword) {
      return res.status(400).json({ error: 'মোবাইল নম্বর/ইমেইল এবং পাসওয়ার্ড/পিন আবশ্যক' });
    }

    const cleanEmail = rawIdentifier.toLowerCase();
    const cleanPhone = normalizePhone(rawIdentifier);
    const rateLimitKey = `login_${cleanEmail || cleanPhone}_${req.ip}`;
    const rateState = isRateLimited(rateLimitKey, 10, 15 * 60 * 1000);

    if (rateState.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত ভুল চেষ্টার কারণে লগইন সাময়িকভাবে লক করা হয়েছে। অনুগ্রহ করে ${Math.ceil(rateState.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const now = Date.now();

    // CHECK 2: REGULAR SHOP USER AUTHENTICATION (Super Admin strictly excluded)
    const clean10 = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : '';
    const phoneDerivedEmail = cleanPhone ? `${cleanPhone}@twing.com` : '';
    const candidateUsers = await queryUserCandidates({
      rawIdentifier,
      cleanEmail,
      cleanPhone,
      clean10,
      phoneDerivedEmail,
    });
    const matchingUsers = candidateUsers
      .filter(
        (u) =>
          u.id !== 'usr_super_admin' &&
          u.role !== 'super_admin' &&
          !isSandboxAccountRecord(u) &&
          !isDynamicSuperAdminIdentifier(u.phone || '', saCfg) &&
          !isDynamicSuperAdminIdentifier(u.email || '', saCfg) &&
          matchesUserByIdentifier(u, rawIdentifier, cleanEmail, cleanPhone, clean10, phoneDerivedEmail)
      )
      .sort((a, b) => Number(b.registeredAt || 0) - Number(a.registeredAt || 0));

    const user = matchingUsers[0] || null;
    let isUserMatch = false;

    if (user) {
      const storedHash = String(user.passwordHash || user.password_hash || user.password || user.pin || '').trim();
      if (storedHash) {
        isUserMatch =
          (await compareAnyPasswordFormat(rawPassword, storedHash)) ||
          (await compareAnyPasswordFormat(normalizedPassword, storedHash));
      }
      if (
        !isUserMatch &&
        ((typeof user.password === 'string' && user.password.trim() !== '' && (user.password === rawPassword || user.password === normalizedPassword)) ||
          (typeof user.pin === 'string' && user.pin.trim() !== '' && (user.pin === rawPassword || user.pin === normalizedPassword)))
      ) {
        isUserMatch = true;
      }
    }

    if (user && isUserMatch) {
      clearRateLimit(rateLimitKey);

      if (user.status === 'suspended') {
        return res.status(403).json({
          error: '⚠️ আপনার অ্যাকাউন্টটি সাময়িক স্থগিত করা হয়েছে। হেল্পলাইনে যোগাযোগ করুন।',
        });
      }

      const cleanUserEmail = sanitizeAutoEmail(user.email);
      const userUpdate: Record<string, any> = { lastActiveAt: now, role: 'user' };
      if (!user.passwordHash && (user.password || user.pin || user.password_hash)) {
        userUpdate.passwordHash = await bcrypt.hash(rawPassword, 10);
        userUpdate.password = FieldValue.delete();
        userUpdate.pin = FieldValue.delete();
        userUpdate.password_hash = FieldValue.delete();
      }
      await col(COLLECTIONS.USERS).doc(user.id).set(userUpdate, { merge: true }).catch(() => {});

      const [syncedSub, storeSnap] = await Promise.all([
        SubscriptionEngine.recalculateAndSyncUserSubscription(user.id),
        col(COLLECTIONS.STORE_PROFILES).doc(user.id).get(),
      ]);
      const storeDoc = storeSnap.exists ? docToObject<any>(storeSnap) : null;
      const resolvedBizType = normalizeAllowedBusinessType(
        (storeDoc?.businessType && storeDoc.businessType !== 'জেনারেল স্টোর' ? storeDoc.businessType : '') ||
          (user.businessType && user.businessType !== 'জেনারেল স্টোর' ? user.businessType : '') ||
          'grocery'
      );
      const resolvedShopName = storeDoc?.name || user.shopName || user.shop_name || '';

      const token = generateToken({
        userId: user.id,
        email: cleanUserEmail,
        phone: user.phone,
        name: user.name,
        role: 'user',
        shopName: resolvedShopName,
      });

      return res.json({
        message: '✅ সফলভাবে লগইন হয়েছে!',
        token,
        user: {
          id: user.id,
          name: user.name,
          phone: user.phone,
          email: cleanUserEmail,
          shopName: resolvedShopName,
          businessType: resolvedBizType,
          role: 'user',
          status: user.status,
          subscriptionPlan: syncedSub.subscriptionPlan,
          subscriptionStatus: syncedSub.subscriptionStatus,
          subscriptionExpiresAt: syncedSub.subscriptionExpiresAt,
        },
        ...(storeDoc
          ? {
              store: {
                ...storeDoc,
                businessType: resolvedBizType,
              },
            }
          : {}),
      });
    }

    // CHECK 3: STAFF MEMBER AUTHENTICATION
    const candidateStaff = await queryStaffCandidates({
      cleanEmail,
      cleanPhone,
      rawIdentifier,
    });
    const staff = candidateStaff.find(
      (s) =>
        (String(s.email || '').toLowerCase().trim() === cleanEmail ||
          normalizePhone(s.phone || '') === cleanPhone ||
          String(s.id || '').toLowerCase() === cleanEmail) &&
        (s.status === 'active' || !s.status)
    );

    if (staff) {
      let isStaffMatch = false;
      const staffHash = String(staff.passwordHash || staff.password_hash || staff.password || '').trim();
      if (staffHash) {
        isStaffMatch = await compareAnyPasswordFormat(rawPassword, staffHash);
      }

      if (isStaffMatch) {
        clearRateLimit(rateLimitKey);
        const targetStaffPhone = normalizePhone(staff.phone);
        if (!targetStaffPhone || targetStaffPhone.length < 11) {
          return res.status(400).json({ error: 'স্টাফের বৈধ ১১-সংখ্যার মোবাইল নম্বর কনফিগার করা নেই' });
        }
        const otpCode = generateOtp();
        const expiresAt = now + 15 * 60 * 1000;
        const tempAuthSession = '2fa_staff_' + now.toString(36) + crypto.randomBytes(4).toString('hex');

        await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', staff.id));
        await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).set({
          id: tempAuthSession,
          phone: targetStaffPhone,
          userId: staff.id,
          purpose: 'staff_2fa',
          otp: otpCode,
          expiresAt,
          verified: false,
          attempts: 0,
          maxAttempts: 5,
          createdAt: now,
        });

        const smsText = `Your Twing Hisabi OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
        const smsRes = await sendSmsNotification(targetStaffPhone, smsText);
        if (!smsRes.success || smsRes.isSimulated) {
          await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).delete().catch(() => {});
          return res.status(503).json({ error: '⚠️ স্টাফ 2FA OTP এসএমএস পাঠানো যায়নি। SMS গেটওয়ে পরীক্ষা করুন।' });
        }

        const maskedPhone = targetStaffPhone.substring(0, 3) + '****' + targetStaffPhone.substring(targetStaffPhone.length - 4);

        return res.json({
          requires2FA: true,
          role: 'staff',
          staffId: staff.id,
          staffName: staff.name,
          maskedPhone,
          message: `🔐 স্টাফ সিকিউরিটি 2FA: প্যানেলে প্রবেশের জন্য আপনার মোবাইলে (${maskedPhone}) ওটিপি কোড পাঠানো হয়েছে।`,
          twoFaSessionToken: tempAuthSession,
        });
      }
    }

    // CHECK 4: NGO / SOMITY FIELD OFFICER AUTHENTICATION (No 2FA overhead, center-scoped JWT)
    if (cleanPhone && cleanPhone.length >= 10) {
      const foSnap = await col(COLLECTIONS.FIELD_OFFICERS).where('phone', '==', cleanPhone).get();
      const officers = foSnap.docs.map((d) => docToObject<any>(d)!);
      const matchedOfficer = officers.find((fo) => fo && fo.status !== 'inactive');

      if (matchedOfficer) {
        const foHash = String(matchedOfficer.passwordHash || '').trim();
        const isFoMatch = foHash
          ? (await compareAnyPasswordFormat(rawPassword, foHash)) ||
            (await compareAnyPasswordFormat(normalizedPassword, foHash))
          : false;

        if (isFoMatch) {
          const ownerId = String(matchedOfficer.ownerUserId || '').trim();
          const [ownerSnap, ownerStoreSnap] = await Promise.all([
            ownerId ? col(COLLECTIONS.USERS).doc(ownerId).get() : Promise.resolve(null),
            ownerId ? col(COLLECTIONS.STORE_PROFILES).doc(ownerId).get() : Promise.resolve(null),
          ]);
          const ownerDoc = ownerSnap && ownerSnap.exists ? ownerSnap.data() || {} : null;
          const ownerStore = ownerStoreSnap && ownerStoreSnap.exists ? ownerStoreSnap.data() || {} : null;

          if (!ownerDoc || ownerDoc.status === 'suspended') {
            return res.status(403).json({
              error: '⚠️ মূল সমিতি/প্রতিষ্ঠানের অ্যাকাউন্টটি নিষ্ক্রিয় বা স্থগিত রয়েছে।',
            });
          }

          clearRateLimit(rateLimitKey);
          const assignedCenters = Array.isArray(matchedOfficer.assignedCenters)
            ? matchedOfficer.assignedCenters.map((c: any) => String(c || '').trim()).filter(Boolean)
            : [];
          const shopName = ownerStore?.name || ownerDoc.shopName || 'এনজিও ও সমিতি';
          const businessType = ownerStore?.businessType || ownerDoc.businessType || 'ngo_somity';

          const token = generateToken({
            userId: matchedOfficer.id,
            ownerUserId: ownerId,
            email: '',
            phone: matchedOfficer.phone,
            name: matchedOfficer.name,
            role: 'field_officer',
            shopName,
            assignedCenters,
            canDisburseLoan: Boolean(matchedOfficer.canDisburseLoan),
            canWithdrawSavings: Boolean(matchedOfficer.canWithdrawSavings),
          });

          return res.json({
            message: `✅ মাঠকর্মী হিসেবে লগইন সফল! স্বাগতম ${matchedOfficer.name}`,
            token,
            user: {
              id: matchedOfficer.id,
              ownerUserId: ownerId,
              name: matchedOfficer.name,
              phone: matchedOfficer.phone,
              email: '',
              shopName,
              businessType,
              role: 'field_officer',
              status: matchedOfficer.status || 'active',
              assignedCenters,
              canDisburseLoan: Boolean(matchedOfficer.canDisburseLoan),
              canWithdrawSavings: Boolean(matchedOfficer.canWithdrawSavings),
            },
            ...(ownerStore ? { store: { ...ownerStore, businessType } } : {}),
          });
        }
      }
    }

    recordRateFailure(rateLimitKey, 10, 15 * 60 * 1000);
    return res.status(401).json({ error: '❌ মোবাইল নম্বর অথবা গোপন পিন সঠিক নয়!' });
  } catch (err: any) {
    console.error('Login Error:', err);
    return res.status(500).json({ error: err.message || 'লগইনে সমস্যা হয়েছে' });
  }
});

/**
 * 3. Super Admin Login (Strictly Passwordless OTP-Only)
 */
router.post('/admin-login', async (req, res) => {
  try {
    const { email, password, identifier, phone } = req.body || {};

    if (password && String(password).trim() !== '') {
      return res.status(403).json({
        requiresOtpOnly: true,
        error: '🔐 সুপার অ্যাডমিনের কোনো পাসওয়ার্ড নেই! শুধুমাত্র মোবাইল OTP ব্যবহার করে প্রবেশ করুন।',
      });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    const rawId = String(identifier || email || phone || '').trim();
    if (rawId && !isDynamicSuperAdminIdentifier(rawId, saCfg)) {
      return res.status(401).json({ error: '❌ ভুল সুপার অ্যাডমিন মোবাইল নম্বর বা ইমেইল!' });
    }

    const rateLimitKey = `sa_send_otp_${req.ip}`;
    const rateLimit = checkRateLimit(rateLimitKey, 4, 10 * 60 * 1000);
    if (rateLimit.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত OTP অনুরোধের কারণে সাময়িক বিরতি দেওয়া হয়েছে। অনুগ্রহ করে ${Math.ceil(rateLimit.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const cleanAdminPhone = saCfg.phone;
    const otpCode = generateOtp();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const tempAuthSession = 'sa_otp_' + now.toString(36) + crypto.randomBytes(4).toString('hex');

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin'));
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).set({
      id: tempAuthSession,
      phone: cleanAdminPhone,
      userId: 'usr_super_admin',
      purpose: 'super_admin_login',
      otp: otpCode,
      expiresAt,
      verified: false,
      attempts: 0,
      maxAttempts: 5,
      createdAt: now,
    });

    const smsText = `Your Twing Hisabi Super Admin OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
    const smsRes = await sendSmsNotification(cleanAdminPhone, smsText);
    if (!smsRes.success || smsRes.isSimulated) {
      await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).delete().catch(() => {});
      return res.status(503).json({
        error: '⚠️ সুপার অ্যাডমিন মোবাইলে OTP এসএমএস পাঠানো সম্ভব হয়নি। SMS গেটওয়ে ও ব্যালেন্স যাচাই করুন।',
      });
    }

    const maskedPhone =
      cleanAdminPhone.length >= 11
        ? cleanAdminPhone.substring(0, 3) + '****' + cleanAdminPhone.substring(cleanAdminPhone.length - 4)
        : cleanAdminPhone;

    return res.json({
      requires2FA: true,
      requiresOtpOnly: true,
      message: `🔐 সুপার অ্যাডমিন ওটিপি: ড্যাশবোর্ডে প্রবেশের জন্য আপনার নিবন্ধিত মোবাইল নম্বরে (${maskedPhone}) ৬-সংখ্যার ওটিপি কোড পাঠানো হয়েছে।`,
      twoFaSessionToken: tempAuthSession,
      sessionToken: tempAuthSession,
      maskedPhone,
    });
  } catch (err: any) {
    console.error('Admin Login Error:', err);
    return res.status(500).json({ error: 'অ্যাডমিন লগইনে ত্রুটি' });
  }
});

/**
 * 3.1 2FA OTP Verification & Dashboard Token Issuance (Staff 2FA & Session-bound Super Admin OTP)
 */
router.post('/admin-verify-2fa', async (req, res) => {
  try {
    const { otp, twoFaSessionToken, role, staffId, trustDevice, deviceFingerprint, deviceName } = req.body;
    const cleanOtp = normalizeBanglaDigits((otp || '').trim());
    const cleanSessionToken = String(twoFaSessionToken || '').trim();

    if (!/^\d{6}$/.test(cleanOtp) || !cleanSessionToken) {
      return res.status(400).json({ error: 'অনুগ্রহ করে সঠিক ৬-সংখ্যার OTP কোড ও সেশন প্রদান করুন' });
    }

    const verifyRateKey = `admin_2fa_verify_${cleanSessionToken}_${req.ip}`;
    const rateState = isRateLimited(verifyRateKey, 10, 15 * 60 * 1000);
    if (rateState.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত ভুল OTP চেষ্টার কারণে সাময়িক বিরতি দেওয়া হয়েছে। ${Math.ceil(rateState.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const now = Date.now();
    const otpRef = col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(cleanSessionToken);
    const otpSnap = await otpRef.get();
    if (!otpSnap.exists) {
      recordRateFailure(verifyRateKey, 10, 15 * 60 * 1000);
      return res.status(401).json({
        error: '❌ ভুল অথবা মেয়াদোত্তীর্ণ 2FA OTP কোড! অনুগ্রহ করে নতুন OTP পাঠান।',
      });
    }

    const matchedOtpDoc = docToObject(otpSnap)!;
    const isStaff = role === 'staff' || Boolean(staffId) || String(matchedOtpDoc.userId || '').startsWith('stf_');
    const attempts = Number(matchedOtpDoc.attempts || 0);

    if (matchedOtpDoc.verified === true || Number(matchedOtpDoc.expiresAt || 0) <= now) {
      return res.status(401).json({
        error: '❌ এই OTP কোডের মেয়াদ শেষ হয়ে গেছে! অনুগ্রহ করে নতুন OTP পাঠান।',
      });
    }

    if (attempts >= Number(matchedOtpDoc.maxAttempts || 5)) {
      await otpRef.delete().catch(() => {});
      return res.status(429).json({
        error: '⚠️ অতিরিক্ত ভুল OTP চেষ্টার কারণে এই সেশন বাতিল করা হয়েছে। নতুন OTP পাঠান।',
      });
    }

    if (isStaff && staffId && matchedOtpDoc.userId !== staffId) {
      recordRateFailure(verifyRateKey, 10, 15 * 60 * 1000);
      return res.status(401).json({ error: '❌ স্টাফ সেশন মিলছে না!' });
    }
    if (!isStaff && matchedOtpDoc.userId !== 'usr_super_admin') {
      recordRateFailure(verifyRateKey, 10, 15 * 60 * 1000);
      return res.status(401).json({ error: '❌ অবৈধ অ্যাডমিন OTP সেশন!' });
    }

    if (!safeCompareOtp(cleanOtp, String(matchedOtpDoc.otp || ''))) {
      const nextAttempts = attempts + 1;
      recordRateFailure(verifyRateKey, 10, 15 * 60 * 1000);
      if (nextAttempts >= Number(matchedOtpDoc.maxAttempts || 5)) {
        await otpRef.delete().catch(() => {});
        return res.status(429).json({
          error: '⚠️ ৫ বার ভুল OTP দেওয়ায় কোডটি বাতিল করা হয়েছে। অনুগ্রহ করে নতুন OTP পাঠান।',
        });
      }
      await otpRef.set({ attempts: nextAttempts }, { merge: true });
      return res.status(401).json({
        error: '❌ ভুল 2FA OTP কোড! মোবাইলে আসা সঠিক ৬-সংখ্যার কোডটি লিখুন।',
      });
    }

    await otpRef.delete().catch(() => {});
    clearRateLimit(verifyRateKey);

    if (isStaff) {
      const resolvedStaffId = String(staffId || matchedOtpDoc.userId || '').trim();
      const sSnap = resolvedStaffId ? await col(COLLECTIONS.STAFF).doc(resolvedStaffId).get() : null;
      if (!sSnap || !sSnap.exists) {
        return res.status(401).json({ error: '❌ স্টাফ অ্যাকাউন্ট খুঁজে পাওয়া যায়নি।' });
      }
      const staffData = docToObject(sSnap)!;
      if (staffData.status && staffData.status !== 'active') {
        return res.status(403).json({ error: '⚠️ এই স্টাফ অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে।' });
      }

      const permissions =
        typeof staffData.permissions === 'string'
          ? JSON.parse(staffData.permissions)
          : staffData.permissions || [];
      const token = generateToken({
        userId: staffData.id,
        email: staffData.email || '',
        role: 'staff',
        permissions,
        shopName: 'স্টাফ প্যানেল',
      });

      return res.json({
        success: true,
        message: `✅ 2FA ভেরিফিকেশন সফল! স্বাগতম ${staffData.name}!`,
        token,
        role: 'staff',
        staff: {
          id: staffData.id,
          name: staffData.name,
          phone: staffData.phone,
          email: staffData.email,
          role: staffData.role || 'staff',
          permissions,
        },
      });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    const fingerprint = (deviceFingerprint || '').trim() || 'fp_' + crypto.randomBytes(6).toString('hex');
    if (trustDevice && fingerprint) {
      const trustedUntil = now + 90 * 86400000;
      const devId = 'dev_' + now.toString(36) + crypto.randomBytes(3).toString('hex');
      const userAgent = (req.headers['user-agent'] || '').slice(0, 200);
      const ipAddress = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().slice(0, 50);

      await col(COLLECTIONS.TRUSTED_DEVICES)
        .doc(devId)
        .set({
          id: devId,
          userId: 'usr_super_admin',
          deviceFingerprint: fingerprint,
          deviceName: deviceName || 'অ্যাডমিন ব্রাউজার / ডিভাইস',
          ipAddress,
          userAgent,
          trustedUntil,
          createdAt: now,
          lastUsedAt: now,
        })
        .catch(() => {});
    }

    const token = generateToken({
      userId: 'usr_super_admin',
      email: saCfg.email,
      role: 'super_admin',
      shopName: 'সুপার অ্যাডমিন ড্যাশবোর্ড',
      permissions: ['*'],
    });

    return res.json({
      success: true,
      message: '✅ OTP ভেরিফিকেশন সফল! সুপার অ্যাডমিন ড্যাশবোর্ডে প্রবেশ করছেন...',
      token,
      role: 'super_admin',
      deviceFingerprint: fingerprint,
      user: {
        id: 'usr_super_admin',
        name: saCfg.name,
        email: saCfg.email,
        role: 'super_admin',
      },
    });
  } catch (err: any) {
    console.error('2FA verification error:', err);
    return res.status(500).json({ error: err.message || '2FA যাচাইকরণ ব্যর্থ হয়েছে' });
  }
});

/**
 * 3.2 Super Admin Passwordless Mobile OTP Login (Send OTP)
 */
router.post('/super-admin/send-login-otp', async (req, res) => {
  try {
    const saCfg = await getDynamicSuperAdminConfig();
    const requestedTarget = String(req.body?.identifier || req.body?.phone || req.body?.email || '').trim();
    if (requestedTarget && !isDynamicSuperAdminIdentifier(requestedTarget, saCfg)) {
      return res.status(403).json({
        error: '❌ অনুমোদিত সুপার অ্যাডমিন তথ্য নয়।',
      });
    }

    const sendRateKey = `sa_send_otp_${req.ip}`;
    const rateLimit = checkRateLimit(sendRateKey, 4, 10 * 60 * 1000);
    if (rateLimit.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত OTP অনুরোধের কারণে সাময়িক বিরতি দেওয়া হয়েছে। দয়া করে ${Math.ceil(rateLimit.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const targetPhone = saCfg.phone;
    const otpCode = generateOtp();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const sessionToken = 'sa_otp_' + now.toString(36) + crypto.randomBytes(4).toString('hex');

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin'));
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(sessionToken).set({
      id: sessionToken,
      phone: targetPhone,
      userId: 'usr_super_admin',
      purpose: 'super_admin_login',
      otp: otpCode,
      expiresAt,
      verified: false,
      attempts: 0,
      maxAttempts: 5,
      createdAt: now,
    });

    const smsMessage = `Your Twing Hisabi Super Admin login OTP is ${otpCode}. Valid for 15 minutes. Do not share this code.`;
    const smsRes = await sendSmsNotification(targetPhone, smsMessage);
    if (!smsRes.success || smsRes.isSimulated) {
      await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(sessionToken).delete().catch(() => {});
      return res.status(503).json({
        error: '⚠️ সুপার অ্যাডমিন মোবাইলে OTP এসএমএস পাঠানো যায়নি। SMS গেটওয়ে ও ব্যালেন্স পরীক্ষা করুন।',
      });
    }

    const maskedPhone =
      targetPhone.length >= 11
        ? targetPhone.substring(0, 3) + '****' + targetPhone.substring(targetPhone.length - 4)
        : targetPhone;

    return res.json({
      success: true,
      maskedPhone,
      sessionToken,
      message: `✅ সুপার অ্যাডমিনের নিবন্ধিত মোবাইল নম্বরে (${maskedPhone}) ৬ ডিজিটের লগইন OTP পাঠানো হয়েছে!`,
    });
  } catch (err: any) {
    console.error('Super Admin Send Login OTP Error:', err);
    return res.status(500).json({ error: err.message || 'OTP পাঠাতে সমস্যা হয়েছে' });
  }
});

/**
 * 3.3 Super Admin Verify Mobile OTP & Passwordless Login
 */
router.post('/super-admin/verify-login-otp', async (req, res) => {
  try {
    const { otp, sessionToken, deviceFingerprint, deviceName, trustDevice } = req.body;
    const cleanOtp = normalizeBanglaDigits((otp || '').trim());
    const cleanSessionToken = String(sessionToken || '').trim();

    if (!/^\d{6}$/.test(cleanOtp) || !cleanSessionToken) {
      return res.status(400).json({ error: 'অনুগ্রহ করে মোবাইলে আসা সঠিক ৬-সংখ্যার OTP কোড ও সেশন দিন' });
    }

    const verifyRateKey = `sa_verify_otp_${req.ip}`;
    const rateState = isRateLimited(verifyRateKey, 10, 15 * 60 * 1000);
    if (rateState.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত ভুল OTP চেষ্টার কারণে সাময়িক বিরতি দেওয়া হয়েছে। ${Math.ceil(rateState.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const now = Date.now();
    const otpRef = col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(cleanSessionToken);
    const otpSnap = await otpRef.get();

    if (!otpSnap.exists) {
      recordRateFailure(verifyRateKey, 10, 15 * 60 * 1000);
      return res.status(401).json({
        error: '❌ ভুল অথবা মেয়াদোত্তীর্ণ OTP সেশন! অনুগ্রহ করে নতুন OTP পাঠান।',
      });
    }

    const otpDoc = docToObject(otpSnap)!;
    const attempts = Number(otpDoc.attempts || 0);

    if (
      otpDoc.userId !== 'usr_super_admin' ||
      otpDoc.verified === true ||
      Number(otpDoc.expiresAt || 0) <= now
    ) {
      return res.status(401).json({
        error: '❌ এই OTP কোডের মেয়াদ শেষ হয়েছে! অনুগ্রহ করে নতুন OTP পাঠান।',
      });
    }

    if (attempts >= Number(otpDoc.maxAttempts || 5)) {
      await otpRef.delete().catch(() => {});
      return res.status(429).json({
        error: '⚠️ অতিরিক্ত ভুল OTP চেষ্টার কারণে এই কোডটি বাতিল করা হয়েছে। অনুগ্রহ করে নতুন OTP পাঠান।',
      });
    }

    if (!safeCompareOtp(cleanOtp, String(otpDoc.otp || ''))) {
      const nextAttempts = attempts + 1;
      recordRateFailure(verifyRateKey, 10, 15 * 60 * 1000);
      if (nextAttempts >= Number(otpDoc.maxAttempts || 5)) {
        await otpRef.delete().catch(() => {});
        return res.status(429).json({
          error: '⚠️ ৫ বার ভুল OTP দেওয়ায় কোডটি বাতিল করা হয়েছে। অনুগ্রহ করে নতুন OTP পাঠান।',
        });
      }
      await otpRef.set({ attempts: nextAttempts }, { merge: true });
      return res.status(401).json({
        error: '❌ ভুল OTP কোড! মোবাইলে আসা সঠিক ৬ ডিজিটের কোডটি লিখুন।',
      });
    }

    // Consume OTP before issuing JWT
    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin')).catch(() => {});
    clearRateLimit(verifyRateKey);

    const fingerprint = (deviceFingerprint || '').trim() || 'fp_' + crypto.randomBytes(6).toString('hex');
    if (trustDevice && fingerprint) {
      const trustedUntil = now + 90 * 86400000;
      const devId = 'dev_' + now.toString(36) + crypto.randomBytes(3).toString('hex');
      await col(COLLECTIONS.TRUSTED_DEVICES)
        .doc(devId)
        .set({
          id: devId,
          userId: 'usr_super_admin',
          deviceFingerprint: fingerprint,
          deviceName: deviceName || 'সুপার অ্যাডমিন ডিভাইস',
          ipAddress: (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().slice(0, 50),
          userAgent: (req.headers['user-agent'] || '').slice(0, 200),
          trustedUntil,
          createdAt: now,
          lastUsedAt: now,
        })
        .catch(() => {});
    }

    const saCfg = await getDynamicSuperAdminConfig();

    const token = generateToken({
      userId: 'usr_super_admin',
      email: saCfg.email,
      role: 'super_admin',
      shopName: 'সুপার অ্যাডমিন ড্যাশবোর্ড',
      permissions: ['*'],
    });

    return res.json({
      success: true,
      message: '🎉 ওটিপি সফলভাবে যাচাই হয়েছে! স্বাগতম সুপার অ্যাডমিন প্যানেল।',
      token,
      role: 'super_admin',
      deviceFingerprint: fingerprint,
      user: {
        id: 'usr_super_admin',
        name: saCfg.name,
        email: saCfg.email,
        phone: saCfg.phone,
        role: 'super_admin',
      },
    });
  } catch (err: any) {
    console.error('Super Admin Verify Login OTP Error:', err);
    return res.status(500).json({ error: err.message || 'লগইন যাচাইকরণে সমস্যা হয়েছে' });
  }
});

/**
 * 4. Staff Login (Mandatory 2FA OTP)
 */
router.post('/staff-login', async (req, res) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
      return res.status(400).json({ error: 'স্টাফ ইমেইল/ফোন এবং পাসওয়ার্ড আবশ্যক' });
    }

    const cleanIdentifier = identifier.trim().toLowerCase();
    const cleanPhone = normalizePhone(identifier);
    const rateLimitKey = `staff_login_${cleanIdentifier || cleanPhone}_${req.ip}`;
    const rateState = isRateLimited(rateLimitKey, 10, 15 * 60 * 1000);
    if (rateState.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত ভুল চেষ্টার কারণে লগইন সাময়িকভাবে লক করা হয়েছে। ${Math.ceil(rateState.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const now = Date.now();

    const candidateStaff = await queryStaffCandidates({
      cleanEmail: cleanIdentifier,
      cleanPhone,
      rawIdentifier: identifier,
    });
    const staff = candidateStaff.find(
      (s) =>
        (String(s.email || '').toLowerCase().trim() === cleanIdentifier ||
          normalizePhone(s.phone || '') === cleanPhone ||
          String(s.id || '').toLowerCase().trim() === cleanIdentifier) &&
        (s.status === 'active' || !s.status)
    );

    if (!staff) {
      recordRateFailure(rateLimitKey, 10, 15 * 60 * 1000);
      return res.status(401).json({ error: '❌ স্টাফ অ্যাকাউন্ট খুঁজে পাওয়া যায়নি অথবা অ্যাকাউন্টটি নিষ্ক্রিয়।' });
    }

    const staffHash = String(staff.passwordHash || staff.password_hash || staff.password || '').trim();
    const isMatch = staffHash ? await compareAnyPasswordFormat(password, staffHash) : false;

    if (!isMatch) {
      recordRateFailure(rateLimitKey, 10, 15 * 60 * 1000);
      return res.status(401).json({ error: '❌ ভুল স্টাফ পাসওয়ার্ড!' });
    }

    clearRateLimit(rateLimitKey);
    const targetStaffPhone = normalizePhone(staff.phone);
    if (!targetStaffPhone || targetStaffPhone.length < 11) {
      return res.status(400).json({ error: 'স্টাফের বৈধ ১১-সংখ্যার মোবাইল নম্বর কনফিগার করা নেই' });
    }

    const otpCode = generateOtp();
    const expiresAt = now + 15 * 60 * 1000;
    const tempAuthSession = '2fa_staff_' + now.toString(36) + crypto.randomBytes(4).toString('hex');

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', staff.id));
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).set({
      id: tempAuthSession,
      phone: targetStaffPhone,
      userId: staff.id,
      purpose: 'staff_2fa',
      otp: otpCode,
      expiresAt,
      verified: false,
      attempts: 0,
      maxAttempts: 5,
      createdAt: now,
    });

    const smsText = `Your Twing Hisabi OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
    const smsRes = await sendSmsNotification(targetStaffPhone, smsText);
    if (!smsRes.success || smsRes.isSimulated) {
      await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).delete().catch(() => {});
      return res.status(503).json({
        error: '⚠️ স্টাফ 2FA OTP এসএমএস পাঠানো যায়নি। SMS গেটওয়ে ও ব্যালেন্স পরীক্ষা করুন।',
      });
    }

    const maskedPhone = targetStaffPhone.substring(0, 3) + '****' + targetStaffPhone.substring(targetStaffPhone.length - 4);

    return res.json({
      requires2FA: true,
      role: 'staff',
      staffId: staff.id,
      staffName: staff.name,
      maskedPhone,
      message: `🔐 স্টাফ সিকিউরিটি 2FA: প্যানেলে প্রবেশের জন্য আপনার মোবাইলে (${maskedPhone}) ওটিপি কোড পাঠানো হয়েছে।`,
      twoFaSessionToken: tempAuthSession,
    });
  } catch (err: any) {
    console.error('Staff Login Error:', err);
    return res.status(500).json({ error: 'স্টাফ লগইনে সমস্যা হয়েছে' });
  }
});

/**
 * 5. Get Current Authenticated Profile
 */
router.get('/me', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    const userRole = req.user?.role;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    if (userRole === 'field_officer') {
      const foSnap = await col(COLLECTIONS.FIELD_OFFICERS).doc(userId).get();
      if (!foSnap.exists) {
        return res.status(401).json({ error: 'মাঠকর্মী অ্যাকাউন্ট পাওয়া যায়নি' });
      }
      const fo = docToObject<any>(foSnap)!;
      if (fo.status === 'inactive') {
        return res.status(403).json({ error: 'মাঠকর্মী অ্যাকাউন্ট নিষ্ক্রিয় করা হয়েছে' });
      }
      const ownerId = String(fo.ownerUserId || req.user?.ownerUserId || '').trim();
      const [ownerSnap, ownerStoreSnap] = await Promise.all([
        ownerId ? col(COLLECTIONS.USERS).doc(ownerId).get() : Promise.resolve(null),
        ownerId ? col(COLLECTIONS.STORE_PROFILES).doc(ownerId).get() : Promise.resolve(null),
      ]);
      const ownerDoc = ownerSnap && ownerSnap.exists ? ownerSnap.data() || {} : null;
      const ownerStore = ownerStoreSnap && ownerStoreSnap.exists ? ownerStoreSnap.data() || {} : null;
      if (!ownerDoc || ownerDoc.status === 'suspended') {
        return res.status(403).json({ error: 'মূল প্রতিষ্ঠান অ্যাকাউন্ট স্থগিত রয়েছে' });
      }
      const assignedCenters = Array.isArray(fo.assignedCenters)
        ? fo.assignedCenters.map((c: any) => String(c || '').trim()).filter(Boolean)
        : [];
      return res.json({
        user: {
          id: fo.id,
          ownerUserId: ownerId,
          name: fo.name,
          phone: fo.phone,
          email: '',
          role: 'field_officer',
          status: fo.status || 'active',
          assignedCenters,
          canDisburseLoan: Boolean(fo.canDisburseLoan),
          canWithdrawSavings: Boolean(fo.canWithdrawSavings),
          shopName: ownerStore?.name || ownerDoc.shopName || 'এনজিও ও সমিতি',
          businessType: ownerStore?.businessType || ownerDoc.businessType || 'ngo_somity',
        },
      });
    }

    if (userRole === 'staff' || userRole === 'manager') {
      const staffSnap = await col(COLLECTIONS.STAFF).doc(userId).get();
      if (staffSnap.exists) {
        const s = staffSnap.data() || {};
        if (s.status && s.status !== 'active') {
          return res.status(403).json({ error: 'স্টাফ অ্যাকাউন্ট নিষ্ক্রিয় রয়েছে' });
        }
        const permissions = typeof s.permissions === 'string' ? JSON.parse(s.permissions) : s.permissions || [];
        return res.json({
          user: {
            id: s.id || userId,
            name: s.name,
            phone: s.phone,
            email: s.email,
            role: s.role || 'staff',
            status: s.status,
            permissions,
            shopName: 'স্টাফ অ্যাডমিন প্যানেল',
          },
        });
      }
      return res.status(401).json({ error: 'স্টাফ অ্যাকাউন্ট পাওয়া যায়নি' });
    }

    const userSnap = await col(COLLECTIONS.USERS).doc(userId).get();
    if (userSnap.exists) {
      const u = docToObject(userSnap)!;
      const saCfg = await getDynamicSuperAdminConfig();
      const isImpersonated = Boolean(req.user?.isImpersonated);
      const isSuperAdminAccount =
        !isImpersonated &&
        (u.id === 'usr_super_admin' ||
          isDynamicSuperAdminIdentifier(String(u.email || ''), saCfg) ||
          isDynamicSuperAdminIdentifier(String(u.phone || ''), saCfg));

      const effectiveRole = isSuperAdminAccount ? 'super_admin' : 'user';
      if (!isImpersonated && u.role !== effectiveRole) {
        col(COLLECTIONS.USERS).doc(u.id).set({ role: effectiveRole }, { merge: true }).catch(() => {});
      }

      if (!isSuperAdminAccount && !isImpersonated && u.status === 'suspended') {
        return res.status(403).json({ error: 'অ্যাকাউন্টটি সাময়িক স্থগিত রয়েছে' });
      }

      let syncedSub = {
        subscriptionPlan: u.subscriptionPlan,
        subscriptionStatus: u.subscriptionStatus,
        subscriptionExpiresAt: Number(u.subscriptionExpiresAt || 0),
      };
      const [syncedSubRes, storeSnap] = await Promise.all([
        SubscriptionEngine.recalculateAndSyncUserSubscription(userId).catch(() => syncedSub),
        !isSuperAdminAccount ? col(COLLECTIONS.STORE_PROFILES).doc(userId).get() : Promise.resolve(null),
      ]);
      syncedSub = syncedSubRes || syncedSub;
      const storeDoc = storeSnap && storeSnap.exists ? docToObject<any>(storeSnap) : null;
      const resolvedBiz = isSuperAdminAccount
        ? u.businessType
        : normalizeAllowedBusinessType(
            (storeDoc?.businessType && storeDoc.businessType !== 'জেনারেল স্টোর' ? storeDoc.businessType : '') ||
              (u.businessType && u.businessType !== 'জেনারেল স্টোর' ? u.businessType : '') ||
              'grocery'
          );

      return res.json({
        user: {
          ...stripSensitiveUserFields(u),
          id: u.id,
          name: u.name,
          phone: u.phone,
          email: isSuperAdminAccount ? u.email : sanitizeAutoEmail(u.email),
          shopName: (!isSuperAdminAccount && storeDoc?.name) ? storeDoc.name : u.shopName,
          businessType: resolvedBiz,
          address: u.address,
          role: effectiveRole,
          status: u.status,
          isImpersonated,
          isSuperAdminSandbox: isSandboxAccountRecord(u),
          noCredentials: Boolean(u.noCredentials || isSandboxAccountRecord(u)),
          ...(isImpersonated ? { impersonatedBy: req.user?.impersonatedBy || 'admin' } : {}),
          subscriptionPlan: syncedSub.subscriptionPlan,
          subscriptionStatus: syncedSub.subscriptionStatus,
          subscriptionExpiresAt: syncedSub.subscriptionExpiresAt,
        },
        ...(storeDoc ? { store: { ...storeDoc, businessType: resolvedBiz } } : {}),
      });
    }

    const staffFallback = await col(COLLECTIONS.STAFF).doc(userId).get();
    if (staffFallback.exists) {
      const s = staffFallback.data() || {};
      const permissions = typeof s.permissions === 'string' ? JSON.parse(s.permissions) : s.permissions || [];
      return res.json({
        user: {
          id: s.id || userId,
          name: s.name,
          phone: s.phone,
          email: s.email,
          role: s.role || 'staff',
          status: s.status,
          permissions,
          shopName: 'স্টাফ অ্যাডমিন প্যানেল',
        },
      });
    }

    return res.status(401).json({ error: 'ব্যবহারকারী অ্যাকাউন্ট পাওয়া যায়নি' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 6. Change Password Directly (Regular Shop User Only)
 */
router.post('/change-password', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { email, newPassword, newPin, pin } = req.body;
    const targetSecret = (newPassword || newPin || pin || '').trim();
    if (!targetSecret) {
      return res.status(400).json({ error: 'নতুন গোপন পিন (PIN) আবশ্যক' });
    }
    if (targetSecret.length < 4) {
      return res.status(400).json({ error: 'গোপন পিন কমপক্ষে ৪ সংখ্যার হতে হবে' });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    const cleanEmail = String(email || req.user?.email || '').trim().toLowerCase();
    const targetUserId = req.user?.userId || '';

    if (req.user?.role === 'field_officer') {
      return res.status(403).json({
        error: 'মাঠকর্মীর পাসওয়ার্ড শুধুমাত্র সমিতি মালিক পরিবর্তন করতে পারবেন।',
      });
    }

    if (
      targetUserId === 'usr_super_admin' ||
      req.user?.role === 'super_admin' ||
      isDynamicSuperAdminIdentifier(cleanEmail, saCfg)
    ) {
      return res.status(403).json({
        error: '❌ সুপার অ্যাডমিন অ্যাকাউন্টের কোনো পাসওয়ার্ড নেই (শুধুমাত্র OTP দিয়ে লগইন)।',
      });
    }

    if (isSandboxAccountId(targetUserId) || req.user?.isSuperAdminSandbox) {
      return res.status(403).json({
        error: '❌ ইন্টারনাল ক্যাটাগরি অ্যাকাউন্টের কোনো পাসওয়ার্ড বা ইউজারনেম সেট করা যাবে না।',
      });
    }

    const newHash = await bcrypt.hash(targetSecret, 10);
    await col(COLLECTIONS.USERS)
      .doc(targetUserId)
      .set(
        {
          passwordHash: newHash,
          password: FieldValue.delete(),
          pin: FieldValue.delete(),
          password_hash: FieldValue.delete(),
          lastActiveAt: Date.now(),
        },
        { merge: true }
      );

    return res.json({
      success: true,
      message: '✅ গোপন পিন (PIN) সফলভাবে পরিবর্তন ও ডেটাবেজে সংরক্ষিত হয়েছে!',
    });
  } catch (err: any) {
    console.error('Change Password Error:', err);
    return res.status(500).json({ error: err.message || 'গোপন পিন পরিবর্তন ব্যর্থ হয়েছে' });
  }
});

/**
 * 7. Send Mobile SMS OTP for Password Reset (Regular Users & Staff Only)
 */
router.post('/send-reset-otp', async (req, res) => {
  try {
    const { phone, identifier } = req.body;
    const rawTarget = (phone || identifier || '').trim();

    if (!rawTarget) {
      return res.status(400).json({ error: 'অনুগ্রহ করে আপনার রেজিস্টার্ড মোবাইল নম্বর বা ইমেইল লিখুন' });
    }

    if (isSandboxAccountId(rawTarget)) {
      return res.status(403).json({
        error: '🔐 ইন্টারনাল ক্যাটাগরি অ্যাকাউন্টের কোনো পাসওয়ার্ড বা মোবাইল নম্বর নেই।',
      });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    if (isDynamicSuperAdminIdentifier(rawTarget, saCfg)) {
      return res.status(403).json({
        requiresOtpOnly: true,
        error: '🔐 সুপার অ্যাডমিনের কোনো পাসওয়ার্ড নেই! সরাসরি OTP লগইন ব্যবহার করুন।',
      });
    }

    const cleanPhone = normalizePhone(rawTarget);
    const cleanEmail = rawTarget.toLowerCase();

    const otpLimitKey = `otp_send_${cleanPhone || cleanEmail}_${req.ip}`;
    const rateLimit = checkRateLimit(otpLimitKey, 6, 10 * 60 * 1000);
    if (rateLimit.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত OTP অনুরোধের কারণে সাময়িক বিরতি দেওয়া হয়েছে। দয়া করে ${Math.ceil(rateLimit.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const clean10 = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : cleanPhone;
    const phoneDerivedEmail = cleanPhone ? `${cleanPhone}@twing.com` : '';
    const candidateUsers = await queryUserCandidates({
      rawIdentifier: rawTarget,
      cleanEmail,
      cleanPhone,
      clean10,
      phoneDerivedEmail,
    });
    let targetUser: any = candidateUsers
      .filter((u) => u.id !== 'usr_super_admin' && u.role !== 'super_admin' && !isSandboxAccountRecord(u))
      .sort((a, b) => Number(b.registeredAt || 0) - Number(a.registeredAt || 0))
      .find((u) => {
        const uPhone = normalizePhone(u.phone || '');
        const uEmail = (u.email || '').toLowerCase().trim();
        return (
          (cleanEmail && uEmail === cleanEmail) ||
          (cleanPhone && uPhone === cleanPhone) ||
          (clean10 && uPhone.endsWith(clean10)) ||
          u.phone === rawTarget
        );
      });

    if (!targetUser) {
      const candidateStaff = await queryStaffCandidates({
        cleanEmail,
        cleanPhone,
        rawIdentifier: rawTarget,
      });
      targetUser = candidateStaff.find((s) => {
        const sPhone = normalizePhone(s.phone || '');
        const sEmail = (s.email || '').toLowerCase().trim();
        return (
          (cleanEmail && sEmail === cleanEmail) ||
          (cleanPhone && sPhone === cleanPhone) ||
          (clean10 && sPhone.endsWith(clean10)) ||
          s.phone === rawTarget
        );
      });
    }

    if (!targetUser) {
      return res.status(404).json({
        error: `❌ "${rawTarget}" তথ্য দিয়ে কোনো নিবন্ধিত অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে আপনার সঠিক রেজিস্টার্ড মোবাইল নম্বর দিন।`,
      });
    }

    const recipientPhone = normalizePhone(targetUser.phone || cleanPhone);
    if (!recipientPhone || recipientPhone.length !== 11 || !recipientPhone.startsWith('01')) {
      return res.status(400).json({
        error: '❌ এই অ্যাকাউন্টে সঠিক ১১-সংখ্যার মোবাইল নম্বর নেই। সুপার অ্যাডমিনের মাধ্যমে পাসওয়ার্ড রিসেট করুন।',
      });
    }

    const otpCode = generateOtp();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const otpId = 'otp_' + now.toString(36) + crypto.randomBytes(4).toString('hex');

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', recipientPhone)).catch(() => {});

    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(otpId).set({
      id: otpId,
      phone: recipientPhone,
      userId: targetUser.id,
      purpose: 'password_reset',
      otp: otpCode,
      expiresAt,
      verified: false,
      attempts: 0,
      maxAttempts: 5,
      createdAt: now,
    });

    const smsMessage = `Your Twing Hisabi password reset OTP is ${otpCode}. Valid for 15 minutes. Do not share with anyone.`;
    const smsRes = await sendSmsNotification(recipientPhone, smsMessage);
    if (!smsRes.success || smsRes.isSimulated) {
      await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(otpId).delete().catch(() => {});
      return res.status(503).json({
        error: '⚠️ আপনার মোবাইলে OTP এসএমএস পাঠানো যায়নি। অনুগ্রহ করে কিছুক্ষণ পর চেষ্টা করুন অথবা সুপার অ্যাডমিনকে জানান।',
      });
    }

    const maskedPhone = recipientPhone.substring(0, 3) + '****' + recipientPhone.substring(recipientPhone.length - 4);

    return res.json({
      success: true,
      message: `✅ আপনার নিবন্ধিত মোবাইল নম্বর (${maskedPhone})-এ ৬-সংখ্যার OTP কোড সফলভাবে পাঠানো হয়েছে!`,
      sessionToken: otpId,
      maskedPhone,
      isSuperAdmin: false,
    });
  } catch (err: any) {
    console.error('Send Reset OTP Error:', err);
    return res.status(500).json({ error: err.message || 'ওটিপি পাঠাতে ব্যর্থ হয়েছে। পুনরায় চেষ্টা করুন।' });
  }
});

/**
 * 8. Verify Mobile SMS OTP for Password Reset
 */
router.post('/verify-reset-otp', async (req, res) => {
  try {
    const { phone, identifier, otp, sessionToken } = req.body;
    const rawTarget = (phone || identifier || '').trim();
    const cleanPhone = normalizePhone(rawTarget);
    const cleanOtp = normalizeBanglaDigits((otp || '').trim());
    const cleanSessionToken = String(sessionToken || '').trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ error: '৬-সংখ্যার সঠিক OTP কোড প্রদান করুন' });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    if (isDynamicSuperAdminIdentifier(rawTarget, saCfg)) {
      return res.status(403).json({ error: 'সুপার অ্যাডমিনের পাসওয়ার্ড রিসেট করা যায় না।' });
    }

    const verifyRateKey = `rst_verify_${cleanSessionToken || cleanPhone}_${req.ip}`;
    const rateState = isRateLimited(verifyRateKey, 10, 15 * 60 * 1000);
    if (rateState.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত ভুল চেষ্টার কারণে সাময়িক বিরতি দেওয়া হয়েছে। ${Math.ceil(rateState.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const now = Date.now();
    let otpRecord: any = null;
    if (cleanSessionToken) {
      const snap = await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(cleanSessionToken).get();
      if (snap.exists) otpRecord = docToObject(snap);
    } else if (cleanPhone) {
      const otpDocs = await queryOtpCandidates({ cleanPhone, rawTarget, isSuperAdmin: false });
      otpRecord = otpDocs
        .filter((o) => o.purpose === 'password_reset' && o.userId !== 'usr_super_admin')
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
    }

    if (!otpRecord || otpRecord.userId === 'usr_super_admin' || otpRecord.purpose !== 'password_reset') {
      recordRateFailure(verifyRateKey, 10, 15 * 60 * 1000);
      return res.status(400).json({
        error: '❌ ভুল অথবা মেয়াদোত্তীর্ণ OTP সেশন! অনুগ্রহ করে নতুন OTP পাঠান।',
      });
    }

    if (otpRecord.verified === true || Number(otpRecord.expiresAt || 0) <= now) {
      return res.status(400).json({ error: '❌ ওটিপি কোডের মেয়াদ শেষ হয়েছে। নতুন OTP পাঠান।' });
    }

    const attempts = Number(otpRecord.attempts || 0);
    if (attempts >= Number(otpRecord.maxAttempts || 5)) {
      await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(otpRecord.id).delete().catch(() => {});
      return res.status(429).json({ error: '⚠️ অতিরিক্ত ভুল চেষ্টার কারণে এই OTP বাতিল হয়েছে।' });
    }

    if (!safeCompareOtp(cleanOtp, String(otpRecord.otp || ''))) {
      const nextAttempts = attempts + 1;
      recordRateFailure(verifyRateKey, 10, 15 * 60 * 1000);
      if (nextAttempts >= Number(otpRecord.maxAttempts || 5)) {
        await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(otpRecord.id).delete().catch(() => {});
        return res.status(429).json({ error: '⚠️ ৫ বার ভুল OTP দেওয়ায় কোডটি বাতিল হয়েছে। নতুন OTP পাঠান।' });
      }
      await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(otpRecord.id).set({ attempts: nextAttempts }, { merge: true });
      return res.status(400).json({
        error: '❌ ভুল OTP কোড! মোবাইলে পাওয়া সঠিক ৬-সংখ্যার কোডটি লিখুন।',
      });
    }

    const resetSessionToken = 'rst_' + Date.now().toString(36) + crypto.randomBytes(6).toString('hex');
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(otpRecord.id).set(
      {
        verified: true,
        resetSessionToken,
      },
      { merge: true }
    );
    clearRateLimit(verifyRateKey);

    return res.json({
      success: true,
      message: '✅ OTP কোড সফলভাবে যাচাই হয়েছে! এবার আপনার নতুন পাসওয়ার্ড লিখুন।',
      sessionToken: otpRecord.id,
      resetSessionToken,
      phone: otpRecord.phone,
      isSuperAdmin: false,
    });
  } catch (err: any) {
    console.error('Verify Reset OTP Error:', err);
    return res.status(500).json({ error: err.message || 'OTP যাচাইকরণে ত্রুটি হয়েছে' });
  }
});

/**
 * 9. Reset Password with Verified Mobile OTP
 */
router.post('/reset-password-with-otp', async (req, res) => {
  try {
    const { phone, identifier, otp, newPassword, sessionToken, resetSessionToken } = req.body;
    const rawTarget = (phone || identifier || '').trim();
    const cleanPhone = normalizePhone(rawTarget);
    const cleanOtp = normalizeBanglaDigits((otp || '').trim());
    const cleanNewPassword = (newPassword || '').trim();
    const cleanSessionToken = String(sessionToken || '').trim();
    const cleanResetSessionToken = String(resetSessionToken || '').trim();

    if (!cleanNewPassword || cleanNewPassword.length < 4) {
      return res.status(400).json({ error: 'নতুন পাসওয়ার্ড বা পিন ন্যূনতম ৪ অক্ষরের হতে হবে' });
    }

    const saCfg = await getDynamicSuperAdminConfig();
    if (isDynamicSuperAdminIdentifier(rawTarget, saCfg)) {
      return res.status(403).json({
        error: '🔐 সুপার অ্যাডমিন অ্যাকাউন্টের কোনো পাসওয়ার্ড নেই (OTP-only)।',
      });
    }

    const now = Date.now();
    let matchedOtp: any = null;
    if (cleanSessionToken) {
      const snap = await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(cleanSessionToken).get();
      if (snap.exists) matchedOtp = docToObject(snap);
    } else if (cleanPhone) {
      const otpDocs = await queryOtpCandidates({ cleanPhone, rawTarget, isSuperAdmin: false });
      matchedOtp = otpDocs
        .filter((o) => o.purpose === 'password_reset' && o.userId !== 'usr_super_admin')
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0];
    }

    if (
      !matchedOtp ||
      matchedOtp.userId === 'usr_super_admin' ||
      matchedOtp.purpose !== 'password_reset' ||
      matchedOtp.verified !== true ||
      Number(matchedOtp.expiresAt || 0) <= now
    ) {
      return res.status(400).json({ error: '❌ অনুগ্রহ করে প্রথমে সঠিক ওটিপি (OTP) যাচাই করুন।' });
    }

    const isTokenVerified =
      (cleanResetSessionToken && safeCompareOtp(cleanResetSessionToken, String(matchedOtp.resetSessionToken || ''))) ||
      (cleanOtp && safeCompareOtp(cleanOtp, String(matchedOtp.otp || '')));

    if (!isTokenVerified) {
      return res.status(400).json({ error: '❌ অবৈধ বা মেয়াদোত্তীর্ণ রিসেট সেশন। পুনরায় OTP যাচাই করুন।' });
    }

    const targetUserId = String(matchedOtp.userId || '').trim();
    if (!targetUserId || targetUserId === 'usr_super_admin' || isSandboxAccountId(targetUserId)) {
      return res.status(403).json({ error: '❌ এই অ্যাকাউন্টের পাসওয়ার্ড পরিবর্তন করা যাবে না।' });
    }

    const userSnap = await col(COLLECTIONS.USERS).doc(targetUserId).get();
    if (!userSnap.exists) {
      const staffSnap = await col(COLLECTIONS.STAFF).doc(targetUserId).get();
      if (!staffSnap.exists) {
        return res.status(404).json({ error: '❌ কোনো ব্যবহারকারী অ্যাকাউন্ট পাওয়া যায়নি।' });
      }
      const newHash = await bcrypt.hash(cleanNewPassword, 10);
      await col(COLLECTIONS.STAFF).doc(targetUserId).set(
        { passwordHash: newHash, password: FieldValue.delete(), password_hash: FieldValue.delete(), lastActiveAt: now },
        { merge: true }
      );
    } else {
      const newHash = await bcrypt.hash(cleanNewPassword, 10);
      await col(COLLECTIONS.USERS).doc(targetUserId).set(
        {
          passwordHash: newHash,
          password: FieldValue.delete(),
          pin: FieldValue.delete(),
          password_hash: FieldValue.delete(),
          lastActiveAt: now,
        },
        { merge: true }
      );
    }

    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(matchedOtp.id).delete().catch(() => {});

    return res.json({
      success: true,
      message: '🎉 পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! আপনার নতুন পাসওয়ার্ড দিয়ে নিজের দোকান অ্যাকাউন্টে লগইন করুন।',
      phone: matchedOtp.phone || cleanPhone,
      isSuperAdmin: false,
    });
  } catch (err: any) {
    console.error('Reset Password with OTP Error:', err);
    return res.status(500).json({ error: err.message || 'পাসওয়ার্ড রিসেট করতে সমস্যা হয়েছে' });
  }
});

/**
 * 10. Forgot Password Request (Email / Legacy)
 */
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'ইমেইল এড্রেস আবশ্যক' });
    }
    return res.json({
      message: `✅ ${email} ঠিকানায় পাসওয়ার্ড রিসেট করার তথ্য পাঠানো হয়েছে। হেল্পলাইনেও যোগাযোগ করতে পারেন।`,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 11. Synchronize Client-Side User Profile to Server Store (Authenticated Only)
 */
router.post('/sync-offline-user', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { user } = req.body;
    if (!user || !user.id || !user.phone) {
      return res.status(400).json({ error: 'ইউজার ডাটা আবশ্যক' });
    }
    if (req.user?.userId !== user.id || isSandboxAccountId(user.id)) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }

    const cleanPhone = normalizePhone(user.phone);
    if (!cleanPhone) {
      return res.status(400).json({ error: 'সঠিক মোবাইল নম্বর আবশ্যক' });
    }

    const existingSnap = await col(COLLECTIONS.USERS).doc(user.id).get();
    if (!existingSnap.exists) {
      return res.status(404).json({ error: 'ইউজার অ্যাকাউন্ট পাওয়া যায়নি' });
    }

    await col(COLLECTIONS.USERS).doc(user.id).set(
      {
        phone: cleanPhone,
        email: sanitizeAutoEmail(user.email || existingSnap.data()?.email),
        lastActiveAt: Date.now(),
      },
      { merge: true }
    );

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
