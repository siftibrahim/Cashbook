import { Router, Response } from 'express';
import { COLLECTIONS, col, docToObject, ensureUserDoc } from '../db';
import { AuthenticatedRequest, authenticateUser } from '../authMiddleware';

const router = Router();
router.use(authenticateUser);

/**
 * GET /api/expenses
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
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
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { id, type, category, amount, description, date, time, title } = req.body;
    const expId = id || 'exp_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const now = Date.now();
    const cleanAmount = parseFloat(amount) || 0;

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
    const userId = req.user?.userId;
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
