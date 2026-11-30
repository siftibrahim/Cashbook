import {
  COLLECTIONS,
  col,
  docToObject,
  stripSensitiveUserFields,
  commitChunkedOperations,
  deleteDocsByQuery,
  checkFirestoreHealth,
  BatchWriteOperation,
} from '../db';

export async function getSystemDataSummary(): Promise<{
  databaseConnected: boolean;
  postgresCounts: Record<string, number> | null;
  activeCounts: Record<string, number>;
  timestamp: number;
}> {
  const health = await checkFirestoreHealth();
  const collectionsToCount = [
    COLLECTIONS.USERS,
    COLLECTIONS.STORE_PROFILES,
    COLLECTIONS.CUSTOMERS,
    COLLECTIONS.TRANSACTIONS,
    COLLECTIONS.EXPENSES,
    COLLECTIONS.PRODUCTS,
    COLLECTIONS.PAYMENTS,
    COLLECTIONS.SMS_LOGS,
    COLLECTIONS.SMS_PURCHASES,
  ];

  const activeCounts: Record<string, number> = {};
  for (const cName of collectionsToCount) {
    try {
      const agg = await col(cName).count().get();
      const key = cName === COLLECTIONS.STORE_PROFILES ? 'stores' : cName;
      activeCounts[key] = agg.data().count;
    } catch {
      try {
        const snap = await col(cName).select().get();
        const key = cName === COLLECTIONS.STORE_PROFILES ? 'stores' : cName;
        activeCounts[key] = snap.size;
      } catch {
        const key = cName === COLLECTIONS.STORE_PROFILES ? 'stores' : cName;
        activeCounts[key] = 0;
      }
    }
  }

  return {
    databaseConnected: health.connected,
    postgresCounts: health.connected ? activeCounts : null,
    activeCounts,
    timestamp: Date.now(),
  };
}

export async function exportMasterBackup(): Promise<any> {
  const [
    usersSnap,
    storesSnap,
    customersSnap,
    transactionsSnap,
    expensesSnap,
    productsSnap,
    paymentsSnap,
    configSnap,
    announcementsSnap,
    smsLogsSnap,
    smsPurchasesSnap,
  ] = await Promise.all([
    col(COLLECTIONS.USERS).get(),
    col(COLLECTIONS.STORE_PROFILES).get(),
    col(COLLECTIONS.CUSTOMERS).get(),
    col(COLLECTIONS.TRANSACTIONS).get(),
    col(COLLECTIONS.EXPENSES).get(),
    col(COLLECTIONS.PRODUCTS).get(),
    col(COLLECTIONS.PAYMENTS).get(),
    col(COLLECTIONS.SYSTEM_CONFIG).get(),
    col(COLLECTIONS.ANNOUNCEMENTS).get(),
    col(COLLECTIONS.SMS_LOGS).get(),
    col(COLLECTIONS.SMS_PURCHASES).get(),
  ]);

  const systemConfigMap: Record<string, any> = {};
  for (const doc of configSnap.docs) {
    const val = doc.data();
    systemConfigMap[doc.id] = val?.data !== undefined ? val.data : val;
  }

  return {
    exportedAt: new Date().toISOString(),
    appVersion: '3.5.0',
    engine: 'Firebase Firestore',
    data: {
      users: usersSnap.docs.map((d) => stripSensitiveUserFields(docToObject(d)!)).filter(Boolean),
      stores: storesSnap.docs.map((d) => docToObject(d)).filter(Boolean),
      customers: customersSnap.docs.map((d) => docToObject(d)).filter(Boolean),
      transactions: transactionsSnap.docs.map((d) => docToObject(d)).filter(Boolean),
      expenses: expensesSnap.docs.map((d) => docToObject(d)).filter(Boolean),
      products: productsSnap.docs.map((d) => docToObject(d)).filter(Boolean),
      payments: paymentsSnap.docs.map((d) => docToObject(d)).filter(Boolean),
      system_config: systemConfigMap,
      announcements: announcementsSnap.docs.map((d) => docToObject(d)).filter(Boolean),
      sms_logs: smsLogsSnap.docs.map((d) => docToObject(d)).filter(Boolean),
      sms_purchases: smsPurchasesSnap.docs.map((d) => docToObject(d)).filter(Boolean),
    },
  };
}

function unwrapImportRows(input: any): Record<string, any[]> {
  const root = input?.data && typeof input.data === 'object' && !Array.isArray(input.data) ? input.data : input;
  return {
    users: Array.isArray(root?.users) ? root.users : [],
    stores: Array.isArray(root?.stores) ? root.stores : (Array.isArray(root?.store_profiles) ? root.store_profiles : []),
    customers: Array.isArray(root?.customers) ? root.customers : [],
    transactions: Array.isArray(root?.transactions) ? root.transactions : [],
    expenses: Array.isArray(root?.expenses) ? root.expenses : [],
    products: Array.isArray(root?.products) ? root.products : [],
    payments: Array.isArray(root?.payments) ? root.payments : [],
    system_config: root?.system_config && typeof root.system_config === 'object' ? root.system_config : ({} as any),
  };
}

export async function importMasterBackup(rawInput: any, mode: 'merge' | 'replace' = 'merge') {
  const payload = unwrapImportRows(rawInput);

  if (mode === 'replace') {
    await Promise.all([
      deleteDocsByQuery(col(COLLECTIONS.CUSTOMERS)),
      deleteDocsByQuery(col(COLLECTIONS.TRANSACTIONS)),
      deleteDocsByQuery(col(COLLECTIONS.EXPENSES)),
      deleteDocsByQuery(col(COLLECTIONS.PRODUCTS)),
      deleteDocsByQuery(col(COLLECTIONS.PAYMENTS)),
      deleteDocsByQuery(col(COLLECTIONS.STORE_PROFILES)),
    ]);
    // Keep usr_super_admin intact when replacing regular users
    const userSnap = await col(COLLECTIONS.USERS).get();
    const deleteOps: BatchWriteOperation[] = userSnap.docs
      .filter((d) => d.id !== 'usr_super_admin' && d.data()?.role !== 'super_admin')
      .map((d) => ({ type: 'delete', ref: d.ref }));
    await commitChunkedOperations(deleteOps);
  }

  const ops: BatchWriteOperation[] = [];

  for (const u of payload.users) {
    if (!u || !u.id) continue;
    const id = String(u.id);
    const { password: _p, pin: _pin, ...safe } = u;
    ops.push({
      type: 'set',
      ref: col(COLLECTIONS.USERS).doc(id),
      data: {
        ...safe,
        id,
        role: id === 'usr_super_admin' ? 'super_admin' : (safe.role === 'super_admin' ? 'user' : (safe.role || 'user')),
      },
      merge: true,
    });
  }

  for (const s of payload.stores) {
    if (!s) continue;
    const docId = String(s.userId || s.user_id || s.id || '');
    if (!docId) continue;
    ops.push({
      type: 'set',
      ref: col(COLLECTIONS.STORE_PROFILES).doc(docId),
      data: { ...s, id: docId, userId: docId },
      merge: true,
    });
  }

  const mapRowsToCollection = (rows: any[], collectionName: string) => {
    for (const row of rows) {
      if (!row || !row.id) continue;
      const docId = String(row.id);
      ops.push({
        type: 'set',
        ref: col(collectionName).doc(docId),
        data: { ...row, id: docId },
        merge: true,
      });
    }
  };

  mapRowsToCollection(payload.customers, COLLECTIONS.CUSTOMERS);
  mapRowsToCollection(payload.transactions, COLLECTIONS.TRANSACTIONS);
  mapRowsToCollection(payload.expenses, COLLECTIONS.EXPENSES);
  mapRowsToCollection(payload.products, COLLECTIONS.PRODUCTS);
  mapRowsToCollection(payload.payments, COLLECTIONS.PAYMENTS);

  if (payload.system_config && !Array.isArray(payload.system_config)) {
    for (const [cfgKey, cfgVal] of Object.entries(payload.system_config)) {
      ops.push({
        type: 'set',
        ref: col(COLLECTIONS.SYSTEM_CONFIG).doc(cfgKey),
        data: { id: cfgKey, data: cfgVal, updatedAt: Date.now(), updatedBy: 'import' },
        merge: true,
      });
    }
  }

  await commitChunkedOperations(ops);

  return {
    success: true,
    message: '✅ মাস্টার ব্যাকআপ সফলভাবে Firebase Firestore-এ ইমপোর্ট করা হয়েছে!',
    imported: {
      users: payload.users.length,
      stores: payload.stores.length,
      customers: payload.customers.length,
      transactions: payload.transactions.length,
      expenses: payload.expenses.length,
      products: payload.products.length,
      payments: payload.payments.length,
    },
    postgresSynced: true,
  };
}

export async function importSpecificTable(tableName: string, rows: any[], mode: 'merge' | 'replace' = 'merge') {
  const normalized = (tableName || 'auto').toLowerCase().trim();
  let targetCollection: string = COLLECTIONS.CUSTOMERS;

  if (normalized === 'auto' && rows.length > 0) {
    const sample = rows[0] || {};
    if ('shopName' in sample || 'shop_name' in sample || 'smsBalance' in sample) targetCollection = COLLECTIONS.USERS;
    else if ('customerId' in sample || 'customer_id' in sample) targetCollection = COLLECTIONS.TRANSACTIONS;
    else if ('buyPrice' in sample || 'salePrice' in sample || 'sellPrice' in sample) targetCollection = COLLECTIONS.PRODUCTS;
    else if ('category' in sample && 'amount' in sample) targetCollection = COLLECTIONS.EXPENSES;
    else if ('trxId' in sample || 'trx_id' in sample) targetCollection = COLLECTIONS.PAYMENTS;
    else if ('owner' in sample && 'currencySymbol' in sample) targetCollection = COLLECTIONS.STORE_PROFILES;
  } else {
    const map: Record<string, string> = {
      users: COLLECTIONS.USERS,
      stores: COLLECTIONS.STORE_PROFILES,
      store_profiles: COLLECTIONS.STORE_PROFILES,
      customers: COLLECTIONS.CUSTOMERS,
      transactions: COLLECTIONS.TRANSACTIONS,
      expenses: COLLECTIONS.EXPENSES,
      products: COLLECTIONS.PRODUCTS,
      payments: COLLECTIONS.PAYMENTS,
      announcements: COLLECTIONS.ANNOUNCEMENTS,
      sms_logs: COLLECTIONS.SMS_LOGS,
      sms_purchases: COLLECTIONS.SMS_PURCHASES,
    };
    targetCollection = map[normalized] || normalized;
  }

  if (mode === 'replace') {
    if (targetCollection === COLLECTIONS.USERS) {
      const snap = await col(COLLECTIONS.USERS).get();
      const delOps: BatchWriteOperation[] = snap.docs
        .filter((d) => d.id !== 'usr_super_admin' && d.data()?.role !== 'super_admin')
        .map((d) => ({ type: 'delete', ref: d.ref }));
      await commitChunkedOperations(delOps);
    } else {
      await deleteDocsByQuery(col(targetCollection));
    }
  }

  const ops: BatchWriteOperation[] = [];
  for (const row of rows) {
    if (!row) continue;
    const docId = String(
      targetCollection === COLLECTIONS.STORE_PROFILES
        ? (row.userId || row.user_id || row.id || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
        : (row.id || `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`)
    );
    ops.push({
      type: 'set',
      ref: col(targetCollection).doc(docId),
      data: { ...row, id: docId },
      merge: true,
    });
  }

  await commitChunkedOperations(ops);

  return {
    success: true,
    message: `✅ '${targetCollection}' কালেকশনে ${ops.length}টি রেকর্ড সফলভাবে Firebase Firestore-এ ইমপোর্ট হয়েছে!`,
    imported: { collection: targetCollection, count: ops.length },
    postgresSynced: true,
  };
}
