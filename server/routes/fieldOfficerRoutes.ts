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
 * GET /api/field-officers/activity-summary - Owner gets live per-officer collection & disbursement summary
 */
router.get('/activity-summary', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'শুধুমাত্র সমিতি মালিক মাঠকর্মীদের রিপোর্ট দেখতে পারবেন' });
    }

    const ownerUserId = getEffectiveTenantUserId(req.user);
    const today = new Date().toISOString().split('T')[0];

    const [foSnap, txSnap] = await Promise.all([
      col(COLLECTIONS.FIELD_OFFICERS).where('ownerUserId', '==', ownerUserId).get(),
      col(COLLECTIONS.TRANSACTIONS).where('userId', '==', ownerUserId).get(),
    ]);

    const officers = foSnap.docs.map((d) => stripSensitiveUserFields(docToObject<any>(d)!)).filter(Boolean);
    const txs = txSnap.docs.map((d) => docToObject<any>(d)!).filter(Boolean);

    const summaryByOfficer = officers.map((fo: any) => {
      const myTxs = txs.filter((tx: any) => tx.recordedById === fo.id);
      const todayTxs = myTxs.filter((tx: any) => String(tx.date || '').slice(0, 10) === today);

      const calcCollected = (list: any[]) =>
        list.reduce((sum, tx) => {
          const inst = tx.type === 'payment' ? Number(tx.amount || 0) : 0;
          const sav = Math.max(0, Number(tx.savingsAmount || 0));
          const dps = Math.max(0, Number(tx.dpsAmount || 0));
          const fdr = Math.max(0, Number(tx.fdrAmount || 0));
          const sh = Math.max(0, Number(tx.shareAmount || 0));
          const fee = Math.max(0, Number(tx.feeAmount || 0));
          const fine = Math.max(0, Number(tx.fineAmount || 0));
          const divSkip = tx.txSubType === 'profit_dividend' ? 0 : sav + dps + fdr + sh + fee + fine;
          return sum + inst + divSkip;
        }, 0);

      const calcDisbursed = (list: any[]) =>
        list.reduce((sum, tx) => (tx.type === 'sale' ? sum + Number(tx.amount || 0) : sum), 0);

      return {
        officerId: fo.id,
        name: fo.name,
        phone: fo.phone,
        status: fo.status || 'active',
        assignedCenters: Array.isArray(fo.assignedCenters) ? fo.assignedCenters : [],
        canDisburseLoan: Boolean(fo.canDisburseLoan),
        canWithdrawSavings: Boolean(fo.canWithdrawSavings),
        todayCollection: calcCollected(todayTxs),
        todayDisbursed: calcDisbursed(todayTxs),
        todayTxCount: todayTxs.length,
        totalCollection: calcCollected(myTxs),
        totalDisbursed: calcDisbursed(myTxs),
        totalTxCount: myTxs.length,
        lastTxAt: myTxs.reduce((max, tx) => Math.max(max, Number(tx.createdAt || 0)), 0),
      };
    });

    const ownerTxs = txs.filter((tx: any) => !tx.recordedByRole || tx.recordedByRole === 'owner');
    const ownerTodayTxs = ownerTxs.filter((tx: any) => String(tx.date || '').slice(0, 10) === today);
    const ownerTodayCollection = ownerTodayTxs.reduce(
      (sum, tx) => sum + (tx.type === 'payment' ? Number(tx.amount || 0) : 0),
      0
    );

    return res.json({
      summaryByOfficer,
      ownerTodayCollection,
      ownerTodayTxCount: ownerTodayTxs.length,
      today,
    });
  } catch (err: any) {
    console.error('Error computing field officer activity summary:', err);
    return res.status(500).json({ error: err.message || 'মাঠকর্মী রিপোর্ট তৈরি করতে সমস্যা হয়েছে' });
  }
});

/**
 * PATCH /api/field-officers/:id/quick-control - Owner instant toggle (status / loan / savings / centers)
 */
router.patch('/:id/quick-control', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী অ্যাকাউন্ট থেকে অনুমতি পরিবর্তন করা যাবে না' });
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

    const { status, canDisburseLoan, canWithdrawSavings, assignedCenters } = req.body || {};
    const updates: Record<string, any> = { updatedAt: Date.now() };
    if (status === 'active' || status === 'inactive') updates.status = status;
    if (canDisburseLoan !== undefined) updates.canDisburseLoan = Boolean(canDisburseLoan);
    if (canWithdrawSavings !== undefined) updates.canWithdrawSavings = Boolean(canWithdrawSavings);
    if (assignedCenters !== undefined) {
      updates.assignedCenters = Array.isArray(assignedCenters)
        ? Array.from(new Set(assignedCenters.map((c: any) => String(c || '').trim()).filter(Boolean)))
        : [];
    }

    await officerRef.set(updates, { merge: true });
    const updatedSnap = await officerRef.get();
    return res.json({
      message: '✅ মাঠকর্মীর নিয়ন্ত্রণ ও অনুমতি তাৎক্ষণিকভাবে আপডেট হয়েছে',
      fieldOfficer: stripSensitiveUserFields(docToObject<any>(updatedSnap)!),
    });
  } catch (err: any) {
    console.error('Error quick-controlling field officer:', err);
    return res.status(500).json({ error: err.message || 'কন্ট্রোল আপডেট করতে সমস্যা হয়েছে' });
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
