import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import {
  COLLECTIONS,
  col,
  docToObject,
  stripSensitiveUserFields,
} from '../db';
import {
  AuthenticatedRequest,
  authenticateUser,
  isFieldOfficer,
  getEffectiveTenantUserId,
} from '../authMiddleware';

const router = Router();
router.use(authenticateUser);

function normalizeBdPhone(raw: string): string {
  const bangla = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const eng = String(raw || '').replace(/[০-৯]/g, (d) => {
    const idx = bangla.indexOf(d);
    return idx > -1 ? String(idx) : d;
  });
  let digits = eng.replace(/\D/g, '');
  if (digits.startsWith('8801') && digits.length >= 13) {
    digits = digits.slice(2);
  }
  return digits;
}

/**
 * GET /api/field-officers - List all field officers owned by current store/somity owner
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী অ্যাকাউন্ট থেকে কর্মকর্তা তালিকা দেখা অনুমোদিত নয়' });
    }

    const ownerUserId = getEffectiveTenantUserId(req.user);
    const snap = await col(COLLECTIONS.FIELD_OFFICERS)
      .where('ownerUserId', '==', ownerUserId)
      .get();

    const fieldOfficers = snap.docs
      .map((d) => stripSensitiveUserFields(docToObject<any>(d)!))
      .filter(Boolean)
      .sort((a: any, b: any) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));

    return res.json({ fieldOfficers });
  } catch (err: any) {
    console.error('Error fetching field officers:', err);
    return res.status(500).json({ error: err.message || 'মাঠকর্মী তালিকা আনতে সমস্যা হয়েছে' });
  }
});

/**
 * POST /api/field-officers - Create or update a field officer (Owner only)
 */
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী অ্যাকাউন্ট থেকে মাঠকর্মী তৈরি বা পরিবর্তন করা যাবে না' });
    }

    const ownerUserId = getEffectiveTenantUserId(req.user);
    const {
      id,
      name,
      phone,
      password,
      assignedCenters,
      canDisburseLoan,
      canWithdrawSavings,
      status,
    } = req.body || {};

    const cleanName = String(name || '').trim();
    const cleanPhone = normalizeBdPhone(phone || '');

    if (!cleanName) {
      return res.status(400).json({ error: 'মাঠকর্মীর নাম আবশ্যক' });
    }
    if (!/^01[3-9]\d{8}$/.test(cleanPhone)) {
      return res.status(400).json({ error: 'সঠিক ১১-সংখ্যার মোবাইল নম্বর দিন (যেমন: 017XXXXXXXX)' });
    }

    const officerId =
      id && String(id).trim()
        ? String(id).trim()
        : `fo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    const officerRef = col(COLLECTIONS.FIELD_OFFICERS).doc(officerId);
    const existingSnap = await officerRef.get();

    if (existingSnap.exists && existingSnap.data()?.ownerUserId !== ownerUserId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }

    const isUpdate = existingSnap.exists;
    const rawPassword = String(password || '').trim();
    if (!isUpdate && rawPassword.length < 4) {
      return res.status(400).json({ error: 'নতুন মাঠকর্মীর জন্য কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড/পিন দিন' });
    }
    if (isUpdate && rawPassword && rawPassword.length < 4) {
      return res.status(400).json({ error: 'পাসওয়ার্ড/পিন কমপক্ষে ৪ অক্ষরের হতে হবে' });
    }

    // Check global phone uniqueness across field officers & regular users so login never collides
    const [existingFoByPhone, existingUserByPhone] = await Promise.all([
      col(COLLECTIONS.FIELD_OFFICERS).where('phone', '==', cleanPhone).get(),
      col(COLLECTIONS.USERS).where('phone', '==', cleanPhone).get(),
    ]);

    const duplicateFo = existingFoByPhone.docs.find((d) => d.id !== officerId);
    if (duplicateFo) {
      return res.status(400).json({ error: 'এই মোবাইল নম্বরে ইতিমধ্যে আরেকজন মাঠকর্মী অ্যাকাউন্ট রয়েছে!' });
    }
    if (!existingUserByPhone.empty) {
      return res.status(400).json({ error: 'এই মোবাইল নম্বরে ইতিমধ্যে একটি দোকান/সমিতি মূল অ্যাকাউন্ট রয়েছে!' });
    }

    const cleanCenters = Array.isArray(assignedCenters)
      ? Array.from(new Set(assignedCenters.map((c: any) => String(c || '').trim()).filter(Boolean)))
      : typeof assignedCenters === 'string'
      ? Array.from(new Set(assignedCenters.split(',').map((c) => c.trim()).filter(Boolean)))
      : [];

    const now = Date.now();
    const existingData = isUpdate ? existingSnap.data() || {} : {};
    const passwordHash = rawPassword
      ? await bcrypt.hash(rawPassword, 10)
      : existingData.passwordHash || '';

    if (!passwordHash) {
      return res.status(400).json({ error: 'মাঠকর্মীর পাসওয়ার্ড/পিন সেট করুন' });
    }

    const officerDoc = {
      id: officerId,
      ownerUserId,
      name: cleanName,
      phone: cleanPhone,
      passwordHash,
      assignedCenters: cleanCenters,
      canDisburseLoan: Boolean(canDisburseLoan),
      canWithdrawSavings: Boolean(canWithdrawSavings),
      status: status === 'inactive' ? 'inactive' : 'active',
      createdAt: Number(existingData.createdAt || now),
      updatedAt: now,
    };

    await officerRef.set(officerDoc, { merge: true });

    return res.json({
      message: isUpdate ? '✅ মাঠকর্মীর তথ্য আপডেট হয়েছে' : '✅ নতুন মাঠকর্মী অ্যাকাউন্ট তৈরি হয়েছে',
      fieldOfficer: stripSensitiveUserFields(officerDoc),
    });
  } catch (err: any) {
    console.error('Error saving field officer:', err);
    return res.status(500).json({ error: err.message || 'মাঠকর্মী সংরক্ষণে ত্রুটি' });
  }
});

/**
 * DELETE /api/field-officers/:id - Delete a field officer (Owner only)
 */
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী অ্যাকাউন্ট থেকে এটি মুছে ফেলা অনুমোদিত নয়' });
    }

    const ownerUserId = getEffectiveTenantUserId(req.user);
    const officerRef = col(COLLECTIONS.FIELD_OFFICERS).doc(req.params.id);
    const snap = await officerRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'মাঠকর্মী খুঁজে পাওয়া যায়নি' });
    }
    if (snap.data()?.ownerUserId !== ownerUserId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }

    await officerRef.delete();
    return res.json({ message: '✅ মাঠকর্মী অ্যাকাউন্ট মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    console.error('Error deleting field officer:', err);
    return res.status(500).json({ error: err.message || 'মুছে ফেলতে সমস্যা হয়েছে' });
  }
});

export default router;
