import { Router, Response } from 'express';
import {
  firestore,
  COLLECTIONS,
  col,
  docToObject,
  ensureUserDoc,
  sanitizeAutoEmail,
  commitChunkedOperations,
  BatchWriteOperation,
} from '../db';
import {
  AuthenticatedRequest,
  authenticateUser,
  getEffectiveTenantUserId,
  isFieldOfficer,
} from '../authMiddleware';
import { SubscriptionEngine } from '../services/subscriptionEngine';

const router = Router();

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

/**
 * GET /api/store/profile
 */
router.get('/profile', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });

    let subExpiresAt = Date.now() + 36500 * 86400000;
    let subPlan = 'ফ্রি আনলিমিটেড';
    let subStatus = 'active';
    try {
      const synced = await SubscriptionEngine.recalculateAndSyncUserSubscription(userId);
      subExpiresAt = synced.subscriptionExpiresAt;
      subPlan = synced.subscriptionPlan;
      subStatus = synced.subscriptionStatus;
    } catch {
      // ignore
    }

    // Look up by doc ID = userId (aligned with blueprint/rules), fallback query userId == userId
    let profileRow: any = null;
    const directSnap = await col(COLLECTIONS.STORE_PROFILES).doc(userId).get();
    if (directSnap.exists) {
      profileRow = docToObject(directSnap);
    } else {
      const qSnap = await col(COLLECTIONS.STORE_PROFILES).where('userId', '==', userId).limit(1).get();
      if (!qSnap.empty) {
        profileRow = docToObject(qSnap.docs[0]);
      }
    }

    const userSnap = await col(COLLECTIONS.USERS).doc(userId).get();
    const userDoc = userSnap.exists ? userSnap.data() : null;
    const rawBizType =
      (profileRow?.businessType && profileRow.businessType !== 'জেনারেল স্টোর' ? profileRow.businessType : '') ||
      (userDoc?.businessType && userDoc.businessType !== 'জেনারেল স্টোর' ? userDoc.businessType : '') ||
      profileRow?.businessType ||
      userDoc?.businessType ||
      'grocery';
    const resolvedBizType = normalizeAllowedBusinessType(rawBizType);

    if (!profileRow || profileRow.name === 'আমার দোকান' || profileRow.owner === 'দোকান মালিক' || profileRow.phone === '০১XXXXXXXXX') {
      if (userDoc) {
        const isSandbox = Boolean(userDoc?.isSuperAdminSandbox || profileRow?.isSuperAdminSandbox || String(userId).startsWith('sa_cat_'));
        const realShopName = userDoc.shopName || (profileRow && profileRow.name !== 'আমার দোকান' ? profileRow.name : '') || req.user?.shopName || 'আমার দোকান';
        const realOwner = userDoc.name || (profileRow && profileRow.owner !== 'দোকান মালিক' ? profileRow.owner : '') || 'মালিক';
        const realPhone = isSandbox
          ? ''
          : (userDoc.phone || (profileRow && profileRow.phone !== '০১XXXXXXXXX' ? profileRow.phone : '') || '০১৭০০০০০০০০');
        const realAddress = userDoc.address || profileRow?.address || 'বাংলাদেশ';

        if (!profileRow) {
          await col(COLLECTIONS.STORE_PROFILES).doc(userId).set(
            {
              id: userId,
              userId,
              name: realShopName,
              owner: realOwner,
              phone: realPhone,
              address: realAddress,
              businessType: resolvedBizType,
              currencySymbol: '৳',
              themeColor: 'teal',
              updatedAt: Date.now(),
            },
            { merge: true }
          );
        }

        return res.json({
          profile: {
            name: realShopName,
            owner: realOwner,
            phone: realPhone,
            address: realAddress,
            businessType: resolvedBizType,
            footerNote: profileRow?.footerNote || '',
            currencySymbol: profileRow?.currencySymbol || '৳',
            highDueLimit: Number(profileRow?.highDueLimit) || 5000,
            tagadaTemplate: profileRow?.tagadaTemplate || '',
            bkashNumber: profileRow?.bkashNumber || '',
            nagadNumber: profileRow?.nagadNumber || '',
            rocketNumber: profileRow?.rocketNumber || '',
            themeColor: profileRow?.themeColor || 'teal',
            enableSoundEffects: profileRow ? profileRow.enableSoundEffects !== false : true,
            printPaperSize: profileRow?.printPaperSize || 'thermal_80',
            showQrOnInvoice: profileRow ? profileRow.showQrOnInvoice !== false : true,
            defaultCreditLimit: Number(profileRow?.defaultCreditLimit) || 10000,
            logoUrl: profileRow?.logoUrl || '',
            ...(Array.isArray(profileRow?.suppliers) ? { suppliers: profileRow.suppliers } : {}),
            ...(profileRow?.garmentsConfig ? { garmentsConfig: profileRow.garmentsConfig } : {}),
            ...(profileRow?.garmentsEntries ? { garmentsEntries: profileRow.garmentsEntries } : {}),
            subscriptionExpiresAt: subExpiresAt,
            subscriptionPlan: subPlan,
            subscriptionStatus: subStatus,
          },
        });
      }
    }

    if (profileRow) {
      const isSandbox = Boolean(userDoc?.isSuperAdminSandbox || profileRow?.isSuperAdminSandbox || String(userId).startsWith('sa_cat_'));
      return res.json({
        profile: {
          name: profileRow.name || 'আমার দোকান',
          owner: profileRow.owner || 'মালিক',
          phone: isSandbox ? '' : (profileRow.phone || '০১৭০০০০০০০০'),
          address: profileRow.address || '',
          businessType: resolvedBizType,
          footerNote: profileRow.footerNote || '',
          currencySymbol: profileRow.currencySymbol || '৳',
          highDueLimit: Number(profileRow.highDueLimit) || 5000,
          tagadaTemplate: profileRow.tagadaTemplate || '',
          bkashNumber: profileRow.bkashNumber || '',
          nagadNumber: profileRow.nagadNumber || '',
          rocketNumber: profileRow.rocketNumber || '',
          themeColor: profileRow.themeColor || 'teal',
          enableSoundEffects: profileRow.enableSoundEffects !== false,
          printPaperSize: profileRow.printPaperSize || 'thermal_80',
          showQrOnInvoice: profileRow.showQrOnInvoice !== false,
          defaultCreditLimit: Number(profileRow.defaultCreditLimit) || 10000,
          logoUrl: profileRow.logoUrl || '',
          ...(Array.isArray(profileRow.suppliers) ? { suppliers: profileRow.suppliers } : {}),
          ...(profileRow.garmentsConfig ? { garmentsConfig: profileRow.garmentsConfig } : {}),
          ...(profileRow.garmentsEntries ? { garmentsEntries: profileRow.garmentsEntries } : {}),
          subscriptionExpiresAt: subExpiresAt,
          subscriptionPlan: subPlan,
          subscriptionStatus: subStatus,
        },
      });
    }

    const isSandbox = Boolean(userDoc?.isSuperAdminSandbox || String(userId).startsWith('sa_cat_'));
    return res.json({
      profile: {
        name: userDoc?.shopName || req.user?.shopName || 'আমার দোকান',
        owner: userDoc?.name || req.user?.name || 'মালিক',
        phone: isSandbox ? '' : (userDoc?.phone || req.user?.phone || '০১৭০০০০০০০০'),
        address: userDoc?.address || 'বাংলাদেশ',
        businessType: resolvedBizType,
        currencySymbol: '৳',
        themeColor: 'teal',
        subscriptionExpiresAt: subExpiresAt,
        subscriptionPlan: subPlan,
        subscriptionStatus: subStatus,
      },
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/store/profile - Save or update Store Profile
 */
router.put('/profile', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী প্রতিষ্ঠানের সেটিংস পরিবর্তন করতে পারবেন না' });
    }
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (
      (req.user?.role === 'super_admin' || userId === 'usr_super_admin') &&
      !req.user?.isImpersonated &&
      !req.user?.isSuperAdminSandbox
    ) {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন প্রোফাইল দিয়ে সাধারণ দোকান সেভ করা যাবে না' });
    }

    const {
      name,
      owner,
      phone,
      address,
      businessType,
      footerNote,
      currencySymbol,
      highDueLimit,
      tagadaTemplate,
      bkashNumber,
      nagadNumber,
      rocketNumber,
      themeColor,
      enableSoundEffects,
      printPaperSize,
      showQrOnInvoice,
      defaultCreditLimit,
      logoUrl,
      suppliers,
      garmentsConfig,
      garmentsEntries,
    } = req.body;

    await ensureUserDoc(userId, {
      name: req.user?.name,
      email: sanitizeAutoEmail(req.user?.email),
      phone: req.user?.phone,
      shopName: name || req.user?.shopName,
    });

    const storeRef = col(COLLECTIONS.STORE_PROFILES).doc(userId);
    const [existingSnap, userSnap] = await Promise.all([
      storeRef.get(),
      col(COLLECTIONS.USERS).doc(userId).get(),
    ]);
    const existingLogo = existingSnap.exists ? existingSnap.data()?.logoUrl || '' : '';
    const existingStoreBiz = existingSnap.exists ? existingSnap.data()?.businessType : '';
    const existingUserBiz = userSnap.exists ? userSnap.data()?.businessType : '';
    const existingRawBiz =
      (existingStoreBiz && existingStoreBiz !== 'জেনারেল স্টোর' ? existingStoreBiz : '') ||
      (existingUserBiz && existingUserBiz !== 'জেনারেল স্টোর' ? existingUserBiz : '') ||
      '';

    let resolvedBizType: string;
    if (existingRawBiz) {
      resolvedBizType = normalizeAllowedBusinessType(existingRawBiz);
      if (businessType !== undefined && String(businessType).trim() !== '') {
        const requestedBizType = normalizeAllowedBusinessType(businessType);
        if (requestedBizType !== resolvedBizType) {
          return res.status(403).json({
            error: '🔒 অ্যাকাউন্ট খোলার সময় নির্ধারিত ক্যাটাগরি পরবর্তীতে পরিবর্তন করা যাবে না।',
          });
        }
      }
    } else {
      resolvedBizType = normalizeAllowedBusinessType(businessType);
    }

    const isSandboxProfile = Boolean(
      (userSnap.exists && userSnap.data()?.isSuperAdminSandbox) ||
        (existingSnap.exists && existingSnap.data()?.isSuperAdminSandbox) ||
        String(userId).startsWith('sa_cat_')
    );

    await storeRef.set(
      {
        id: userId,
        userId,
        name: name || 'আমার দোকান',
        owner: owner || name || 'মালিক',
        phone: isSandboxProfile ? '' : (phone || ''),
        address: address || '',
        businessType: resolvedBizType,
        footerNote: footerNote || '',
        currencySymbol: currencySymbol || '৳',
        highDueLimit: Number(highDueLimit) || 5000,
        tagadaTemplate: tagadaTemplate || '',
        bkashNumber: bkashNumber || '',
        nagadNumber: nagadNumber || '',
        rocketNumber: rocketNumber || '',
        themeColor: themeColor || 'teal',
        enableSoundEffects: enableSoundEffects !== false,
        printPaperSize: printPaperSize || 'thermal_80',
        showQrOnInvoice: showQrOnInvoice !== false,
        defaultCreditLimit: Number(defaultCreditLimit) || 10000,
        logoUrl: logoUrl || existingLogo || '',
        ...(Array.isArray(suppliers) ? { suppliers } : {}),
        ...(garmentsConfig && typeof garmentsConfig === 'object' ? { garmentsConfig } : {}),
        ...(garmentsEntries && typeof garmentsEntries === 'object' ? { garmentsEntries } : {}),
        updatedAt: Date.now(),
      },
      { merge: true }
    );

    const userUpdates: Record<string, any> = {};
    if (name) userUpdates.shopName = name;
    if (logoUrl) userUpdates.avatarUrl = logoUrl;
    if (!existingRawBiz && resolvedBizType) userUpdates.businessType = resolvedBizType;
    if (Object.keys(userUpdates).length > 0) {
      await col(COLLECTIONS.USERS).doc(userId).set(userUpdates, { merge: true });
    }

    return res.json({
      message: '✅ প্রোফাইল সফলভাবে আপডেট হয়েছে',
      logoUrl: logoUrl || existingLogo,
      businessType: resolvedBizType,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/store/profile-picture - Dedicated instant store profile photo upload
 */
router.post('/profile-picture', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী প্রতিষ্ঠানের ছবি পরিবর্তন করতে পারবেন না' });
    }
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (
      (req.user?.role === 'super_admin' || userId === 'usr_super_admin') &&
      !req.user?.isImpersonated &&
      !req.user?.isSuperAdminSandbox
    ) {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন অ্যাকাউন্ট থেকে ছবি আপলোড অনুমোদিত নয়' });
    }

    const { photoUrl } = req.body;
    if (!photoUrl) {
      return res.status(400).json({ error: 'ছবির ডাটা প্রদান করুন' });
    }

    await ensureUserDoc(userId, {
      name: req.user?.name,
      email: sanitizeAutoEmail(req.user?.email),
      phone: req.user?.phone,
      shopName: req.user?.shopName,
    });

    const storeRef = col(COLLECTIONS.STORE_PROFILES).doc(userId);
    const snap = await storeRef.get();
    await storeRef.set(
      {
        id: userId,
        userId,
        name: snap.exists ? snap.data()?.name || 'আমার দোকান' : req.user?.shopName || 'আমার দোকান',
        owner: snap.exists ? snap.data()?.owner || 'মালিক' : req.user?.name || 'মালিক',
        logoUrl: photoUrl,
        updatedAt: Date.now(),
      },
      { merge: true }
    );

    await col(COLLECTIONS.USERS).doc(userId).set({ avatarUrl: photoUrl }, { merge: true });

    return res.json({
      success: true,
      message: '✅ প্রোফাইল ছবি সফলভাবে আপডেট হয়েছে',
      photoUrl,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/store/sync-all - Bulk Sync ledger data to Firebase Firestore
 */
router.post('/sync-all', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (isFieldOfficer(req.user)) {
      return res.status(403).json({ error: 'মাঠকর্মী অ্যাকাউন্ট থেকে সম্পূর্ণ ব্যাকআপ সিঙ্ক অনুমোদিত নয়' });
    }
    const userId = getEffectiveTenantUserId(req.user);
    if (!userId) return res.status(401).json({ error: 'লগইন করুন' });
    if (
      (req.user?.role === 'super_admin' || userId === 'usr_super_admin') &&
      !req.user?.isImpersonated &&
      !req.user?.isSuperAdminSandbox
    ) {
      return res.status(403).json({ error: 'সুপার অ্যাডমিন অ্যাকাউন্টে দোকান সিঙ্ক অনুমোদিত নয়' });
    }

    const { store, customers, transactions, expenses, products } = req.body;
    const now = Date.now();

    await ensureUserDoc(userId, {
      name: req.user?.name || 'ব্যবহারকারী',
      email: sanitizeAutoEmail(req.user?.email),
      phone: req.user?.phone || '',
      shopName: store?.name || req.user?.shopName || 'দোকান',
    });

    // Collect all candidate document refs to verify no cross-user doc IDs are overwritten
    const candidateRefsMap = new Map<string, FirebaseFirestore.DocumentReference>();
    if (Array.isArray(customers)) {
      for (const c of customers) {
        if (c?.id) {
          const ref = col(COLLECTIONS.CUSTOMERS).doc(String(c.id));
          candidateRefsMap.set(ref.path, ref);
        }
      }
    }
    const txListForCheck = transactions
      ? Array.isArray(transactions)
        ? transactions
        : Object.values(transactions).flat()
      : [];
    for (const tx of txListForCheck as any[]) {
      if (tx?.id) {
        const ref = col(COLLECTIONS.TRANSACTIONS).doc(String(tx.id));
        candidateRefsMap.set(ref.path, ref);
      }
    }
    if (Array.isArray(expenses)) {
      for (const exp of expenses) {
        if (exp?.id) {
          const ref = col(COLLECTIONS.EXPENSES).doc(String(exp.id));
          candidateRefsMap.set(ref.path, ref);
        }
      }
    }
    if (Array.isArray(products)) {
      for (const p of products) {
        if (p?.id) {
          const ref = col(COLLECTIONS.PRODUCTS).doc(String(p.id));
          candidateRefsMap.set(ref.path, ref);
        }
      }
    }

    const blockedDocPaths = new Set<string>();
    const uniqueRefs = Array.from(candidateRefsMap.values());
    for (let i = 0; i < uniqueRefs.length; i += 100) {
      const chunk = uniqueRefs.slice(i, i + 100);
      if (!chunk.length) continue;
      const snaps = await firestore.getAll(...chunk);
      for (const snap of snaps) {
        if (snap.exists) {
          const existingOwner = snap.data()?.userId;
          if (existingOwner && existingOwner !== userId) {
            blockedDocPaths.add(snap.ref.path);
          }
        }
      }
    }

    const ops: BatchWriteOperation[] = [];

    if (store) {
      const [existingStoreSnap, existingUserSnap] = await Promise.all([
        col(COLLECTIONS.STORE_PROFILES).doc(userId).get(),
        col(COLLECTIONS.USERS).doc(userId).get(),
      ]);
      const lockedStoreBiz = existingStoreSnap.exists ? existingStoreSnap.data()?.businessType : '';
      const lockedUserBiz = existingUserSnap.exists ? existingUserSnap.data()?.businessType : '';
      const lockedRaw =
        (lockedStoreBiz && lockedStoreBiz !== 'জেনারেল স্টোর' ? lockedStoreBiz : '') ||
        (lockedUserBiz && lockedUserBiz !== 'জেনারেল স্টোর' ? lockedUserBiz : '') ||
        store.businessType ||
        'grocery';
      const lockedBizType = normalizeAllowedBusinessType(lockedRaw);

      ops.push({
        type: 'set',
        ref: col(COLLECTIONS.STORE_PROFILES).doc(userId),
        data: {
          id: userId,
          userId,
          name: store.name || 'TWING হিসাবি',
          owner: store.owner || store.name || 'মালিক',
          phone: store.phone || '০১৭০০০০০০০০',
          address: store.address || '',
          businessType: lockedBizType,
          ...(Array.isArray(store.suppliers) ? { suppliers: store.suppliers } : {}),
          ...(store.garmentsConfig && typeof store.garmentsConfig === 'object'
            ? { garmentsConfig: store.garmentsConfig }
            : {}),
          ...(store.garmentsEntries && typeof store.garmentsEntries === 'object'
            ? { garmentsEntries: store.garmentsEntries }
            : {}),
          currencySymbol: store.currencySymbol || '৳',
          themeColor: store.themeColor || 'teal',
          updatedAt: now,
        },
        merge: true,
      });
    }

    if (Array.isArray(customers)) {
      for (const c of customers) {
        if (!c || !c.id) continue;
        const custDocRef = col(COLLECTIONS.CUSTOMERS).doc(String(c.id));
        if (blockedDocPaths.has(custDocRef.path)) continue;
        ops.push({
          type: 'set',
          ref: custDocRef,
          data: {
            id: c.id,
            userId,
            name: c.name || 'কাস্টমার',
            phone: c.phone || '',
            address: c.address || '',
            balance: parseFloat(c.balance) || 0,
            category: c.category || 'regular',
            creditLimit:
              c.creditLimit !== undefined && c.creditLimit !== null && c.creditLimit !== '' && !isNaN(parseFloat(c.creditLimit))
                ? parseFloat(c.creditLimit)
                : 10000,
            notes: c.notes || '',
            ...(c.memberNo !== undefined ? { memberNo: c.memberNo } : {}),
            ...(c.samityCenter !== undefined ? { samityCenter: c.samityCenter } : {}),
            ...(c.fieldOfficer !== undefined ? { fieldOfficer: c.fieldOfficer } : {}),
            ...(c.nidNumber !== undefined ? { nidNumber: c.nidNumber } : {}),
            ...(c.fatherName !== undefined ? { fatherName: c.fatherName } : {}),
            ...(c.motherName !== undefined ? { motherName: c.motherName } : {}),
            ...(c.dateOfBirth !== undefined ? { dateOfBirth: c.dateOfBirth } : {}),
            ...(c.nidAddress !== undefined ? { nidAddress: c.nidAddress } : {}),
            ...(c.nomineeName !== undefined ? { nomineeName: c.nomineeName } : {}),
            ...(c.nomineeRelation !== undefined ? { nomineeRelation: c.nomineeRelation } : {}),
            ...(c.nomineePhone !== undefined ? { nomineePhone: c.nomineePhone } : {}),
            ...(c.nomineeNid !== undefined ? { nomineeNid: c.nomineeNid } : {}),
            ...(c.nomineeAddress !== undefined ? { nomineeAddress: c.nomineeAddress } : {}),
            ...(c.nomineePhotoUrl !== undefined ? { nomineePhotoUrl: c.nomineePhotoUrl } : {}),
            ...(c.guarantorName !== undefined ? { guarantorName: c.guarantorName } : {}),
            ...(c.guarantorRelation !== undefined ? { guarantorRelation: c.guarantorRelation } : {}),
            ...(c.guarantorPhone !== undefined ? { guarantorPhone: c.guarantorPhone } : {}),
            ...(c.guarantorNid !== undefined ? { guarantorNid: c.guarantorNid } : {}),
            ...(c.guarantorOccupation !== undefined ? { guarantorOccupation: c.guarantorOccupation } : {}),
            ...(c.guarantorAddress !== undefined ? { guarantorAddress: c.guarantorAddress } : {}),
            ...(c.guarantorPhotoUrl !== undefined ? { guarantorPhotoUrl: c.guarantorPhotoUrl } : {}),
            ...(c.photoUrl !== undefined ? { photoUrl: c.photoUrl } : {}),
            ...(c.installmentFrequency !== undefined ? { installmentFrequency: c.installmentFrequency } : {}),
            ...(c.installmentAmount !== undefined ? { installmentAmount: Number(c.installmentAmount) || 0 } : {}),
            ...(c.savingsBalance !== undefined ? { savingsBalance: Number(c.savingsBalance) || 0 } : {}),
            ...(c.dpsBalance !== undefined ? { dpsBalance: Number(c.dpsBalance) || 0 } : {}),
            ...(c.dpsMonthlyAmount !== undefined ? { dpsMonthlyAmount: Number(c.dpsMonthlyAmount) || 0 } : {}),
            ...(c.fdrBalance !== undefined ? { fdrBalance: Number(c.fdrBalance) || 0 } : {}),
            ...(c.fdrProfitRate !== undefined ? { fdrProfitRate: Number(c.fdrProfitRate) || 0 } : {}),
            ...(c.fdrStartDate !== undefined ? { fdrStartDate: c.fdrStartDate } : {}),
            ...(c.fdrMaturityDate !== undefined ? { fdrMaturityDate: c.fdrMaturityDate } : {}),
            ...(c.shareBalance !== undefined ? { shareBalance: Number(c.shareBalance) || 0 } : {}),
            ...(c.loanPrincipal !== undefined ? { loanPrincipal: Number(c.loanPrincipal) || 0 } : {}),
            ...(c.loanProfitRate !== undefined ? { loanProfitRate: Number(c.loanProfitRate) || 0 } : {}),
            ...(c.totalInstallments !== undefined ? { totalInstallments: Number(c.totalInstallments) || 0 } : {}),
            ...(c.loanDisbursedDate !== undefined ? { loanDisbursedDate: c.loanDisbursedDate } : {}),
            ...(c.nextInstallmentDate !== undefined ? { nextInstallmentDate: c.nextInstallmentDate } : {}),
            ...(c.partyShopName !== undefined ? { partyShopName: c.partyShopName } : {}),
            ...(c.srName !== undefined ? { srName: c.srName } : {}),
            ...(c.loyaltyPoints !== undefined ? { loyaltyPoints: Number(c.loyaltyPoints) || 0 } : {}),
            ...(c.membershipId !== undefined ? { membershipId: String(c.membershipId || '').trim() } : {}),
            createdAt: c.createdAt || now,
            updatedAt: c.updatedAt || now,
          },
          merge: true,
        });
      }
    }

    if (transactions) {
      const txList = Array.isArray(transactions) ? transactions : Object.values(transactions).flat();
      for (const tx of txList as any[]) {
        if (!tx || !tx.id) continue;
        const txDocRef = col(COLLECTIONS.TRANSACTIONS).doc(String(tx.id));
        if (blockedDocPaths.has(txDocRef.path)) continue;
        ops.push({
          type: 'set',
          ref: txDocRef,
          data: {
            id: tx.id,
            userId,
            customerId: tx.customerId || '',
            type: tx.type || 'due',
            amount: parseFloat(tx.amount) || 0,
            description: tx.description || '',
            date: tx.date || new Date().toISOString().split('T')[0],
            time: tx.time || new Date().toLocaleTimeString(),
            balanceAfter: parseFloat(tx.balanceAfter) || 0,
            paymentMethod: tx.paymentMethod || 'cash',
            items: Array.isArray(tx.items) ? tx.items : [],
            receiptNo: tx.receiptNo || null,
            subtotal: tx.subtotal ? parseFloat(tx.subtotal) : null,
            discount: tx.discount ? parseFloat(tx.discount) : null,
            netAmount: tx.netAmount ? parseFloat(tx.netAmount) : null,
            paidAmount: tx.paidAmount ? parseFloat(tx.paidAmount) : null,
            dueAmount: tx.dueAmount ? parseFloat(tx.dueAmount) : null,
            prevBalance: tx.prevBalance ? parseFloat(tx.prevBalance) : null,
            ...(tx.deliveryCharge !== undefined ? { deliveryCharge: parseFloat(tx.deliveryCharge) || 0 } : {}),
            ...(tx.vatAmount !== undefined ? { vatAmount: parseFloat(tx.vatAmount) || 0 } : {}),
            ...(tx.tenderAmount !== undefined ? { tenderAmount: parseFloat(tx.tenderAmount) || 0 } : {}),
            ...(tx.changeAmount !== undefined ? { changeAmount: parseFloat(tx.changeAmount) || 0 } : {}),
            ...(tx.counterNo !== undefined ? { counterNo: String(tx.counterNo || '').trim() } : {}),
            ...(tx.cashierName !== undefined ? { cashierName: String(tx.cashierName || '').trim() } : {}),
            ...(tx.loyaltyPointsEarned !== undefined ? { loyaltyPointsEarned: Number(tx.loyaltyPointsEarned) || 0 } : {}),
            ...(tx.loyaltyPointsRedeemed !== undefined ? { loyaltyPointsRedeemed: Number(tx.loyaltyPointsRedeemed) || 0 } : {}),
            ...(tx.isReturnExchange !== undefined ? { isReturnExchange: Boolean(tx.isReturnExchange) } : {}),
            ...(tx.savingsAmount !== undefined ? { savingsAmount: parseFloat(tx.savingsAmount) || 0 } : {}),
            ...(tx.dpsAmount !== undefined ? { dpsAmount: parseFloat(tx.dpsAmount) || 0 } : {}),
            ...(tx.fdrAmount !== undefined ? { fdrAmount: parseFloat(tx.fdrAmount) || 0 } : {}),
            ...(tx.shareAmount !== undefined ? { shareAmount: parseFloat(tx.shareAmount) || 0 } : {}),
            ...(tx.feeAmount !== undefined ? { feeAmount: parseFloat(tx.feeAmount) || 0 } : {}),
            ...(tx.fineAmount !== undefined ? { fineAmount: parseFloat(tx.fineAmount) || 0 } : {}),
            ...(tx.installmentNo !== undefined ? { installmentNo: Number(tx.installmentNo) } : {}),
            ...(tx.txSubType !== undefined ? { txSubType: tx.txSubType } : {}),
            createdAt: tx.createdAt || now,
            updatedAt: tx.updatedAt || now,
          },
          merge: true,
        });
      }
    }

    if (Array.isArray(expenses)) {
      for (const exp of expenses) {
        if (!exp || !exp.id) continue;
        const expDocRef = col(COLLECTIONS.EXPENSES).doc(String(exp.id));
        if (blockedDocPaths.has(expDocRef.path)) continue;
        ops.push({
          type: 'set',
          ref: expDocRef,
          data: {
            id: exp.id,
            userId,
            title: (exp.title || exp.description || exp.category || 'খরচ').slice(0, 200),
            type: exp.type || 'expense',
            category: exp.category || 'অন্যান্য',
            amount: parseFloat(exp.amount) || 0,
            description: exp.description || '',
            date: exp.date || new Date().toISOString().split('T')[0],
            time: exp.time || new Date().toLocaleTimeString(),
            ...(exp.isAutoSomity ? { isAutoSomity: true } : {}),
            ...(exp.linkedTxId ? { linkedTxId: String(exp.linkedTxId).slice(0, 160) } : {}),
            createdAt: exp.createdAt || now,
          },
          merge: true,
        });
      }
    }

    if (Array.isArray(products)) {
      for (const p of products) {
        if (!p || !p.name) continue;
        const prodId = p.id || 'prod_' + Math.random().toString(36).substring(2, 8);
        const prodDocRef = col(COLLECTIONS.PRODUCTS).doc(String(prodId));
        if (blockedDocPaths.has(prodDocRef.path)) continue;
        const assignedSku = p.sku ? String(p.sku).trim() : `PRD-${Date.now().toString().slice(-6)}`;
        const sale = parseFloat(p.salePrice ?? p.sellPrice) || 0;
        ops.push({
          type: 'set',
          ref: prodDocRef,
          data: {
            id: prodId,
            userId,
            name: String(p.name).trim(),
            category: p.category || 'সাধারণ',
            unit: p.unit || 'পিস',
            buyPrice: parseFloat(p.buyPrice) || 0,
            salePrice: sale,
            sellPrice: sale,
            stock: parseFloat(p.stock) || 0,
            minStockAlert: parseFloat(p.minStockAlert) || 5,
            sku: assignedSku,
            barcode: p.barcode ? String(p.barcode).trim() : assignedSku,
            qrCode: p.qrCode || '',
            imageUrl: '',
            wholesalePrice: p.wholesalePrice !== undefined ? parseFloat(p.wholesalePrice) || 0 : undefined,
            originalPrice: p.originalPrice !== undefined ? parseFloat(p.originalPrice) || 0 : undefined,
            discountPercent: p.discountPercent !== undefined ? parseFloat(p.discountPercent) || 0 : undefined,
            ...(p.batchNo !== undefined ? { batchNo: p.batchNo } : {}),
            ...(p.expiryDate !== undefined ? { expiryDate: p.expiryDate } : {}),
            ...(p.genericName !== undefined ? { genericName: p.genericName } : {}),
            ...(p.warrantyMonths !== undefined ? { warrantyMonths: Number(p.warrantyMonths) || 0 } : {}),
            ...(p.brandModel !== undefined ? { brandModel: p.brandModel } : {}),
            ...(p.brand !== undefined ? { brand: String(p.brand || '').trim() } : {}),
            ...(p.department !== undefined ? { department: String(p.department || '').trim() } : {}),
            ...(p.subCategory !== undefined ? { subCategory: String(p.subCategory || '').trim() } : {}),
            ...(p.size !== undefined ? { size: String(p.size || '').trim() } : {}),
            ...(p.color !== undefined ? { color: String(p.color || '').trim() } : {}),
            ...(p.rackLocation !== undefined ? { rackLocation: String(p.rackLocation || '').trim() } : {}),
            ...(p.vatPercent !== undefined ? { vatPercent: Number(p.vatPercent) || 0 } : {}),
            ...(p.supplierName !== undefined ? { supplierName: String(p.supplierName || '').trim() } : {}),
            ...(p.season !== undefined ? { season: String(p.season || '').trim() } : {}),
            updatedAt: p.updatedAt || now,
          },
          merge: true,
        });
      }
    }

    await commitChunkedOperations(ops);

    const [custSnap, txSnap] = await Promise.all([
      col(COLLECTIONS.CUSTOMERS).where('userId', '==', userId).get(),
      col(COLLECTIONS.TRANSACTIONS).where('userId', '==', userId).get(),
    ]);

    await col(COLLECTIONS.USERS).doc(userId).set(
      {
        totalCustomers: custSnap.size,
        totalTransactions: txSnap.size,
        lastActiveAt: now,
      },
      { merge: true }
    );

    return res.json({ message: '✅ সম্পূর্ণ ডাটাবেজ ব্যাকআপ ও সিঙ্ক সফল হয়েছে!' });
  } catch (err: any) {
    console.error('Sync-all error:', err);
    return res.status(500).json({ error: err.message });
  }
});

export default router;
