import { Router, Response } from 'express';
import { COLLECTIONS, col, docToObject, ensureUserDoc } from '../db';
import {
  AuthenticatedRequest,
  authenticateUser,
  getEffectiveTenantUserId,
  isFieldOfficer,
} from '../authMiddleware';

const router = Router();
router.use(authenticateUser);

/**
 * GET /api/expenses
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.EXPENSES).where('userId', '==', userId).get();
    const expenses = snap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => ({
        id: row.id,
        type: row.type,
        category: row.category,
        amount: Number(row.amount) || 0,
        description: row.description || '',
        date: row.date,
        time: row.time,
        ...(row.isAutoSomity ? { isAutoSomity: true } : {}),
        ...(row.linkedTxId ? { linkedTxId: row.linkedTxId } : {}),
        ...(row.recordedById ? { recordedById: row.recordedById } : {}),
        ...(row.recordedByName ? { recordedByName: row.recordedByName } : {}),
        ...(row.recordedByRole ? { recordedByRole: row.recordedByRole } : {}),
        createdAt: Number(row.createdAt) || 0,
      }))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    return res.json({ expenses });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/expenses - Add or update expense
 */
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { id, type, category, amount, description, date, time, title, isAutoSomity, linkedTxId } = req.body;
    const expId = id || 'exp_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const now = Date.now();
    const cleanAmount = parseFloat(amount) || 0;

    if (isFieldOfficer(req.user) && !isAutoSomity) {
      return res.status(403).json({ error: 'মাঠকর্মী ম্যানুয়াল ক্যাশবুক খরচ/আয় যোগ করতে পারবেন না' });
    }

    await ensureUserDoc(userId, {
      name: req.user?.name,
      email: req.user?.email,
      phone: req.user?.phone,
      shopName: req.user?.shopName,
    });

    const expRef = col(COLLECTIONS.EXPENSES).doc(expId);
    const existing = await expRef.get();
    if (existing.exists && existing.data()?.userId && existing.data()?.userId !== userId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }

    const createdAt = existing.exists ? Number(existing.data()?.createdAt || now) : now;
    await expRef.set(
      {
        id: expId,
        userId,
        title: (title || description || category || type || 'খরচ/আয়').slice(0, 200),
        type: type || 'expense',
        category: category || 'অন্যান্য',
        amount: cleanAmount,
        description: description || '',
        date: date || new Date().toISOString().split('T')[0],
        time: time || new Date().toLocaleTimeString(),
        ...(isAutoSomity ? { isAutoSomity: true } : {}),
        ...(linkedTxId ? { linkedTxId: String(linkedTxId).slice(0, 160) } : {}),
        recordedById: existing.exists && existing.data()?.recordedById ? existing.data()?.recordedById : req.user?.userId || userId,
        recordedByName:
          existing.exists && existing.data()?.recordedByName
            ? existing.data()?.recordedByName
            : req.user?.name || (isFieldOfficer(req.user) ? 'মাঠকর্মী' : 'মালিক'),
        recordedByRole:
          existing.exists && existing.data()?.recordedByRole
            ? existing.data()?.recordedByRole
            : isFieldOfficer(req.user)
            ? 'field_officer'
            : 'owner',
        createdAt,
      },
      { merge: true }
    );

    return res.json({ message: '✅ খরচ/আয় সংরক্ষিত হয়েছে', id: expId });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * DELETE /api/expenses/:id
 */
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী ক্যাশবুক এন্ট্রি মুছতে পারবেন না' });
    }
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const expId = req.params.id;
    const expRef = col(COLLECTIONS.EXPENSES).doc(expId);
    const existing = await expRef.get();
    if (existing.exists && existing.data()?.userId !== userId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }
    if (existing.exists) {
      await expRef.delete();
    }

    return res.json({ message: '✅ এন্ট্রি মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
