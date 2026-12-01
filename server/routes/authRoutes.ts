import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import {
  COLLECTIONS,
  col,
  docToObject,
  stripSensitiveUserFields,
  getSystemConfig,
  setSystemConfig,
  deleteDocsByQuery,
} from '../db';
import { generateToken, AuthenticatedRequest, authenticateUser, SUPER_ADMIN_EMAILS } from '../authMiddleware';
import { sendSmsNotification, normalizePhone, generateOtp, normalizeBanglaDigits } from '../services/smsService';
import { SubscriptionEngine } from '../services/subscriptionEngine';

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

function clearRateLimit(key: string) {
  authRateLimitMap.delete(key);
}

async function findAllUsers(): Promise<any[]> {
  const snap = await col(COLLECTIONS.USERS).get();
  return snap.docs.map((d) => docToObject(d)!);
}

async function findAllStaff(): Promise<any[]> {
  const snap = await col(COLLECTIONS.STAFF).get();
  return snap.docs.map((d) => docToObject(d)!);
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
    const { shopName, phone } = req.body;
    const rawPhone = (phone || '').trim();
    const cleanShop = (shopName || '').trim();

    if (!cleanShop) {
      return res.status(400).json({ error: 'দোকানের নাম আবশ্যক' });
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

    if (cleanPhone === '01306908115') {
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

    const cleanEmail = `${cleanPhone}@twing.com`;
    const clean10 = cleanPhone.slice(-10);
    const allUsers = await findAllUsers();
    const exists = allUsers.find((u) => {
      const uPhone = normalizePhone(u.phone || '');
      const uEmail = (u.email || '').toLowerCase().trim();
      return uPhone === cleanPhone || (clean10 && uPhone.endsWith(clean10)) || uEmail === cleanEmail;
    });

    if (exists) {
      return res.status(400).json({
        error: `❌ "${cleanPhone}" নম্বরটি দিয়ে ইতিমধ্যে একটি দোকান অ্যাকাউন্ট খোলা রয়েছে। অনুগ্রহ করে লগইন করুন।`,
      });
    }

    const otpCode = generateOtp();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const sessionToken = 'reg_sess_' + now.toString(36) + Math.random().toString(36).substring(2, 8);

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', cleanPhone));
    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'reg_' + cleanPhone));
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(sessionToken).set({
      id: sessionToken,
      phone: cleanPhone,
      userId: 'reg_' + cleanPhone,
      otp: otpCode,
      expiresAt,
      verified: false,
      createdAt: now,
    });

    const smsText = `Your Twing Hisabi verification OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
    await sendSmsNotification(cleanPhone, smsText).catch((e) => console.warn('SMS dispatch error:', e));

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

/**
 * 1. User Registration (New Shop with 11-digit Mobile, PIN & OTP Verification)
 */
router.post('/register', async (req, res) => {
  try {
    const { name, shopName, phone, email, password, pin, otp, sessionToken, businessType, address } = req.body;
    const rawPass = (password || pin || '').trim();
    const rawPhone = (phone || '').trim();
    const cleanShop = (shopName || '').trim();
    const cleanName = (name || cleanShop || 'দোকান মালিক').trim();

    if (!cleanShop) {
      return res.status(400).json({ error: 'দোকানের নাম আবশ্যক' });
    }
    if (!rawPhone) {
      return res.status(400).json({ error: '১১-সংখ্যার মোবাইল নম্বর আবশ্যক' });
    }

    const cleanPhone = normalizePhone(rawPhone);
    if (!cleanPhone || cleanPhone.length !== 11 || !cleanPhone.startsWith('01')) {
      return res.status(400).json({
        error: '❌ অনুগ্রহ করে ১১-সংখ্যার সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)',
      });
    }

    if (cleanPhone === '01306908115') {
      return res.status(400).json({
        error: '❌ এই নম্বরটি সুপার অ্যাডমিন অ্যাকাউন্ট হিসেবে সংরক্ষিত।',
      });
    }

    if (!rawPass || rawPass.length < 4) {
      return res.status(400).json({ error: 'গোপন পিন বা পাসওয়ার্ড ন্যূনতম ৪ সংখ্যার হতে হবে' });
    }

    const cleanOtp = normalizeBanglaDigits((otp || '').trim());
    const now = Date.now();
    let isOtpValid = false;

    if (cleanOtp) {
      const otpSnap = await col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', cleanPhone).get();
      const candidates = otpSnap.docs.map((d) => docToObject(d)!);
      if (sessionToken) {
        const bySess = await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(sessionToken).get();
        if (bySess.exists) candidates.push(docToObject(bySess)!);
      }

      const validOtp = candidates.find(
        (o) =>
          (o.phone === cleanPhone || o.userId === 'reg_' + cleanPhone || o.id === sessionToken) &&
          (o.otp === cleanOtp || o.verified === true) &&
          Number(o.expiresAt || 0) > now - 30 * 60 * 1000
      );
      if (validOtp) isOtpValid = true;
    }

    if (!isOtpValid) {
      return res.status(400).json({
        error: '❌ ভুল অথবা মেয়াদোত্তীর্ণ ওটিপি কোড! মোবাইলে প্রাপ্ত সঠিক ৬-সংখ্যার কোডটি দিন।',
      });
    }

    const cleanEmail = email && email.includes('@') ? email.trim().toLowerCase() : `${cleanPhone}@twing.com`;
    const allUsers = await findAllUsers();
    const exists = allUsers.find(
      (u) => normalizePhone(u.phone || '') === cleanPhone || (cleanEmail && (u.email || '').toLowerCase() === cleanEmail)
    );
    if (exists) {
      return res.status(400).json({ error: 'এই মোবাইল নম্বর দিয়ে ইতিমধ্যে একটি অ্যাকাউন্ট রয়েছে। দয়া করে লগইন করুন।' });
    }

    const passwordHash = await bcrypt.hash(rawPass, 10);
    const userId = 'usr_' + now.toString(36) + Math.random().toString(36).substring(2, 6);
    const initialPlanName = 'ফ্রি আনলিমিটেড';
    const subscriptionExpiresAt = now + 36500 * 86400000;
    const initialStatus = 'active';

    const resolvedBusinessType = businessType || 'grocery';

    await col(COLLECTIONS.USERS).doc(userId).set({
      id: userId,
      name: cleanName,
      phone: cleanPhone,
      email: cleanEmail,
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
      smsBalance: 10,
      isOnlineStoreAllowed: false,
      onlineStoreStatus: 'disabled',
    });

    await col(COLLECTIONS.STORE_PROFILES)
      .doc(userId)
      .set({
        id: 'store_' + userId,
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
    await col(COLLECTIONS.NOTIFICATIONS)
      .doc(notifId)
      .set({
        id: notifId,
        title: '🎉 স্বাগতম ও ১০টি ফ্রি এসএমএস',
        message: `স্বাগতম ${cleanName}! TWING হিসাবি অ্যাপে আপনার একাউন্টে ১০টি ফ্রি বাকি তাগাদার SMS যুক্ত করা হয়েছে। এখনই গ্রাহকদের বাকি তাগাদা পাঠান।`,
        type: 'success',
        target: 'specific',
        targetUserId: userId,
        targetUserName: cleanName,
        priority: 'normal',
        isRead: false,
        createdAt: now,
      })
      .catch(() => {});

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', cleanPhone)).catch(() => {});

    const token = generateToken({
      userId,
      email: cleanEmail,
      phone: cleanPhone,
      name: cleanName,
      role: 'user',
      shopName: cleanShop,
    });

    return res.status(201).json({
      message: '🎉 আপনার দোকান সফলভাবে খোলা হয়েছে! কোনো সাবস্ক্রিপশন ছাড়াই সম্পূর্ণ ফ্রি ব্যবহার করুন।',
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
        smsBalance: 10,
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

    if (!rawIdentifier || !rawPassword) {
      return res.status(400).json({ error: 'মোবাইল নম্বর/ইমেইল এবং পাসওয়ার্ড/পিন আবশ্যক' });
    }

    const cleanEmail = rawIdentifier.toLowerCase();
    const cleanPhone = normalizePhone(rawIdentifier);
    const rateLimitKey = `login_${cleanEmail || cleanPhone}_${req.ip}`;
    const rateLimit = checkRateLimit(rateLimitKey, 30, 2 * 60 * 1000);

    if (rateLimit.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত ভুল চেষ্টার কারণে লগইন সাময়িকভাবে লক করা হয়েছে। অনুগ্রহ করে ${Math.ceil(rateLimit.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const now = Date.now();

    // CHECK 1: SUPER ADMIN IDENTIFIER & AUTHENTICATION
    const superAdminSnap = await col(COLLECTIONS.USERS).doc('usr_super_admin').get();
    const superAdminDoc = superAdminSnap.exists ? superAdminSnap.data() || {} : {};
    const secCfg = await getSystemConfig<any>('super_admin_security');

    const superAdminPhone = String(superAdminDoc.phone || secCfg?.phone || '01306908115');
    const superAdminHash = String(
      superAdminDoc.passwordHash || superAdminDoc.password_hash || secCfg?.password_hash || secCfg?.passwordHash || ''
    );

    const isSuperAdminIdentifier =
      SUPER_ADMIN_EMAILS.includes(cleanEmail) ||
      cleanEmail === 'siftraihan@gmail.com' ||
      cleanEmail === 'siftibrahim@gmail.com' ||
      cleanPhone === '01306908115' ||
      cleanPhone === '01619665875' ||
      rawIdentifier.trim().toLowerCase() === 'admin';

    if (isSuperAdminIdentifier) {
      let isSuperValid = false;
      if (superAdminHash) {
        isSuperValid =
          (await compareAnyPasswordFormat(rawPassword, superAdminHash)) ||
          (await compareAnyPasswordFormat(normalizedPassword, superAdminHash));
      }

      if (!isSuperValid) {
        return res.status(401).json({ error: '❌ সুপার অ্যাডমিন পাসওয়ার্ড সঠিক নয়।' });
      }

      clearRateLimit(rateLimitKey);

      const cleanAdminPhone = normalizePhone(superAdminPhone) || '01306908115';
      const otpCode = generateOtp();
      const expiresAt = now + 15 * 60 * 1000;
      const tempAuthSession = '2fa_' + now.toString(36) + Math.random().toString(36).substring(2, 8);

      await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin'));
      await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).set({
        id: tempAuthSession,
        phone: cleanAdminPhone,
        userId: 'usr_super_admin',
        otp: otpCode,
        expiresAt,
        verified: false,
        createdAt: now,
      });

      const smsText = `Your Twing Hisabi Super Admin OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
      await sendSmsNotification(cleanAdminPhone, smsText);

      const maskedPhone =
        cleanAdminPhone.length >= 11
          ? cleanAdminPhone.substring(0, 3) + '****' + cleanAdminPhone.substring(cleanAdminPhone.length - 4)
          : cleanAdminPhone;

      return res.json({
        requires2FA: true,
        role: 'super_admin',
        message: `🔐 সুপার অ্যাডমিন সিকিউরিটি 2FA: ড্যাশবোর্ডে প্রবেশের জন্য নিবন্ধিত মোবাইল নম্বরে (${maskedPhone}) ৬-সংখ্যার ওটিপি কোড পাঠানো হয়েছে।`,
        twoFaSessionToken: tempAuthSession,
        maskedPhone,
        phone: cleanAdminPhone,
      });
    }

    // CHECK 2: REGULAR SHOP USER AUTHENTICATION
    const clean10 = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : '';
    const phoneDerivedEmail = cleanPhone ? `${cleanPhone}@twing.com` : '';
    const allUsers = await findAllUsers();
    const matchingUsers = allUsers
      .filter((u) => matchesUserByIdentifier(u, rawIdentifier, cleanEmail, cleanPhone, clean10, phoneDerivedEmail))
      .sort((a, b) => Number(b.registeredAt || 0) - Number(a.registeredAt || 0));

    const user = matchingUsers[0] || null;
    let isUserMatch = false;

    if (user) {
      const storedHash = user.passwordHash || user.password_hash || user.password || user.pin;
      if (storedHash) {
        isUserMatch =
          (await compareAnyPasswordFormat(rawPassword, storedHash)) ||
          (await compareAnyPasswordFormat(normalizedPassword, storedHash));
      }
      if (
        !isUserMatch &&
        (user.password === rawPassword ||
          user.pin === rawPassword ||
          user.password === normalizedPassword ||
          user.pin === normalizedPassword)
      ) {
        isUserMatch = true;
      }
    }

    if (user && isUserMatch) {
      authRateLimitMap.delete(rateLimitKey);
      const isActualAdminAccount =
        user.id === 'usr_super_admin' ||
        SUPER_ADMIN_EMAILS.includes(cleanEmail) ||
        (user.email && SUPER_ADMIN_EMAILS.includes(String(user.email).toLowerCase().trim())) ||
        cleanPhone === '01306908115' ||
        cleanPhone === '01619665875';
      const userRole = isActualAdminAccount ? 'super_admin' : 'user';

      if (user.status === 'suspended') {
        return res.status(403).json({
          error: '⚠️ আপনার অ্যাকাউন্টটি সাময়িক স্থগিত করা হয়েছে। হেল্পলাইনে যোগাযোগ করুন।',
        });
      }

      await col(COLLECTIONS.USERS)
        .doc(user.id)
        .set({ lastActiveAt: now, role: userRole }, { merge: true })
        .catch(() => {});

      const syncedSub = await SubscriptionEngine.recalculateAndSyncUserSubscription(user.id);
      clearRateLimit(rateLimitKey);

      const token = generateToken({
        userId: user.id,
        email: user.email,
        phone: user.phone,
        name: user.name,
        role: userRole,
        shopName: user.shopName || user.shop_name,
      });

      return res.json({
        message: '✅ সফলভাবে লগইন হয়েছে!',
        token,
        user: {
          id: user.id,
          name: user.name,
          phone: user.phone,
          email: user.email,
          shopName: user.shopName || user.shop_name,
          businessType: user.businessType || 'grocery',
          role: userRole,
          status: user.status,
          subscriptionPlan: syncedSub.subscriptionPlan,
          subscriptionStatus: syncedSub.subscriptionStatus,
          subscriptionExpiresAt: syncedSub.subscriptionExpiresAt,
        },
      });
    }

    // CHECK 3: STAFF MEMBER AUTHENTICATION
    const allStaff = await findAllStaff();
    const staff = allStaff.find(
      (s) =>
        (String(s.email || '').toLowerCase().trim() === cleanEmail ||
          normalizePhone(s.phone || '') === cleanPhone ||
          String(s.id || '').toLowerCase() === cleanEmail) &&
        (s.status === 'active' || !s.status)
    );

    if (staff) {
      let isStaffMatch = false;
      const staffHash = staff.passwordHash || staff.password_hash || staff.password;
      if (staffHash) {
        isStaffMatch = await compareAnyPasswordFormat(rawPassword, staffHash);
      }

      if (isStaffMatch) {
        clearRateLimit(rateLimitKey);
        const targetStaffPhone = normalizePhone(staff.phone) || '01619665875';
        const otpCode = generateOtp();
        const expiresAt = now + 15 * 60 * 1000;
        const tempAuthSession = '2fa_staff_' + now.toString(36) + Math.random().toString(36).substring(2, 8);

        await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', staff.id));
        await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).set({
          id: tempAuthSession,
          phone: targetStaffPhone,
          userId: staff.id,
          otp: otpCode,
          expiresAt,
          verified: false,
          createdAt: now,
        });

        const smsText = `Your Twing Hisabi OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
        await sendSmsNotification(targetStaffPhone, smsText);

        const maskedPhone =
          targetStaffPhone.length >= 11
            ? targetStaffPhone.substring(0, 3) + '****' + targetStaffPhone.substring(targetStaffPhone.length - 4)
            : targetStaffPhone;

        return res.json({
          requires2FA: true,
          role: 'staff',
          staffId: staff.id,
          staffName: staff.name,
          phone: targetStaffPhone,
          maskedPhone,
          message: `🔐 স্টাফ সিকিউরিটি 2FA: প্যানেলে প্রবেশের জন্য আপনার মোবাইলে (${maskedPhone}) ওটিপি কোড পাঠানো হয়েছে।`,
          twoFaSessionToken: tempAuthSession,
        });
      }
    }

    return res.status(401).json({ error: '❌ মোবাইল নম্বর অথবা গোপন পিন সঠিক নয়!' });
  } catch (err: any) {
    console.error('Login Error:', err);
    return res.status(500).json({ error: err.message || 'লগইনে সমস্যা হয়েছে' });
  }
});

/**
 * 3. Super Admin Login (Single Master Password + Mandatory 2FA OTP)
 */
router.post('/admin-login', async (req, res) => {
  try {
    const { email, password, identifier, phone } = req.body;

    let superAdminEmail = DEFAULT_ADMIN_EMAIL;
    let superAdminPhone = '01306908115';
    let superAdminHash = '';

    const adminSnap = await col(COLLECTIONS.USERS).doc('usr_super_admin').get();
    if (adminSnap.exists) {
      const row = adminSnap.data() || {};
      if (row.email) superAdminEmail = String(row.email).toLowerCase();
      if (row.phone) superAdminPhone = String(row.phone);
      if (row.passwordHash || row.password_hash) superAdminHash = String(row.passwordHash || row.password_hash);
    }

    const secCfg = await getSystemConfig<any>('super_admin_security');
    if (secCfg) {
      if (secCfg.email && !adminSnap.exists) superAdminEmail = String(secCfg.email).toLowerCase();
      if (secCfg.phone && !adminSnap.exists) superAdminPhone = String(secCfg.phone);
      if (!superAdminHash && (secCfg.passwordHash || secCfg.password_hash)) {
        superAdminHash = String(secCfg.passwordHash || secCfg.password_hash);
      }
    }

    const rateLimitKey = `admin_login_${superAdminEmail}_${req.ip}`;
    const rateLimit = checkRateLimit(rateLimitKey, 5, 15 * 60 * 1000);
    if (rateLimit.isBlocked) {
      return res.status(429).json({
        error: `⚠️ অতিরিক্ত ভুল চেষ্টার কারণে অ্যাডমিন লগইন সাময়িকভাবে লক করা হয়েছে। অনুগ্রহ করে ${Math.ceil(rateLimit.retryAfterSec / 60)} মিনিট পর চেষ্টা করুন।`,
      });
    }

    const rawId = (identifier || email || phone || '').trim();
    const cleanId = rawId.toLowerCase();
    const cleanPhone = normalizePhone(rawId);
    const cleanPassword = (password || '').trim();

    if (!cleanPassword) {
      return res.status(400).json({ error: 'সুপার অ্যাডমিন পাসওয়ার্ড প্রদান করুন' });
    }

    const isIdentifierMatch =
      !rawId ||
      cleanId === superAdminEmail.toLowerCase() ||
      cleanId === 'siftraihan@gmail.com' ||
      cleanId === 'siftibrahim@gmail.com' ||
      cleanId === DEFAULT_ADMIN_EMAIL.toLowerCase() ||
      cleanId === 'admin' ||
      cleanPhone === '01306908115' ||
      cleanPhone === normalizePhone(superAdminPhone) ||
      cleanPhone === '01619665875';

    if (!isIdentifierMatch) {
      return res.status(401).json({ error: '❌ ভুল সুপার অ্যাডমিন মোবাইল নম্বর বা ইমেইল!' });
    }

    const normalizedAdminPass = normalizeBanglaDigits(cleanPassword);
    let isCredentialValid = false;
    if (superAdminHash) {
      isCredentialValid =
        (await compareAnyPasswordFormat(cleanPassword, superAdminHash)) ||
        (await compareAnyPasswordFormat(normalizedAdminPass, superAdminHash));
    }

    if (!isCredentialValid) {
      return res.status(401).json({ error: '❌ সুপার অ্যাডমিন পাসওয়ার্ড সঠিক নয়।' });
    }

    clearRateLimit(rateLimitKey);

    const cleanAdminPhone = normalizePhone(superAdminPhone) || '01306908115';
    const otpCode = generateOtp();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const tempAuthSession = '2fa_' + now.toString(36) + Math.random().toString(36).substring(2, 8);

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin'));
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).set({
      id: tempAuthSession,
      phone: cleanAdminPhone,
      userId: 'usr_super_admin',
      otp: otpCode,
      expiresAt,
      verified: false,
      createdAt: now,
    });

    const smsText = `Your Twing Hisabi OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
    const smsRes = await sendSmsNotification(cleanAdminPhone, smsText);

    const maskedPhone =
      cleanAdminPhone.length >= 11
        ? cleanAdminPhone.substring(0, 3) + '****' + cleanAdminPhone.substring(cleanAdminPhone.length - 4)
        : cleanAdminPhone;

    return res.json({
      requires2FA: true,
      message: `🔐 সুপার অ্যাডমিন সিকিউরিটি 2FA: ড্যাশবোর্ডে প্রবেশের জন্য আপনার নিবন্ধিত মোবাইল নম্বরে (${maskedPhone}) একটি ওটিপি কোড পাঠানো হয়েছে।`,
      twoFaSessionToken: tempAuthSession,
      maskedPhone,
      superAdminEmail,
      gatewayResponse: smsRes.gatewayResponse,
    });
  } catch (err: any) {
    console.error('Admin Login Error:', err);
    return res.status(500).json({ error: 'অ্যাডমিন লগইনে ত্রুটি' });
  }
});

/**
 * 3.1 2FA OTP Verification & Dashboard Token Issuance (Super Admin & Staff)
 */
router.post('/admin-verify-2fa', async (req, res) => {
  try {
    const { otp, twoFaSessionToken, role, staffId, phone, trustDevice, deviceFingerprint, deviceName } = req.body;
    const cleanOtp = normalizeBanglaDigits((otp || '').trim());

    if (!cleanOtp) {
      return res.status(400).json({ error: 'অনুগ্রহ করে ৬-সংখ্যার OTP কোড লিখুন' });
    }

    const now = Date.now();
    const isStaff = role === 'staff' || Boolean(staffId);
    const cleanPhone = normalizePhone(phone) || (isStaff ? '' : '01306908115');
    const otpDocsSnap = await col(COLLECTIONS.PASSWORD_RESET_OTPS).get();
    const matchedOtpDoc = otpDocsSnap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .find(
        (o) =>
          (o.id === twoFaSessionToken ||
            o.userId === (staffId || (isStaff ? 'staff' : 'usr_super_admin')) ||
            (cleanPhone && o.phone === cleanPhone)) &&
          o.otp === cleanOtp &&
          Number(o.expiresAt || 0) > now
      );

    if (!matchedOtpDoc) {
      return res.status(400).json({
        error: '❌ ভুল অথবা মেয়াদোত্তীর্ণ 2FA OTP কোড! মোবাইলে আসা সঠিক কোডটি লিখুন।',
      });
    }

    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(matchedOtpDoc.id).set({ verified: true }, { merge: true });

    if (isStaff) {
      let staffData: any = null;
      if (staffId) {
        const sSnap = await col(COLLECTIONS.STAFF).doc(staffId).get();
        if (sSnap.exists) staffData = docToObject(sSnap);
      }
      if (!staffData) {
        staffData = {
          id: staffId || 'staff_1',
          name: 'স্টাফ মেম্বার',
          email: 'staff@twing.com',
          phone: cleanPhone || '01619665875',
          role: 'staff',
          permissions: ['canManageUsers', 'canManageSupport', 'canViewAuditLogs'],
        };
      }

      const permissions =
        typeof staffData.permissions === 'string'
          ? JSON.parse(staffData.permissions)
          : staffData.permissions || [];
      const token = generateToken({
        userId: staffData.id,
        email: staffData.email,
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

    const fingerprint = (deviceFingerprint || '').trim() || 'fp_' + Math.random().toString(36).substring(2, 10);
    if (trustDevice && fingerprint) {
      const trustedUntil = now + 90 * 86400000;
      const devId = 'dev_' + now.toString(36) + Math.random().toString(36).substring(2, 6);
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
      email: DEFAULT_ADMIN_EMAIL,
      role: 'super_admin',
      shopName: 'সুপার অ্যাডমিন ড্যাশবোর্ড',
    });

    return res.json({
      success: true,
      message: '✅ 2FA ভেরিফিকেশন সফল! সুপার অ্যাডমিন ড্যাশবোর্ডে প্রবেশ করছেন...',
      token,
      role: 'super_admin',
      deviceFingerprint: fingerprint,
      user: {
        id: 'usr_super_admin',
        name: 'সুপার অ্যাডমিন',
        email: DEFAULT_ADMIN_EMAIL,
        role: 'super_admin',
      },
    });
  } catch (err: any) {
    console.error('2FA verification error:', err);
    return res.status(500).json({ error: err.message || '2FA যাচাইকরণ ব্যর্থ হয়েছে' });
  }
});

/**
 * 3.2 Super Admin Direct Mobile OTP Login (Fixed Phone: 01306908115)
 */
router.post('/super-admin/send-login-otp', async (_req, res) => {
  try {
    const fixedPhone = '01306908115';
    const otpCode = generateOtp();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const sessionToken = 'sa_otp_' + now.toString(36) + Math.random().toString(36).substring(2, 8);

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin'));
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(sessionToken).set({
      id: sessionToken,
      phone: fixedPhone,
      userId: 'usr_super_admin',
      otp: otpCode,
      expiresAt,
      verified: false,
      createdAt: now,
    });

    const smsMessage = `Your Twing Hisabi Super Admin login OTP is ${otpCode}. Valid for 15 minutes. Do not share this code.`;
    await sendSmsNotification(fixedPhone, smsMessage);

    const maskedPhone = fixedPhone.substring(0, 3) + '****' + fixedPhone.substring(fixedPhone.length - 4);

    return res.json({
      success: true,
      phone: fixedPhone,
      maskedPhone,
      sessionToken,
      message: `✅ সুপার অ্যাডমিনের নির্দিষ্ট মোবাইল নম্বরে (${maskedPhone}) ৬ ডিজিটের লগইন OTP পাঠানো হয়েছে!`,
    });
  } catch (err: any) {
    console.error('Super Admin Send Login OTP Error:', err);
    return res.status(500).json({ error: err.message || 'OTP পাঠাতে সমস্যা হয়েছে' });
  }
});

/**
 * 3.3 Super Admin Verify Mobile OTP & Direct Login
 */
router.post('/super-admin/verify-login-otp', async (req, res) => {
  try {
    const { otp, sessionToken, deviceFingerprint, deviceName, trustDevice } = req.body;
    const cleanOtp = normalizeBanglaDigits((otp || '').trim());
    const fixedPhone = '01306908115';

    if (!cleanOtp) {
      return res.status(400).json({ error: 'অনুগ্রহ করে মোবাইলে আসা ৬-সংখ্যার OTP কোড লিখুন' });
    }

    const now = Date.now();
    const otpSnap = await col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin').get();
    const matched = otpSnap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .find(
        (o) =>
          (o.id === sessionToken || o.userId === 'usr_super_admin' || o.phone === fixedPhone) &&
          o.otp === cleanOtp &&
          Number(o.expiresAt || 0) > now
      );

    if (!matched) {
      return res.status(400).json({
        error: '❌ ভুল অথবা মেয়াদোত্তীর্ণ OTP কোড! মোবাইলে আসা সঠিক ৬ ডিজিটের কোডটি লিখুন।',
      });
    }

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin')).catch(() => {});

    const fingerprint = (deviceFingerprint || '').trim() || 'fp_' + Math.random().toString(36).substring(2, 10);
    if (trustDevice && fingerprint) {
      const trustedUntil = now + 90 * 86400000;
      const devId = 'dev_' + now.toString(36);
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

    const adminSnap = await col(COLLECTIONS.USERS).doc('usr_super_admin').get();
    const adminUser = adminSnap.exists ? adminSnap.data() || {} : {};
    const adminEmail = adminUser.email || 'siftraihan@gmail.com';

    const token = generateToken({
      userId: 'usr_super_admin',
      email: adminEmail,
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
        name: adminUser.name || 'সুপার অ্যাডমিন',
        email: adminEmail,
        phone: fixedPhone,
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
    const now = Date.now();

    const allStaff = await findAllStaff();
    const staff = allStaff.find(
      (s) =>
        (String(s.email || '').toLowerCase().trim() === cleanIdentifier ||
          normalizePhone(s.phone || '') === cleanPhone ||
          String(s.id || '').toLowerCase().trim() === cleanIdentifier) &&
        (s.status === 'active' || !s.status)
    );

    if (!staff) {
      return res.status(401).json({ error: '❌ স্টাফ অ্যাকাউন্ট খুঁজে পাওয়া যায়নি অথবা অ্যাকাউন্টটি নিষ্ক্রিয়।' });
    }

    const staffHash = staff.passwordHash || staff.password_hash || staff.password;
    const isMatch = staffHash ? await compareAnyPasswordFormat(password, staffHash) : false;

    if (!isMatch) {
      return res.status(401).json({ error: '❌ ভুল স্টাফ পাসওয়ার্ড!' });
    }

    const targetStaffPhone = normalizePhone(staff.phone) || '01619665875';
    const otpCode = generateOtp();
    const expiresAt = now + 15 * 60 * 1000;
    const tempAuthSession = '2fa_staff_' + now.toString(36) + Math.random().toString(36).substring(2, 8);

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', staff.id));
    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(tempAuthSession).set({
      id: tempAuthSession,
      phone: targetStaffPhone,
      userId: staff.id,
      otp: otpCode,
      expiresAt,
      verified: false,
      createdAt: now,
    });

    const smsText = `Your Twing Hisabi OTP is ${otpCode}. Valid for 15 minutes. Do not share this OTP with anyone.`;
    const smsRes = await sendSmsNotification(targetStaffPhone, smsText);

    const maskedPhone =
      targetStaffPhone.length >= 11
        ? targetStaffPhone.substring(0, 3) + '****' + targetStaffPhone.substring(targetStaffPhone.length - 4)
        : targetStaffPhone;

    return res.json({
      requires2FA: true,
      role: 'staff',
      staffId: staff.id,
      staffName: staff.name,
      phone: targetStaffPhone,
      maskedPhone,
      message: `🔐 স্টাফ সিকিউরিটি 2FA: প্যানেলে প্রবেশের জন্য আপনার মোবাইলে (${maskedPhone}) ওটিপি কোড পাঠানো হয়েছে।`,
      twoFaSessionToken: tempAuthSession,
      isSimulated: smsRes.isSimulated,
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

    if (userRole === 'staff' || userRole === 'manager') {
      const staffSnap = await col(COLLECTIONS.STAFF).doc(userId).get();
      if (staffSnap.exists) {
        const s = staffSnap.data() || {};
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
    }

    const userSnap = await col(COLLECTIONS.USERS).doc(userId).get();
    if (userSnap.exists) {
      const u = docToObject(userSnap)!;
      const isSuperAdminAccount =
        u.id === 'usr_super_admin' ||
        (u.email && (u.email.toLowerCase() === 'siftibrahim@gmail.com' || u.email.toLowerCase() === 'admin@twing.com')) ||
        (u.phone &&
          (u.phone === '01306908115' ||
            String(u.phone).replace(/\D/g, '') === '01306908115' ||
            u.phone === '01619665875' ||
            String(u.phone).replace(/\D/g, '') === '01619665875'));

      const effectiveRole = isSuperAdminAccount ? 'super_admin' : 'user';
      if (u.role !== effectiveRole) {
        col(COLLECTIONS.USERS).doc(u.id).set({ role: effectiveRole }, { merge: true }).catch(() => {});
      }

      let syncedSub = {
        subscriptionPlan: u.subscriptionPlan,
        subscriptionStatus: u.subscriptionStatus,
        subscriptionExpiresAt: Number(u.subscriptionExpiresAt || 0),
      };
      try {
        syncedSub = await SubscriptionEngine.recalculateAndSyncUserSubscription(userId);
      } catch {}

      return res.json({
        user: {
          ...stripSensitiveUserFields(u),
          id: u.id,
          name: u.name,
          phone: u.phone,
          email: u.email,
          shopName: u.shopName,
          businessType: u.businessType,
          address: u.address,
          role: effectiveRole,
          status: u.status,
          subscriptionPlan: syncedSub.subscriptionPlan,
          subscriptionStatus: syncedSub.subscriptionStatus,
          subscriptionExpiresAt: syncedSub.subscriptionExpiresAt,
        },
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

    return res.json({ user: req.user });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * 6. Change Password Directly (Authenticated or Admin)
 */
router.post('/change-password', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { email, newPassword, newPin, pin } = req.body;
    const targetSecret = (newPassword || newPin || pin || '').trim();
    if (!email || !targetSecret) {
      return res.status(400).json({ error: 'ইমেইল এবং নতুন গোপন পিন (PIN) আবশ্যক' });
    }
    if (targetSecret.length < 4) {
      return res.status(400).json({ error: 'গোপন পিন কমপক্ষে ৪ সংখ্যার হতে হবে' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const isSuperAdminTargetEmail = SUPER_ADMIN_EMAILS.includes(cleanEmail) || cleanEmail === 'admin@twing.com' || cleanEmail === 'siftibrahim@gmail.com';
    const isCallerSuperAdmin = req.user?.role === 'super_admin' || req.user?.userId === 'usr_super_admin';

    if (!isCallerSuperAdmin && req.user?.email?.toLowerCase() !== cleanEmail) {
      return res.status(403).json({ error: '❌ এই অ্যাকাউন্টের পিন পরিবর্তনের অনুমতি নেই' });
    }

    const newHash = await bcrypt.hash(targetSecret, 10);
    const allUsers = await findAllUsers();
    const matchedUser = allUsers.find((u) => String(u.email || '').toLowerCase().trim() === cleanEmail);

    if (matchedUser) {
      if (matchedUser.id === 'usr_super_admin' && !isSuperAdminTargetEmail) {
        return res.status(403).json({ error: '❌ এই অ্যাকাউন্টের পিন পরিবর্তনের অনুমতি নেই' });
      }
      await col(COLLECTIONS.USERS).doc(matchedUser.id).set({ passwordHash: newHash }, { merge: true });
    } else if (isSuperAdminTargetEmail && isCallerSuperAdmin) {
      await col(COLLECTIONS.USERS).doc('usr_super_admin').set(
        {
          id: 'usr_super_admin',
          name: 'ইব্রাহিম খলিল',
          email: cleanEmail,
          phone: '01306908115',
          shopName: 'TWING হিসাবি',
          passwordHash: newHash,
          role: 'super_admin',
          status: 'active',
        },
        { merge: true }
      );
    }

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
 * 7. Send Mobile SMS OTP for Password Reset (User & Super Admin)
 */
router.post('/send-reset-otp', async (req, res) => {
  try {
    const { phone, identifier } = req.body;
    const rawTarget = (phone || identifier || '').trim();

    if (!rawTarget) {
      return res.status(400).json({ error: 'অনুগ্রহ করে আপনার রেজিস্টার্ড মোবাইল নম্বর বা ইমেইল লিখুন' });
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

    const isSuperAdmin = isSuperAdminIdentifierOrPhone(rawTarget);
    let targetUser: any = null;

    if (isSuperAdmin) {
      const adminSnap = await col(COLLECTIONS.USERS).doc('usr_super_admin').get();
      const adminData = adminSnap.exists ? adminSnap.data() || {} : {};
      targetUser = {
        id: 'usr_super_admin',
        name: adminData.name || 'সুপার অ্যাডমিন',
        phone: adminData.phone || '01306908115',
        email: cleanEmail.includes('@') ? cleanEmail : adminData.email || 'siftraihan@gmail.com',
        role: 'super_admin',
      };
    } else {
      const clean10 = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : cleanPhone;
      const allUsers = await findAllUsers();
      targetUser = allUsers
        .filter((u) => u.id !== 'usr_super_admin')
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
        const allStaff = await findAllStaff();
        targetUser = allStaff.find((s) => {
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
    }

    if (!targetUser) {
      return res.status(404).json({
        error: `❌ "${rawTarget}" তথ্য দিয়ে কোনো নিবন্ধিত অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে আপনার সঠিক রেজিস্টার্ড মোবাইল নম্বর দিন।`,
      });
    }

    let recipientPhone = normalizePhone(targetUser.phone) || cleanPhone;
    if (recipientPhone.length === 10 && !recipientPhone.startsWith('0')) {
      recipientPhone = '0' + recipientPhone;
    }
    if (isSuperAdmin) {
      recipientPhone = targetUser.phone || '01306908115';
    }
    if (!recipientPhone || recipientPhone.length < 11) {
      recipientPhone = isSuperAdmin ? '01306908115' : cleanPhone;
    }

    const otpCode = generateOtp();
    const now = Date.now();
    const expiresAt = now + 15 * 60 * 1000;
    const otpId = 'otp_' + now.toString(36) + Math.random().toString(36).substring(2, 6);

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', recipientPhone)).catch(() => {});
    if (isSuperAdmin) {
      await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin')).catch(() => {});
    }

    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(otpId).set({
      id: otpId,
      phone: recipientPhone,
      userId: targetUser.id || (isSuperAdmin ? 'usr_super_admin' : 'unknown'),
      otp: otpCode,
      expiresAt,
      verified: false,
      createdAt: now,
    });

    const smsMessage = `Your Twing Hisabi password reset OTP is ${otpCode}. Valid for 15 minutes. Do not share with anyone.`;
    await sendSmsNotification(recipientPhone, smsMessage);

    const maskedPhone =
      recipientPhone.length >= 11
        ? recipientPhone.substring(0, 3) + '****' + recipientPhone.substring(recipientPhone.length - 4)
        : recipientPhone;

    return res.json({
      success: true,
      message: `✅ আপনার নিবন্ধিত মোবাইল নম্বর (${maskedPhone})-এ ৬-সংখ্যার OTP কোড সফলভাবে পাঠানো হয়েছে!`,
      sessionToken: otpId,
      maskedPhone,
      phone: recipientPhone,
      isSuperAdmin,
    });
  } catch (err: any) {
    console.error('Send Reset OTP Error:', err);
    return res.status(500).json({ error: err.message || 'ওটিপি পাঠাতে ব্যর্থ হয়েছে। পুনরায় চেষ্টা করুন।' });
  }
});

/**
 * 8. Verify Mobile SMS OTP
 */
router.post('/verify-reset-otp', async (req, res) => {
  try {
    const { phone, identifier, otp } = req.body;
    const rawTarget = (phone || identifier || '').trim();
    const cleanPhone = normalizePhone(rawTarget);
    const cleanOtp = normalizeBanglaDigits((otp || '').trim());

    if (!cleanOtp) {
      return res.status(400).json({ error: '৬-সংখ্যার OTP কোড প্রদান করুন' });
    }

    const isSuperAdmin = isSuperAdminIdentifierOrPhone(rawTarget);
    const now = Date.now();
    const snap = await col(COLLECTIONS.PASSWORD_RESET_OTPS).get();
    const otpRecord = snap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .find((o) => {
        const matchTarget =
          (isSuperAdmin && (o.userId === 'usr_super_admin' || o.phone === '01306908115')) ||
          o.phone === cleanPhone ||
          o.phone === rawTarget ||
          (cleanPhone.length >= 10 && normalizePhone(o.phone || '') === cleanPhone);
        return matchTarget && o.otp === cleanOtp && Number(o.expiresAt || 0) > now;
      });

    if (!otpRecord) {
      return res.status(400).json({
        error: '❌ ভুল অথবা মেয়াদোত্তীর্ণ OTP কোড! মোবাইলে পাওয়া সঠিক ৬-সংখ্যার কোডটি লিখুন।',
      });
    }

    await col(COLLECTIONS.PASSWORD_RESET_OTPS).doc(otpRecord.id).set({ verified: true }, { merge: true });
    const resetSessionToken = 'rst_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 8);

    return res.json({
      success: true,
      message: '✅ OTP কোড সফলভাবে যাচাই হয়েছে! এবার আপনার নতুন পাসওয়ার্ড লিখুন।',
      resetSessionToken,
      phone: isSuperAdmin ? '01306908115' : cleanPhone || rawTarget,
      isSuperAdmin,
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
    const { phone, identifier, otp, newPassword } = req.body;
    const rawTarget = (phone || identifier || '').trim();
    const cleanPhone = normalizePhone(rawTarget);
    const cleanOtp = normalizeBanglaDigits((otp || '').trim());
    const cleanNewPassword = normalizeBanglaDigits((newPassword || '').trim());

    if (!cleanPhone && !rawTarget) {
      return res.status(400).json({ error: 'মোবাইল নম্বর বা ইমেইল আবশ্যক' });
    }
    if (!cleanNewPassword || cleanNewPassword.length < 4) {
      return res.status(400).json({ error: 'নতুন পাসওয়ার্ড বা পিন ন্যূনতম ৪ অক্ষরের হতে হবে' });
    }

    const isSuperAdmin = isSuperAdminIdentifierOrPhone(rawTarget);
    const now = Date.now();
    const otpSnap = await col(COLLECTIONS.PASSWORD_RESET_OTPS).get();
    const matchedOtp = otpSnap.docs
      .map((d) => docToObject(d)!)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      .find((o) => {
        const matchTarget =
          (isSuperAdmin && (o.userId === 'usr_super_admin' || o.phone === '01306908115')) ||
          o.phone === cleanPhone ||
          o.phone === rawTarget ||
          (cleanPhone.length >= 10 && normalizePhone(o.phone || '') === cleanPhone);
        return matchTarget && (o.otp === cleanOtp || o.verified === true) && Number(o.expiresAt || 0) > now - 30 * 60 * 1000;
      });

    if (!matchedOtp) {
      return res.status(400).json({ error: '❌ অনুগ্রহ করে প্রথমে ওটিপি (OTP) যাচাই করুন।' });
    }

    const newHash = await bcrypt.hash(cleanNewPassword, 10);
    const cleanEmail = rawTarget.toLowerCase();
    let updatedUser: any = null;

    if (isSuperAdmin) {
      await col(COLLECTIONS.USERS).doc('usr_super_admin').set(
        {
          id: 'usr_super_admin',
          passwordHash: newHash,
          lastActiveAt: now,
          role: 'super_admin',
        },
        { merge: true }
      );
      const secExisting = (await getSystemConfig<any>('super_admin_security')) || {};
      await setSystemConfig(
        'super_admin_security',
        { ...secExisting, password_hash: newHash, passwordHash: newHash, updated_at: now },
        'password_reset'
      );
      updatedUser = { id: 'usr_super_admin', role: 'super_admin' };
    } else {
      const clean10 = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : '';
      const allUsers = await findAllUsers();
      const candidates = allUsers.filter((u) => {
        if (u.id === 'usr_super_admin' || u.role === 'super_admin') return false;
        const uPhone = normalizePhone(u.phone || '');
        const uEmail = (u.email || '').toLowerCase().trim();
        return (
          (cleanPhone && uPhone === cleanPhone) ||
          (clean10 && uPhone.endsWith(clean10)) ||
          u.phone === rawTarget ||
          (cleanEmail && uEmail === cleanEmail)
        );
      });

      for (const u of candidates) {
        await col(COLLECTIONS.USERS).doc(u.id).set(
          { passwordHash: newHash, role: 'user', lastActiveAt: now },
          { merge: true }
        );
        updatedUser = u;
      }
    }

    if (!updatedUser) {
      return res.status(404).json({
        error: '❌ কোনো ব্যবহারকারী অ্যাকাউন্ট পাওয়া যায়নি। অনুগ্রহ করে সঠিক তথ্য দিন।',
      });
    }

    await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('phone', '==', cleanPhone || rawTarget)).catch(() => {});
    if (isSuperAdmin) {
      await deleteDocsByQuery(col(COLLECTIONS.PASSWORD_RESET_OTPS).where('userId', '==', 'usr_super_admin')).catch(() => {});
    }

    return res.json({
      success: true,
      message: isSuperAdmin
        ? '🎉 সুপার অ্যাডমিন পাসওয়ার্ড সফলভাবে পরিবর্তিত হয়েছে! নতুন পাসওয়ার্ড দিয়ে প্যানেলে লগইন করুন।'
        : '🎉 পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে! আপনার নতুন পাসওয়ার্ড দিয়ে নিজের দোকান অ্যাকাউন্টে লগইন করুন।',
      phone: isSuperAdmin ? '01306908115' : cleanPhone,
      isSuperAdmin,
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
 * 11. Synchronize Client-Side Offline User to Server Store (Firestore)
 */
router.post('/sync-offline-user', async (req, res) => {
  try {
    const { user, pin, password } = req.body;
    if (!user || !user.phone) {
      return res.status(400).json({ error: 'ইউজার ডাটা আবশ্যক' });
    }
    const cleanPhone = normalizePhone(user.phone);
    if (!cleanPhone) {
      return res.status(400).json({ error: 'সঠিক মোবাইল নম্বর আবশ্যক' });
    }

    const rawPass = (password || pin || user.password || user.pin || '').trim();
    let passHash = user.passwordHash || user.password_hash || '';
    if (!passHash && rawPass) {
      passHash = await bcrypt.hash(normalizeBanglaDigits(rawPass), 10);
    }

    const allUsers = await findAllUsers();
    const existing = allUsers.find((u) => normalizePhone(u.phone || '') === cleanPhone || u.id === user.id);

    if (!existing) {
      const uid = user.id || 'usr_' + Date.now().toString(36);
      const { password: _pw, pin: _pn, password_hash: _ph, ...restUser } = user;
      await col(COLLECTIONS.USERS).doc(uid).set(
        {
          ...restUser,
          id: uid,
          phone: cleanPhone,
          email: user.email || `${cleanPhone}@twing.com`,
          passwordHash: passHash,
          role: user.role === 'super_admin' ? 'user' : user.role || 'user',
          registeredAt: user.registeredAt || Date.now(),
          lastActiveAt: Date.now(),
        },
        { merge: true }
      );
    } else if (passHash && !existing.passwordHash && !existing.password_hash) {
      await col(COLLECTIONS.USERS).doc(existing.id).set({ passwordHash: passHash }, { merge: true });
    }

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
