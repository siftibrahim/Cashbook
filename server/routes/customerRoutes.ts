import { Router, Response } from 'express';
import {
  COLLECTIONS,
  col,
  docToObject,
  ensureUserDoc,
  deleteDocsByQuery,
} from '../db';
import { AuthenticatedRequest, authenticateUser } from '../authMiddleware';

const router = Router();

// Protect all customer routes with user authentication
router.use(authenticateUser);

/**
 * GET /api/customers - List all customers for logged in user
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.CUSTOMERS).where('userId', '==', userId).get();
    const customers = snap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => ({
        id: row.id,
        name: row.name,
        phone: row.phone || '',
        address: row.address || '',
        balance: Number(row.balance) || 0,
        category: row.category || 'regular',
        creditLimit: Number(row.creditLimit) || 10000,
        notes: row.notes || '',
        ...(row.memberNo ? { memberNo: row.memberNo } : {}),
        ...(row.installmentFrequency ? { installmentFrequency: row.installmentFrequency } : {}),
        ...(row.installmentAmount !== undefined ? { installmentAmount: Number(row.installmentAmount) || 0 } : {}),
        ...(row.savingsBalance !== undefined ? { savingsBalance: Number(row.savingsBalance) || 0 } : {}),
        ...(row.nextInstallmentDate ? { nextInstallmentDate: row.nextInstallmentDate } : {}),
        ...(row.partyShopName ? { partyShopName: row.partyShopName } : {}),
        ...(row.srName ? { srName: row.srName } : {}),
        createdAt: Number(row.createdAt) || 0,
        updatedAt: Number(row.updatedAt) || 0,
      }))
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    return res.json({ customers });
  } catch (err: any) {
    console.error('Error fetching customers:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/customers - Add or Update Customer
 */
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const {
      id,
      name,
      phone,
      address,
      balance,
      category,
      creditLimit,
      notes,
      memberNo,
      installmentFrequency,
      installmentAmount,
      savingsBalance,
      nextInstallmentDate,
      partyShopName,
      srName,
    } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'নাম আবশ্যক' });
    }

    const customerId = id || 'cust_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const now = Date.now();
    const cleanBalance = parseFloat(balance) || 0;
    const cleanCreditLimit = parseFloat(creditLimit) || 10000;

    await ensureUserDoc(userId, {
      name: req.user?.name,
      email: req.user?.email,
      phone: req.user?.phone,
      shopName: req.user?.shopName,
    });

    const custRef = col(COLLECTIONS.CUSTOMERS).doc(customerId);
    const existingSnap = await custRef.get();
    if (existingSnap.exists && existingSnap.data()?.userId && existingSnap.data()?.userId !== userId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }

    const createdAt = existingSnap.exists ? Number(existingSnap.data()?.createdAt || now) : now;
    const custData: Record<string, any> = {
      id: customerId,
      userId,
      name: String(name).trim(),
      phone: phone || '',
      address: address || '',
      balance: cleanBalance,
      category: category || 'regular',
      creditLimit: cleanCreditLimit,
      notes: notes || '',
      ...(memberNo !== undefined ? { memberNo: String(memberNo || '').trim() } : {}),
      ...(installmentFrequency !== undefined ? { installmentFrequency } : {}),
      ...(installmentAmount !== undefined ? { installmentAmount: parseFloat(installmentAmount) || 0 } : {}),
      ...(savingsBalance !== undefined ? { savingsBalance: parseFloat(savingsBalance) || 0 } : {}),
      ...(nextInstallmentDate !== undefined ? { nextInstallmentDate: nextInstallmentDate || '' } : {}),
      ...(partyShopName !== undefined ? { partyShopName: String(partyShopName || '').trim() } : {}),
      ...(srName !== undefined ? { srName: String(srName || '').trim() } : {}),
      createdAt,
      updatedAt: now,
    };

    await custRef.set(custData, { merge: true });

    const countSnap = await col(COLLECTIONS.CUSTOMERS).where('userId', '==', userId).get();
    await col(COLLECTIONS.USERS).doc(userId).set({ totalCustomers: countSnap.size }, { merge: true });

    const { userId: _omit, ...publicCust } = custData;
    return res.json({
      message: '✅ তথ্য সংরক্ষিত হয়েছে',
      customer: publicCust,
    });
  } catch (err: any) {
    console.error('Error saving customer:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * DELETE /api/customers/:id - Delete Customer and their transactions
 */
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const customerId = req.params.id;
    const custRef = col(COLLECTIONS.CUSTOMERS).doc(customerId);
    const custSnap = await custRef.get();
    if (custSnap.exists && custSnap.data()?.userId !== userId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }

    if (custSnap.exists) {
      await custRef.delete();
    }

    const txSnap = await col(COLLECTIONS.TRANSACTIONS).where('userId', '==', userId).get();
    const matchingDocs = txSnap.docs.filter((d) => d.data()?.customerId === customerId);
    for (const d of matchingDocs) {
      await d.ref.delete();
    }

    const countSnap = await col(COLLECTIONS.CUSTOMERS).where('userId', '==', userId).get();
    await col(COLLECTIONS.USERS).doc(userId).set({ totalCustomers: countSnap.size }, { merge: true });

    return res.json({ message: '✅ কাস্টমার এবং তার সকল লেনদেন ডিলিট করা হয়েছে' });
  } catch (err: any) {
    console.error('Error deleting customer:', err);
    return res.status(500).json({ error: err.message });
  }
});

export default router;
