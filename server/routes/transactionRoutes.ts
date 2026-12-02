import { Router, Response } from 'express';
import { firestore, COLLECTIONS, col, docToObject, ensureUserDoc } from '../db';
import { AuthenticatedRequest, authenticateUser } from '../authMiddleware';

const router = Router();
router.use(authenticateUser);

/**
 * GET /api/transactions - Get all transactions for logged in user (grouped or flat)
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { customerId } = req.query;
    const snap = await col(COLLECTIONS.TRANSACTIONS).where('userId', '==', userId).get();

    let list = snap.docs
      .map((d) => docToObject<any>(d)!)
      .map((row) => ({
        id: row.id,
        customerId: row.customerId,
        type: row.type,
        amount: Number(row.amount) || 0,
        description: row.description || '',
        date: row.date,
        time: row.time,
        balanceAfter: Number(row.balanceAfter) || 0,
        paymentMethod: row.paymentMethod || 'cash',
        items: Array.isArray(row.items) ? row.items : [],
        receiptNo: row.receiptNo,
        subtotal: row.subtotal !== undefined && row.subtotal !== null ? Number(row.subtotal) : undefined,
        discount: row.discount !== undefined && row.discount !== null ? Number(row.discount) : undefined,
        netAmount: row.netAmount !== undefined && row.netAmount !== null ? Number(row.netAmount) : undefined,
        paidAmount: row.paidAmount !== undefined && row.paidAmount !== null ? Number(row.paidAmount) : undefined,
        dueAmount: row.dueAmount !== undefined && row.dueAmount !== null ? Number(row.dueAmount) : undefined,
        prevBalance: row.prevBalance !== undefined && row.prevBalance !== null ? Number(row.prevBalance) : undefined,
        savingsAmount: row.savingsAmount !== undefined && row.savingsAmount !== null ? Number(row.savingsAmount) : undefined,
        installmentNo: row.installmentNo !== undefined && row.installmentNo !== null ? Number(row.installmentNo) : undefined,
        createdAt: Number(row.createdAt) || 0,
      }));

    if (customerId) {
      list = list.filter((t) => t.customerId === String(customerId));
    }

    list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    const map: Record<string, any[]> = {};
    for (const tx of list) {
      if (!map[tx.customerId]) map[tx.customerId] = [];
      map[tx.customerId].push(tx);
    }

    return res.json({ transactions: list, transactionsMap: map });
  } catch (err: any) {
    console.error('Error fetching transactions:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/transactions - Add or Update a Transaction (Atomic balance update)
 */
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const {
      id,
      customerId,
      type,
      amount,
      description,
      date,
      time,
      balanceAfter,
      paymentMethod,
      items,
      receiptNo,
      subtotal,
      discount,
      netAmount,
      paidAmount,
      dueAmount,
      prevBalance,
      savingsAmount,
      installmentNo,
    } = req.body;

    if (!customerId || !type || amount === undefined) {
      return res.status(400).json({ error: 'কাস্টমার, ট্রানজেকশন টাইপ এবং টাকার পরিমাণ আবশ্যক' });
    }

    const txId = id || 'tx_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const now = Date.now();
    const cleanAmount = parseFloat(amount) || 0;
    const cleanBalanceAfter = parseFloat(balanceAfter) || 0;
    const cleanSavings =
      savingsAmount !== undefined && savingsAmount !== null && !isNaN(parseFloat(savingsAmount))
        ? parseFloat(savingsAmount)
        : 0;
    const cleanInstallmentNo = installmentNo !== undefined && installmentNo !== null ? Number(installmentNo) : undefined;
    const cleanDate = date || new Date().toISOString().split('T')[0];
    const cleanTime = time || new Date().toLocaleTimeString();

    await ensureUserDoc(userId, {
      name: req.user?.name,
      email: req.user?.email,
      phone: req.user?.phone,
      shopName: req.user?.shopName,
    });

    const txRef = col(COLLECTIONS.TRANSACTIONS).doc(txId);
    const custRef = col(COLLECTIONS.CUSTOMERS).doc(customerId);

    await firestore.runTransaction(async (t) => {
      const existingTxSnap = await t.get(txRef);
      if (existingTxSnap.exists && existingTxSnap.data()?.userId && existingTxSnap.data()?.userId !== userId) {
        throw new Error('অ্যাক্সেস অস্বীকৃত');
      }

      const custSnap = await t.get(custRef);
      if (custSnap.exists && custSnap.data()?.userId && custSnap.data()?.userId !== userId) {
        throw new Error('অ্যাক্সেস অস্বীকৃত');
      }
      if (!custSnap.exists) {
        t.set(custRef, {
          id: customerId,
          userId,
          name: 'কাস্টমার',
          phone: '',
          address: '',
          balance: cleanBalanceAfter,
          ...(cleanSavings > 0 ? { savingsBalance: cleanSavings } : {}),
          category: 'regular',
          creditLimit: 10000,
          notes: '',
          createdAt: now,
          updatedAt: now,
        });
      } else {
        t.update(custRef, {
          balance: cleanBalanceAfter,
          updatedAt: now,
        });
      }

      const createdAt = existingTxSnap.exists ? Number(existingTxSnap.data()?.createdAt || now) : now;
      t.set(
        txRef,
        {
          id: txId,
          userId,
          customerId,
          type,
          amount: cleanAmount,
          description: description || '',
          date: cleanDate,
          time: cleanTime,
          balanceAfter: cleanBalanceAfter,
          paymentMethod: paymentMethod || 'cash',
          items: Array.isArray(items) ? items : [],
          receiptNo: receiptNo || null,
          subtotal: subtotal !== undefined && subtotal !== null ? Number(subtotal) : null,
          discount: discount !== undefined && discount !== null ? Number(discount) : null,
          netAmount: netAmount !== undefined && netAmount !== null ? Number(netAmount) : null,
          paidAmount: paidAmount !== undefined && paidAmount !== null ? Number(paidAmount) : null,
          dueAmount: dueAmount !== undefined && dueAmount !== null ? Number(dueAmount) : null,
          prevBalance: prevBalance !== undefined && prevBalance !== null ? Number(prevBalance) : null,
          savingsAmount: cleanSavings !== 0 ? cleanSavings : null,
          installmentNo: cleanInstallmentNo ?? null,
          createdAt,
        },
        { merge: true }
      );
    });

    const txCountSnap = await col(COLLECTIONS.TRANSACTIONS).where('userId', '==', userId).get();
    await col(COLLECTIONS.USERS).doc(userId).set({ totalTransactions: txCountSnap.size }, { merge: true });

    return res.json({
      message: '✅ লেনদেন সফলভাবে সংরক্ষিত হয়েছে',
      transaction: {
        id: txId,
        customerId,
        type,
        amount: cleanAmount,
        description: description || '',
        date: cleanDate,
        time: cleanTime,
        balanceAfter: cleanBalanceAfter,
        paymentMethod: paymentMethod || 'cash',
        items: Array.isArray(items) ? items : [],
        receiptNo,
        ...(cleanSavings !== 0 ? { savingsAmount: cleanSavings } : {}),
        ...(cleanInstallmentNo !== undefined ? { installmentNo: cleanInstallmentNo } : {}),
        createdAt: now,
      },
    });
  } catch (err: any) {
    if (err?.message === 'অ্যাক্সেস অস্বীকৃত') {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }
    console.error('Error saving transaction:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * DELETE /api/transactions/:id - Delete a transaction
 */
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const txId = req.params.id;
    const txRef = col(COLLECTIONS.TRANSACTIONS).doc(txId);
    const snap = await txRef.get();
    if (snap.exists && snap.data()?.userId !== userId) {
      return res.status(403).json({ error: 'অ্যাক্সেস অস্বীকৃত' });
    }
    if (snap.exists) {
      await txRef.delete();
    }

    const txCountSnap = await col(COLLECTIONS.TRANSACTIONS).where('userId', '==', userId).get();
    await col(COLLECTIONS.USERS).doc(userId).set({ totalTransactions: txCountSnap.size }, { merge: true });

    return res.json({ message: '✅ লেনদেন মুছে ফেলা হয়েছে' });
  } catch (err: any) {
    console.error('Error deleting transaction:', err);
    return res.status(500).json({ error: err.message });
  }
});

export default router;
