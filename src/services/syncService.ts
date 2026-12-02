/**
 * Backend & Offline Sync Service
 * Seamlessly manages offline queue and Firebase Firestore Backend APIs
 */

import { Customer, Transaction, StoreProfile, DailyExpense, Product } from '../types';
import { customerApi, transactionApi, expenseApi, storeApi, productApi } from './apiService';
import {
  enqueueAction,
  getPendingQueueCount,
  triggerBackgroundSync,
} from './offlineSyncService';

function isOnlineSafe(): boolean {
  if (typeof navigator === 'undefined') return true;
  // If navigator.onLine is false, check if actually offline, but allow attempts on TV browsers
  return navigator.onLine !== false;
}

function shouldSkipPolling(): boolean {
  if (typeof document !== 'undefined' && document.hidden) return true;
  return !isOnlineSafe();
}

/**
 * Real-time / Polling listener for store profile
 */
export function subscribeToStoreProfile(
  onUpdate: (profile: StoreProfile) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;

  const fetchProfile = async () => {
    if (shouldSkipPolling()) return;
    try {
      const profile = await storeApi.getProfile();
      if (isSubscribed && profile) {
        onUpdate(profile);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchProfile();
  const interval = setInterval(fetchProfile, 120000); // 120s refresh interval

  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

/**
 * Save Store Profile to Cloud / Local Queue
 */
export async function saveStoreProfileToCloud(profile: StoreProfile): Promise<void> {
  enqueueAction('SAVE_STORE_PROFILE', profile);
  try {
    if (navigator.onLine) {
      await storeApi.saveProfile(profile);
    }
  } catch (err) {
    console.warn('Backend save store profile queued for offline sync:', err);
  }
}

/**
 * Real-time / Polling listener for customers
 */
export function subscribeToCustomers(
  onUpdate: (customers: Customer[]) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;

  const fetchCust = async () => {
    if (shouldSkipPolling()) return;
    try {
      // If there are pending un-synced customer operations, avoid clobbering local state
      if (getPendingQueueCount() > 0) return;
      const list = await customerApi.getAll();
      if (isSubscribed && Array.isArray(list)) {
        onUpdate(list);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchCust();
  const interval = setInterval(fetchCust, 120000); // 120s refresh

  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

/**
 * Real-time / Polling listener for transactions
 */
export function subscribeToTransactions(
  onUpdate: (transactions: Record<string, Transaction[]>) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;

  const fetchTx = async () => {
    if (shouldSkipPolling()) return;
    try {
      if (getPendingQueueCount() > 0) return;
      const { map } = await transactionApi.getAll();
      if (isSubscribed && map) {
        onUpdate(map);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchTx();
  const interval = setInterval(fetchTx, 120000);

  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

/**
 * Real-time / Polling listener for daily expenses
 */
export function subscribeToExpenses(
  onUpdate: (expenses: DailyExpense[]) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;

  const fetchExp = async () => {
    if (shouldSkipPolling()) return;
    try {
      if (getPendingQueueCount() > 0) return;
      const list = await expenseApi.getAll();
      if (isSubscribed && Array.isArray(list)) {
        onUpdate(list);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchExp();
  const interval = setInterval(fetchExp, 120000);

  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

/**
 * Save or update single customer
 */
export async function saveCustomerToCloud(customer: Customer): Promise<void> {
  enqueueAction('SAVE_CUSTOMER', customer);
  try {
    if (navigator.onLine) {
      await customerApi.save(customer);
    }
  } catch (err) {
    console.warn('Backend save customer queued for offline sync:', err);
  }
}

/**
 * Delete customer and their associated transactions
 */
export async function deleteCustomerFromCloud(customerId: string): Promise<void> {
  enqueueAction('DELETE_CUSTOMER', { customerId });
  try {
    if (navigator.onLine) {
      await customerApi.delete(customerId);
    }
  } catch (err) {
    console.warn('Backend delete customer queued for offline sync:', err);
  }
}

/**
 * Save single transaction to cloud
 */
export async function saveTransactionToCloud(tx: Transaction): Promise<void> {
  enqueueAction('SAVE_TRANSACTION', tx);
  try {
    if (navigator.onLine) {
      await transactionApi.save(tx);
    }
  } catch (err) {
    console.warn('Backend save transaction queued for offline sync:', err);
  }
}

/**
 * Delete single transaction from cloud
 */
export async function deleteTransactionFromCloud(txId: string): Promise<void> {
  enqueueAction('DELETE_TRANSACTION', { txId });
  try {
    if (navigator.onLine) {
      await transactionApi.delete(txId);
    }
  } catch (err) {
    console.warn('Backend delete transaction queued for offline sync:', err);
  }
}

/**
 * Save single expense to cloud
 */
export async function saveExpenseToCloud(expense: DailyExpense): Promise<void> {
  enqueueAction('SAVE_EXPENSE', expense);
  try {
    if (navigator.onLine) {
      await expenseApi.save(expense);
    }
  } catch (err) {
    console.warn('Backend save expense queued for offline sync:', err);
  }
}

/**
 * Delete single expense from cloud
 */
export async function deleteExpenseFromCloud(expenseId: string): Promise<void> {
  enqueueAction('DELETE_EXPENSE', { expenseId });
  try {
    if (navigator.onLine) {
      await expenseApi.delete(expenseId);
    }
  } catch (err) {
    console.warn('Backend delete expense queued for offline sync:', err);
  }
}

/**
 * Save single product to cloud
 */
export async function saveProductToCloud(product: Product): Promise<void> {
  enqueueAction('SAVE_PRODUCT', product);
  try {
    if (navigator.onLine) {
      await productApi.save(product);
    }
  } catch (err) {
    console.warn('Backend save product queued for offline sync:', err);
  }
}

/**
 * Delete single product from cloud
 */
export async function deleteProductFromCloud(productId: string): Promise<void> {
  enqueueAction('DELETE_PRODUCT', { productId, id: productId });
  try {
    if (navigator.onLine) {
      await productApi.delete(productId);
    }
  } catch (err) {
    console.warn('Backend delete product queued for offline sync:', err);
  }
}

/**
 * Real-time / Polling listener for products
 */
export function subscribeToProducts(
  onUpdate: (products: Product[]) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;

  const fetchProd = async () => {
    if (shouldSkipPolling()) return;
    try {
      if (getPendingQueueCount() > 0) return;
      const list = await productApi.getAll();
      if (isSubscribed && Array.isArray(list)) {
        onUpdate(list);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchProd();
  const interval = setInterval(fetchProd, 120000); // 120s refresh

  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

/**
 * Bulk upload / restore / seed entire ledger to backend
 */
export async function syncAllToCloud(
  store: StoreProfile,
  customers: Customer[],
  transactions: Record<string, Transaction[]>,
  expenses: DailyExpense[] = [],
  products: Product[] = []
): Promise<void> {
  enqueueAction('SYNC_ALL', { store, customers, transactions, expenses, products });
  try {
    if (navigator.onLine) {
      await storeApi.syncAll(store, customers, transactions, expenses);
      if (products.length > 0) {
        await productApi.batchSync(products);
      }
    }
  } catch (err) {
    console.warn('Backend sync-all queued for offline sync:', err);
  }
}
