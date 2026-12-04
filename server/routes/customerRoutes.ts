import { Router, Response } from 'express';
import {
  COLLECTIONS,
  col,
  docToObject,
  ensureUserDoc,
  deleteDocsByQuery,
} from '../db';
import {
  AuthenticatedRequest,
  authenticateUser,
  getEffectiveTenantUserId,
  isFieldOfficer,
  isCenterAllowedForOfficer,
} from '../authMiddleware';

const router = Router();

// Protect all customer routes with user authentication
router.use(authenticateUser);

/**
 * GET /api/customers - List all customers for logged in user (or assigned centers for field officers)
 */
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    const snap = await col(COLLECTIONS.CUSTOMERS).where('userId', '==', userId).get();
    const customers = snap.docs
      .map((d) => docToObject<any>(d)!)
      .filter((row) => !isFieldOfficer(req.user) || isCenterAllowedForOfficer(req.user, row.samityCenter))
      .map((row) => ({
        id: row.id,
        name: row.name,
        phone: row.phone || '',
        address: row.address || '',
        balance: Number(row.balance) || 0,
        category: row.category || 'regular',
        creditLimit:
          row.creditLimit !== undefined && row.creditLimit !== null && !isNaN(Number(row.creditLimit))
            ? Number(row.creditLimit)
            : 10000,
        notes: row.notes || '',
        ...(row.memberNo ? { memberNo: row.memberNo } : {}),
        ...(row.samityCenter ? { samityCenter: row.samityCenter } : {}),
        ...(row.fieldOfficer ? { fieldOfficer: row.fieldOfficer } : {}),
        ...(row.nidNumber ? { nidNumber: row.nidNumber } : {}),
        ...(row.fatherName ? { fatherName: row.fatherName } : {}),
        ...(row.motherName ? { motherName: row.motherName } : {}),
        ...(row.dateOfBirth ? { dateOfBirth: row.dateOfBirth } : {}),
        ...(row.nidAddress ? { nidAddress: row.nidAddress } : {}),
        ...(row.nomineeName ? { nomineeName: row.nomineeName } : {}),
        ...(row.nomineeRelation ? { nomineeRelation: row.nomineeRelation } : {}),
        ...(row.nomineePhone ? { nomineePhone: row.nomineePhone } : {}),
        ...(row.nomineeNid ? { nomineeNid: row.nomineeNid } : {}),
        ...(row.nomineeAddress ? { nomineeAddress: row.nomineeAddress } : {}),
        ...(row.nomineePhotoUrl ? { nomineePhotoUrl: row.nomineePhotoUrl } : {}),
        ...(row.guarantorName ? { guarantorName: row.guarantorName } : {}),
        ...(row.guarantorRelation ? { guarantorRelation: row.guarantorRelation } : {}),
        ...(row.guarantorPhone ? { guarantorPhone: row.guarantorPhone } : {}),
        ...(row.guarantorNid ? { guarantorNid: row.guarantorNid } : {}),
        ...(row.guarantorOccupation ? { guarantorOccupation: row.guarantorOccupation } : {}),
        ...(row.guarantorAddress ? { guarantorAddress: row.guarantorAddress } : {}),
        ...(row.guarantorPhotoUrl ? { guarantorPhotoUrl: row.guarantorPhotoUrl } : {}),
        ...(row.photoUrl ? { photoUrl: row.photoUrl } : {}),
        ...(row.installmentFrequency ? { installmentFrequency: row.installmentFrequency } : {}),
        ...(row.installmentAmount !== undefined ? { installmentAmount: Number(row.installmentAmount) || 0 } : {}),
        ...(row.savingsBalance !== undefined ? { savingsBalance: Number(row.savingsBalance) || 0 } : {}),
        ...(row.dpsBalance !== undefined ? { dpsBalance: Number(row.dpsBalance) || 0 } : {}),
        ...(row.dpsMonthlyAmount !== undefined ? { dpsMonthlyAmount: Number(row.dpsMonthlyAmount) || 0 } : {}),
        ...(row.fdrBalance !== undefined ? { fdrBalance: Number(row.fdrBalance) || 0 } : {}),
        ...(row.fdrProfitRate !== undefined ? { fdrProfitRate: Number(row.fdrProfitRate) || 0 } : {}),
        ...(row.fdrStartDate ? { fdrStartDate: row.fdrStartDate } : {}),
        ...(row.fdrMaturityDate ? { fdrMaturityDate: row.fdrMaturityDate } : {}),
        ...(row.shareBalance !== undefined ? { shareBalance: Number(row.shareBalance) || 0 } : {}),
        ...(row.loanPrincipal !== undefined ? { loanPrincipal: Number(row.loanPrincipal) || 0 } : {}),
        ...(row.loanProfitRate !== undefined ? { loanProfitRate: Number(row.loanProfitRate) || 0 } : {}),
        ...(row.totalInstallments !== undefined ? { totalInstallments: Number(row.totalInstallments) || 0 } : {}),
        ...(row.loanDisbursedDate ? { loanDisbursedDate: row.loanDisbursedDate } : {}),
        ...(row.nextInstallmentDate ? { nextInstallmentDate: row.nextInstallmentDate } : {}),
        ...(row.partyShopName ? { partyShopName: row.partyShopName } : {}),
        ...(row.srName ? { srName: row.srName } : {}),
        ...(row.loyaltyPoints !== undefined ? { loyaltyPoints: Number(row.loyaltyPoints) || 0 } : {}),
        ...(row.membershipId ? { membershipId: row.membershipId } : {}),
        ...(row.createdByName ? { createdByName: row.createdByName } : {}),
        ...(row.createdByRole ? { createdByRole: row.createdByRole } : {}),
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
    const userId = getEffectiveTenantUserId(req.user);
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
      samityCenter,
      fieldOfficer,
      nidNumber,
      fatherName,
      motherName,
      dateOfBirth,
      nidAddress,
      nomineeName,
      nomineeRelation,
      nomineePhone,
      nomineeNid,
      nomineeAddress,
      nomineePhotoUrl,
      guarantorName,
      guarantorRelation,
      guarantorPhone,
      guarantorNid,
      guarantorOccupation,
      guarantorAddress,
      guarantorPhotoUrl,
      photoUrl,
      installmentFrequency,
      installmentAmount,
      savingsBalance,
      dpsBalance,
      dpsMonthlyAmount,
      fdrBalance,
      fdrProfitRate,
      fdrStartDate,
      fdrMaturityDate,
      shareBalance,
      loanPrincipal,
      loanProfitRate,
      totalInstallments,
      loanDisbursedDate,
      nextInstallmentDate,
      partyShopName,
      srName,
      loyaltyPoints,
      membershipId,
    } = req.body;
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'নাম আবশ্যক' });
    }

    const customerId = id || 'cust_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6);
    const now = Date.now();
    const cleanBalance = parseFloat(balance) || 0;
    const cleanCreditLimit =
      creditLimit !== undefined && creditLimit !== null && creditLimit !== '' && !isNaN(parseFloat(creditLimit))
        ? parseFloat(creditLimit)
        : 10000;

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

    const resolvedCenter =
      samityCenter !== undefined
        ? String(samityCenter || '').trim()
        : existingSnap.exists
        ? String(existingSnap.data()?.samityCenter || '').trim()
        : '';

    if (isFieldOfficer(req.user)) {
      if (existingSnap.exists && !isCenterAllowedForOfficer(req.user, existingSnap.data()?.samityCenter)) {
        return res.status(403).json({ error: 'আপনার নির্ধারিত কেন্দ্রের বাইরের সদস্য পরিবর্তন করা অনুমোদিত নয়' });
      }
      if (!isCenterAllowedForOfficer(req.user, resolvedCenter)) {
        return res.status(403).json({
          error: 'দয়া করে আপনার নির্ধারিত কেন্দ্র/গ্রুপের অধীনে সদস্য নির্বাচন বা যোগ করুন',
        });
      }
    }

    const resolvedFieldOfficer =
      fieldOfficer !== undefined
        ? String(fieldOfficer || '').trim()
        : !existingSnap.exists && isFieldOfficer(req.user)
        ? String(req.user?.name || '').trim()
        : undefined;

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
      ...(samityCenter !== undefined ? { samityCenter: String(samityCenter || '').trim() } : {}),
      ...(resolvedFieldOfficer !== undefined ? { fieldOfficer: resolvedFieldOfficer } : {}),
      ...(nidNumber !== undefined ? { nidNumber: String(nidNumber || '').trim() } : {}),
      ...(fatherName !== undefined ? { fatherName: String(fatherName || '').trim() } : {}),
      ...(motherName !== undefined ? { motherName: String(motherName || '').trim() } : {}),
      ...(dateOfBirth !== undefined ? { dateOfBirth: String(dateOfBirth || '').trim() } : {}),
      ...(nidAddress !== undefined ? { nidAddress: String(nidAddress || '').trim() } : {}),
      ...(nomineeName !== undefined ? { nomineeName: String(nomineeName || '').trim() } : {}),
      ...(nomineeRelation !== undefined ? { nomineeRelation: String(nomineeRelation || '').trim() } : {}),
      ...(nomineePhone !== undefined ? { nomineePhone: String(nomineePhone || '').trim() } : {}),
      ...(nomineeNid !== undefined ? { nomineeNid: String(nomineeNid || '').trim() } : {}),
      ...(nomineeAddress !== undefined ? { nomineeAddress: String(nomineeAddress || '').trim() } : {}),
      ...(nomineePhotoUrl !== undefined ? { nomineePhotoUrl: String(nomineePhotoUrl || '').trim() } : {}),
      ...(guarantorName !== undefined ? { guarantorName: String(guarantorName || '').trim() } : {}),
      ...(guarantorRelation !== undefined ? { guarantorRelation: String(guarantorRelation || '').trim() } : {}),
      ...(guarantorPhone !== undefined ? { guarantorPhone: String(guarantorPhone || '').trim() } : {}),
      ...(guarantorNid !== undefined ? { guarantorNid: String(guarantorNid || '').trim() } : {}),
      ...(guarantorOccupation !== undefined ? { guarantorOccupation: String(guarantorOccupation || '').trim() } : {}),
      ...(guarantorAddress !== undefined ? { guarantorAddress: String(guarantorAddress || '').trim() } : {}),
      ...(guarantorPhotoUrl !== undefined ? { guarantorPhotoUrl: String(guarantorPhotoUrl || '').trim() } : {}),
      ...(photoUrl !== undefined ? { photoUrl: String(photoUrl || '').trim() } : {}),
      ...(installmentFrequency !== undefined ? { installmentFrequency } : {}),
      ...(installmentAmount !== undefined ? { installmentAmount: parseFloat(installmentAmount) || 0 } : {}),
      ...(savingsBalance !== undefined ? { savingsBalance: parseFloat(savingsBalance) || 0 } : {}),
      ...(dpsBalance !== undefined ? { dpsBalance: parseFloat(dpsBalance) || 0 } : {}),
      ...(dpsMonthlyAmount !== undefined ? { dpsMonthlyAmount: parseFloat(dpsMonthlyAmount) || 0 } : {}),
      ...(fdrBalance !== undefined ? { fdrBalance: parseFloat(fdrBalance) || 0 } : {}),
      ...(fdrProfitRate !== undefined ? { fdrProfitRate: parseFloat(fdrProfitRate) || 0 } : {}),
      ...(fdrStartDate !== undefined ? { fdrStartDate: fdrStartDate || '' } : {}),
      ...(fdrMaturityDate !== undefined ? { fdrMaturityDate: fdrMaturityDate || '' } : {}),
      ...(shareBalance !== undefined ? { shareBalance: parseFloat(shareBalance) || 0 } : {}),
      ...(loanPrincipal !== undefined ? { loanPrincipal: parseFloat(loanPrincipal) || 0 } : {}),
      ...(loanProfitRate !== undefined ? { loanProfitRate: parseFloat(loanProfitRate) || 0 } : {}),
      ...(totalInstallments !== undefined ? { totalInstallments: parseInt(totalInstallments, 10) || 0 } : {}),
      ...(loanDisbursedDate !== undefined ? { loanDisbursedDate: loanDisbursedDate || '' } : {}),
      ...(nextInstallmentDate !== undefined ? { nextInstallmentDate: nextInstallmentDate || '' } : {}),
      ...(partyShopName !== undefined ? { partyShopName: String(partyShopName || '').trim() } : {}),
      ...(srName !== undefined ? { srName: String(srName || '').trim() } : {}),
      ...(loyaltyPoints !== undefined ? { loyaltyPoints: Math.max(0, Number(loyaltyPoints) || 0) } : {}),
      ...(membershipId !== undefined ? { membershipId: String(membershipId || '').trim() } : {}),
      ...(!existingSnap.exists
        ? {
            createdById: req.user?.userId || userId,
            createdByName: req.user?.name || (isFieldOfficer(req.user) ? 'মাঠকর্মী' : 'মালিক'),
            createdByRole: isFieldOfficer(req.user) ? 'field_officer' : 'owner',
          }
        : {}),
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
 * DELETE /api/customers/:id - Delete Customer and their transactions (Owner only)
 */
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী কোনো সদস্যের হিসাব মুছে ফেলতে পারবেন না।' });
    }
    const userId = getEffectiveTenantUserId(req.user);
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
