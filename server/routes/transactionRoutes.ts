import { Router, Response } from 'express';
import { firestore, COLLECTIONS, col, docToObject, ensureUserDoc } from '../db';
import {
  AuthenticatedRequest,
  authenticateUser,
  getEffectiveTenantUserId,
  isFieldOfficer,
  isCenterAllowedForOfficer,
} from '../authMiddleware';

const router = Router();
router.use(authenticateUser);

/**
 * GET /api/transactions - Get all transactions for logged in user (center-scoped for field officers)
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const { customerId } = req.query;
    const [txSnap, allowedCustIds] = await Promise.all([
      col(COLLECTIONS.TRANSACTIONS).where('userId', '==', userId).get(),
      isFieldOfficer(req.user)
        ? col(COLLECTIONS.CUSTOMERS)
            .where('userId', '==', userId)
            .get()
            .then((s) =>
              new Set(
                s.docs
                  .map((d) => docToObject<any>(d)!)
                  .filter((c) => isCenterAllowedForOfficer(req.user, c.samityCenter))
                  .map((c) => c.id)
              )
            )
        : Promise.resolve(null),
    ]);

    let list = txSnap.docs
      .map((d) => docToObject<any>(d)!)
      .filter((row) => !allowedCustIds || allowedCustIds.has(row.customerId))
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
        deliveryCharge: row.deliveryCharge !== undefined && row.deliveryCharge !== null ? Number(row.deliveryCharge) : undefined,
        vatAmount: row.vatAmount !== undefined && row.vatAmount !== null ? Number(row.vatAmount) : undefined,
        tenderAmount: row.tenderAmount !== undefined && row.tenderAmount !== null ? Number(row.tenderAmount) : undefined,
        changeAmount: row.changeAmount !== undefined && row.changeAmount !== null ? Number(row.changeAmount) : undefined,
        counterNo: row.counterNo || undefined,
        cashierName: row.cashierName || undefined,
        loyaltyPointsEarned: row.loyaltyPointsEarned !== undefined && row.loyaltyPointsEarned !== null ? Number(row.loyaltyPointsEarned) : undefined,
        loyaltyPointsRedeemed: row.loyaltyPointsRedeemed !== undefined && row.loyaltyPointsRedeemed !== null ? Number(row.loyaltyPointsRedeemed) : undefined,
        isReturnExchange: row.isReturnExchange ? Boolean(row.isReturnExchange) : undefined,
        savingsAmount: row.savingsAmount !== undefined && row.savingsAmount !== null ? Number(row.savingsAmount) : undefined,
        dpsAmount: row.dpsAmount !== undefined && row.dpsAmount !== null ? Number(row.dpsAmount) : undefined,
        fdrAmount: row.fdrAmount !== undefined && row.fdrAmount !== null ? Number(row.fdrAmount) : undefined,
        shareAmount: row.shareAmount !== undefined && row.shareAmount !== null ? Number(row.shareAmount) : undefined,
        feeAmount: row.feeAmount !== undefined && row.feeAmount !== null ? Number(row.feeAmount) : undefined,
        fineAmount: row.fineAmount !== undefined && row.fineAmount !== null ? Number(row.fineAmount) : undefined,
        installmentNo: row.installmentNo !== undefined && row.installmentNo !== null ? Number(row.installmentNo) : undefined,
        txSubType: row.txSubType || undefined,
        recordedById: row.recordedById || undefined,
        recordedByName: row.recordedByName || undefined,
        recordedByRole: row.recordedByRole || undefined,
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
    const userId = getEffectiveTenantUserId(req.user);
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
      deliveryCharge,
      vatAmount,
      tenderAmount,
      changeAmount,
      counterNo,
      cashierName,
      loyaltyPointsEarned,
      loyaltyPointsRedeemed,
      isReturnExchange,
      savingsAmount,
      dpsAmount,
      fdrAmount,
      shareAmount,
      feeAmount,
      fineAmount,
      installmentNo,
      txSubType,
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
    const cleanDps =
      dpsAmount !== undefined && dpsAmount !== null && !isNaN(parseFloat(dpsAmount))
        ? parseFloat(dpsAmount)
        : 0;
    const cleanFdr =
      fdrAmount !== undefined && fdrAmount !== null && !isNaN(parseFloat(fdrAmount))
        ? parseFloat(fdrAmount)
        : 0;
    const cleanShare =
      shareAmount !== undefined && shareAmount !== null && !isNaN(parseFloat(shareAmount))
        ? parseFloat(shareAmount)
        : 0;
    const cleanFee =
      feeAmount !== undefined && feeAmount !== null && !isNaN(parseFloat(feeAmount))
        ? parseFloat(feeAmount)
        : 0;
    const cleanFine =
      fineAmount !== undefined && fineAmount !== null && !isNaN(parseFloat(fineAmount))
        ? parseFloat(fineAmount)
        : 0;
    const cleanInstallmentNo = installmentNo !== undefined && installmentNo !== null ? Number(installmentNo) : undefined;
    const cleanDate = date || new Date().toISOString().split('T')[0];
    const cleanTime = time || new Date().toLocaleTimeString();

    if (isFieldOfficer(req.user)) {
      if ((txSubType === 'loan_disburse' || (type === 'sale' && cleanAmount > 0)) && !req.user?.canDisburseLoan) {
        return res.status(403).json({ error: 'আপনার অ্যাকাউন্টে নতুন ঋণ বিতরণের অনুমতি নেই।' });
      }
      if ((cleanSavings < 0 || cleanDps < 0 || cleanFdr < 0) && !req.user?.canWithdrawSavings) {
        return res.status(403).json({ error: 'আপনার অ্যাকাউন্টে সঞ্চয়/ডিপিএস/এফডিআর উত্তোলনের অনুমতি নেই।' });
      }
      if (txSubType === 'profit_dividend') {
        return res.status(403).json({ error: 'মুনাফা/লভ্যাংশ বণ্টন শুধুমাত্র মালিক করতে পারবেন।' });
      }
    }

    await ensureUserDoc(userId, {
      name: req.user?.name,
      email: req.user?.email,
      phone: req.user?.phone,
      shopName: req.user?.shopName,
    });

    const txRef = col(COLLECTIONS.TRANSACTIONS).doc(txId);
    const custRef = col(COLLECTIONS.CUSTOMERS).doc(customerId);

    let resolvedRecordedById = req.user?.userId || userId;
    let resolvedRecordedByName = req.user?.name || (isFieldOfficer(req.user) ? 'মাঠকর্মী' : 'মালিক');
    let resolvedRecordedByRole: 'owner' | 'field_officer' = isFieldOfficer(req.user) ? 'field_officer' : 'owner';

    await firestore.runTransaction(async (t) => {
      const existingTxSnap = await t.get(txRef);
      if (existingTxSnap.exists && existingTxSnap.data()?.userId && existingTxSnap.data()?.userId !== userId) {
        throw new Error('অ্যাক্সেস অস্বীকৃত');
      }
      if (existingTxSnap.exists && isFieldOfficer(req.user)) {
        throw new Error('অ্যাক্সেস অস্বীকৃত: মাঠকর্মী পূর্বের লেনদেন সংশোধন করতে পারবেন না');
      }
      if (existingTxSnap.exists) {
        const existingData = existingTxSnap.data() || {};
        if (existingData.recordedById) resolvedRecordedById = String(existingData.recordedById);
        if (existingData.recordedByName) resolvedRecordedByName = String(existingData.recordedByName);
        if (existingData.recordedByRole === 'field_officer' || existingData.recordedByRole === 'owner') {
          resolvedRecordedByRole = existingData.recordedByRole;
        }
      }

      const custSnap = await t.get(custRef);
      if (custSnap.exists && custSnap.data()?.userId && custSnap.data()?.userId !== userId) {
        throw new Error('অ্যাক্সেস অস্বীকৃত');
      }
      if (isFieldOfficer(req.user)) {
        if (!custSnap.exists) {
          throw new Error('কেন্দ্রের বাইরে অজানা সদস্যে লেনদেন অনুমোদিত নয়');
        }
        if (!isCenterAllowedForOfficer(req.user, custSnap.data()?.samityCenter)) {
          throw new Error('অ্যাক্সেস অস্বীকৃত: এই সদস্য আপনার নির্ধারিত কেন্দ্রের নয়');
        }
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
          ...(cleanDps > 0 ? { dpsBalance: cleanDps } : {}),
          ...(cleanFdr > 0 ? { fdrBalance: cleanFdr } : {}),
          ...(cleanShare > 0 ? { shareBalance: cleanShare } : {}),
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
          deliveryCharge: deliveryCharge !== undefined && deliveryCharge !== null ? Number(deliveryCharge) || 0 : null,
          vatAmount: vatAmount !== undefined && vatAmount !== null ? Number(vatAmount) || 0 : null,
          tenderAmount: tenderAmount !== undefined && tenderAmount !== null ? Number(tenderAmount) || 0 : null,
          changeAmount: changeAmount !== undefined && changeAmount !== null ? Number(changeAmount) || 0 : null,
          counterNo: counterNo ? String(counterNo).trim() : null,
          cashierName: cashierName ? String(cashierName).trim() : null,
          loyaltyPointsEarned: loyaltyPointsEarned !== undefined && loyaltyPointsEarned !== null ? Number(loyaltyPointsEarned) || 0 : null,
          loyaltyPointsRedeemed: loyaltyPointsRedeemed !== undefined && loyaltyPointsRedeemed !== null ? Number(loyaltyPointsRedeemed) || 0 : null,
          isReturnExchange: isReturnExchange ? true : null,
          savingsAmount: cleanSavings !== 0 ? cleanSavings : null,
          dpsAmount: cleanDps !== 0 ? cleanDps : null,
          fdrAmount: cleanFdr !== 0 ? cleanFdr : null,
          shareAmount: cleanShare !== 0 ? cleanShare : null,
          feeAmount: cleanFee !== 0 ? cleanFee : null,
          fineAmount: cleanFine !== 0 ? cleanFine : null,
          installmentNo: cleanInstallmentNo ?? null,
          txSubType: txSubType || null,
          recordedById: resolvedRecordedById,
          recordedByName: resolvedRecordedByName,
          recordedByRole: resolvedRecordedByRole,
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
        ...(subtotal !== undefined && subtotal !== null ? { subtotal: Number(subtotal) } : {}),
        ...(discount !== undefined && discount !== null ? { discount: Number(discount) } : {}),
        ...(netAmount !== undefined && netAmount !== null ? { netAmount: Number(netAmount) } : {}),
        ...(paidAmount !== undefined && paidAmount !== null ? { paidAmount: Number(paidAmount) } : {}),
        ...(dueAmount !== undefined && dueAmount !== null ? { dueAmount: Number(dueAmount) } : {}),
        ...(prevBalance !== undefined && prevBalance !== null ? { prevBalance: Number(prevBalance) } : {}),
        ...(deliveryCharge !== undefined && deliveryCharge !== null ? { deliveryCharge: Number(deliveryCharge) || 0 } : {}),
        ...(vatAmount !== undefined && vatAmount !== null ? { vatAmount: Number(vatAmount) || 0 } : {}),
        ...(tenderAmount !== undefined && tenderAmount !== null ? { tenderAmount: Number(tenderAmount) || 0 } : {}),
        ...(changeAmount !== undefined && changeAmount !== null ? { changeAmount: Number(changeAmount) || 0 } : {}),
        ...(counterNo ? { counterNo: String(counterNo).trim() } : {}),
        ...(cashierName ? { cashierName: String(cashierName).trim() } : {}),
        ...(loyaltyPointsEarned !== undefined && loyaltyPointsEarned !== null ? { loyaltyPointsEarned: Number(loyaltyPointsEarned) || 0 } : {}),
        ...(loyaltyPointsRedeemed !== undefined && loyaltyPointsRedeemed !== null ? { loyaltyPointsRedeemed: Number(loyaltyPointsRedeemed) || 0 } : {}),
        ...(isReturnExchange ? { isReturnExchange: true } : {}),
        ...(cleanSavings !== 0 ? { savingsAmount: cleanSavings } : {}),
        ...(cleanDps !== 0 ? { dpsAmount: cleanDps } : {}),
        ...(cleanFdr !== 0 ? { fdrAmount: cleanFdr } : {}),
        ...(cleanShare !== 0 ? { shareAmount: cleanShare } : {}),
        ...(cleanFee !== 0 ? { feeAmount: cleanFee } : {}),
        ...(cleanFine !== 0 ? { fineAmount: cleanFine } : {}),
        ...(cleanInstallmentNo !== undefined ? { installmentNo: cleanInstallmentNo } : {}),
        ...(txSubType ? { txSubType } : {}),
        recordedById: resolvedRecordedById,
        recordedByName: resolvedRecordedByName,
        recordedByRole: resolvedRecordedByRole,
        createdAt: now,
      },
    });
  } catch (err: any) {
    if (err?.message?.startsWith('অ্যাক্সেস অস্বীকৃত') || err?.message?.includes('অনুমোদিত নয়')) {
      return res.status(403).json({ error: err.message });
    }
    console.error('Error saving transaction:', err);
    return res.status(500).json({ error: err.message });
  }
});

/**
 * DELETE /api/transactions/:id - Delete a transaction (Owner only)
 */
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী কোনো লেনদেন মুছে ফেলতে পারবেন না।' });
    }
    const userId = getEffectiveTenantUserId(req.user);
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
