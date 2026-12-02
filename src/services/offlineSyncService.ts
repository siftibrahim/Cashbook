/**
 * Offline Sync Service & Queue Manager for TWING হিসাবি
 * Manages robust offline action queuing, automatic background sync, conflict resolution,
 * and real-time connectivity status.
 */

import { Customer, Transaction, StoreProfile, DailyExpense } from '../types';
import {
  customerApi,
  transactionApi,
  expenseApi,
  storeApi,
  productApi,
  getStoredUser,
  getAuthToken,
} from './apiService';
import {
  getUserStorageKey,
  getActiveUserId,
  loadCustomers,
  loadTransactions,
  loadDailyExpenses,
  loadStoreProfile,
  loadProducts,
  saveCustomers,
  saveTransactions,
  saveDailyExpenses,
  saveStoreProfile,
  saveProducts,
} from '../utils/storage';

export type SyncActionType =
  | 'SAVE_CUSTOMER'
  | 'DELETE_CUSTOMER'
  | 'SAVE_TRANSACTION'
  | 'DELETE_TRANSACTION'
  | 'SAVE_EXPENSE'
  | 'DELETE_EXPENSE'
  | 'SAVE_STORE_PROFILE'
  | 'SAVE_PRODUCT'
  | 'DELETE_PRODUCT'
  | 'SYNC_ALL';

export interface QueueItem {
  id: string;
  action: SyncActionType;
  payload: any;
  createdAt: number;
  attempts: number;
  lastAttemptAt?: number;
  error?: string;
}

export interface SyncStatus {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncedAt: number | null;
  lastError: string | null;
}

type SyncListener = (status: SyncStatus) => void;
const listeners = new Set<SyncListener>();

let currentStatus: SyncStatus = {
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  isSyncing: false,
  pendingCount: 0,
  lastSyncedAt: Date.now(),
  lastError: null,
};

function notifyListeners() {
  currentStatus = {
    ...currentStatus,
    pendingCount: getPendingQueueCount(),
  };
  listeners.forEach((fn) => {
    try {
      fn({ ...currentStatus });
    } catch (e) {
      console.warn('Sync listener error:', e);
    }
  });
}

/**
 * Subscribe to live sync & online status
 */
export function subscribeSyncStatus(listener: SyncListener): () => void {
  listeners.add(listener);
  listener({ ...currentStatus, pendingCount: getPendingQueueCount() });
  return () => {
    listeners.delete(listener);
  };
}

export function getCurrentSyncStatus(): SyncStatus {
  return { ...currentStatus, pendingCount: getPendingQueueCount() };
}

/**
 * Get sync queue key for current user
 */
function getQueueStorageKey(userId?: string): string {
  const uid = userId || getActiveUserId();
  return getUserStorageKey('offline_sync_queue_v2', uid);
}

/**
 * Get pending sync queue items from LocalStorage
 */
export function getPendingQueue(userId?: string): QueueItem[] {
  try {
    const key = getQueueStorageKey(userId);
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn('Error reading sync queue:', e);
    return [];
  }
}

/**
 * Save pending sync queue to LocalStorage
 */
function savePendingQueue(queue: QueueItem[], userId?: string): void {
  try {
    const key = getQueueStorageKey(userId);
    localStorage.setItem(key, JSON.stringify(queue));
    notifyListeners();
  } catch (e) {
    console.error('Error saving sync queue:', e);
  }
}

/**
 * Get count of pending items
 */
export function getPendingQueueCount(userId?: string): number {
  return getPendingQueue(userId).length;
}

/**
 * Remove a specific item from pending queue once confirmed synced on server
 */
export function markQueueItemSynced(itemId: string, userId?: string): void {
  const uid = userId || getActiveUserId();
  const queue = getPendingQueue(uid);
  const next = queue.filter((item) => item.id !== itemId);
  if (next.length !== queue.length) {
    savePendingQueue(next, uid);
  }
}

/**
 * Enqueue an action to be synced with the server
 */
export function enqueueAction(
  action: SyncActionType,
  payload: any,
  userId?: string,
  skipBackgroundSync = false
): string {
  const uid = userId || getActiveUserId();
  const queue = getPendingQueue(uid);
  const newItemId = 'sq_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

  // Smart deduplication & compaction
  let updatedQueue = [...queue];

  if (action === 'SAVE_CUSTOMER' && payload?.id) {
    // If customer already has a pending SAVE, replace it with latest data
    const existingIdx = updatedQueue.findIndex(
      (item) => item.action === 'SAVE_CUSTOMER' && item.payload?.id === payload.id
    );
    if (existingIdx >= 0) {
      updatedQueue[existingIdx] = {
        ...updatedQueue[existingIdx],
        payload,
        createdAt: Date.now(),
      };
      savePendingQueue(updatedQueue, uid);
      if (!skipBackgroundSync) triggerBackgroundSync(uid);
      return updatedQueue[existingIdx].id;
    }
  } else if (action === 'DELETE_CUSTOMER' && payload?.customerId) {
    // Remove any pending saves for this customer and keep delete
    updatedQueue = updatedQueue.filter(
      (item) => !(item.action === 'SAVE_CUSTOMER' && item.payload?.id === payload.customerId)
    );
  } else if (action === 'SAVE_TRANSACTION' && payload?.id) {
    const existingIdx = updatedQueue.findIndex(
      (item) => item.action === 'SAVE_TRANSACTION' && item.payload?.id === payload.id
    );
    if (existingIdx >= 0) {
      updatedQueue[existingIdx] = {
        ...updatedQueue[existingIdx],
        payload,
        createdAt: Date.now(),
      };
      savePendingQueue(updatedQueue, uid);
      if (!skipBackgroundSync) triggerBackgroundSync(uid);
      return updatedQueue[existingIdx].id;
    }
  } else if (action === 'DELETE_TRANSACTION' && payload?.txId) {
    updatedQueue = updatedQueue.filter(
      (item) => !(item.action === 'SAVE_TRANSACTION' && item.payload?.id === payload.txId)
    );
  } else if (action === 'SAVE_EXPENSE' && payload?.id) {
    const existingIdx = updatedQueue.findIndex(
      (item) => item.action === 'SAVE_EXPENSE' && item.payload?.id === payload.id
    );
    if (existingIdx >= 0) {
      updatedQueue[existingIdx] = {
        ...updatedQueue[existingIdx],
        payload,
        createdAt: Date.now(),
      };
      savePendingQueue(updatedQueue, uid);
      if (!skipBackgroundSync) triggerBackgroundSync(uid);
      return updatedQueue[existingIdx].id;
    }
  } else if (action === 'DELETE_EXPENSE' && (payload?.expenseId || payload?.id)) {
    const eId = payload.expenseId || payload.id;
    updatedQueue = updatedQueue.filter(
      (item) => !(item.action === 'SAVE_EXPENSE' && item.payload?.id === eId)
    );
  } else if (action === 'SAVE_STORE_PROFILE') {
    // Only keep latest profile save
    updatedQueue = updatedQueue.filter((item) => item.action !== 'SAVE_STORE_PROFILE');
  } else if (action === 'SAVE_PRODUCT' && payload?.id) {
    const existingIdx = updatedQueue.findIndex(
      (item) => item.action === 'SAVE_PRODUCT' && item.payload?.id === payload.id
    );
    if (existingIdx >= 0) {
      updatedQueue[existingIdx] = {
        ...updatedQueue[existingIdx],
        payload,
        createdAt: Date.now(),
      };
      savePendingQueue(updatedQueue, uid);
      if (!skipBackgroundSync) triggerBackgroundSync(uid);
      return updatedQueue[existingIdx].id;
    }
  } else if (action === 'DELETE_PRODUCT' && (payload?.productId || payload?.id)) {
    const pId = payload.productId || payload.id;
    updatedQueue = updatedQueue.filter(
      (item) => !(item.action === 'SAVE_PRODUCT' && item.payload?.id === pId)
    );
  }

  updatedQueue.push({
    id: newItemId,
    action,
    payload,
    createdAt: Date.now(),
    attempts: 0,
  });

  savePendingQueue(updatedQueue, uid);
  if (!skipBackgroundSync) triggerBackgroundSync(uid);
  return newItemId;
}

/**
 * Process the entire pending queue sequentially using STRICT HTTP verification
 */
export async function processSyncQueue(userId?: string): Promise<{
  success: boolean;
  syncedCount: number;
  remainingCount: number;
  error?: string;
}> {
  const uid = userId || getActiveUserId();
  const token = getAuthToken();

  // If no user logged in or offline token or no network, skip
  if (!navigator.onLine || !token || token.startsWith('offline_user_token_')) {
    currentStatus.isOnline = Boolean(navigator.onLine);
    notifyListeners();
    return {
      success: false,
      syncedCount: 0,
      remainingCount: getPendingQueueCount(uid),
      error: 'অফলাইন মোড অথবা অনলাইন সেশন নেই',
    };
  }

  if (currentStatus.isSyncing) {
    return {
      success: true,
      syncedCount: 0,
      remainingCount: getPendingQueueCount(uid),
    };
  }

  currentStatus.isSyncing = true;
  currentStatus.lastError = null;
  notifyListeners();

  const queue = getPendingQueue(uid);
  if (queue.length === 0) {
    currentStatus.isSyncing = false;
    currentStatus.isOnline = true;
    currentStatus.lastSyncedAt = Date.now();
    notifyListeners();
    return { success: true, syncedCount: 0, remainingCount: 0 };
  }

  let syncedCount = 0;
  let lastDiscardedError: string | null = null;
  const remainingQueue: QueueItem[] = [];

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    try {
      item.attempts = (item.attempts || 0) + 1;
      item.lastAttemptAt = Date.now();

      switch (item.action) {
        case 'SAVE_CUSTOMER':
          await customerApi.saveStrict(item.payload);
          break;
        case 'DELETE_CUSTOMER':
          await customerApi.deleteStrict(item.payload.customerId || item.payload.id);
          break;
        case 'SAVE_TRANSACTION':
          await transactionApi.saveStrict(item.payload);
          break;
        case 'DELETE_TRANSACTION':
          await transactionApi.deleteStrict(item.payload.txId || item.payload.id);
          break;
        case 'SAVE_EXPENSE':
          await expenseApi.saveStrict(item.payload);
          break;
        case 'DELETE_EXPENSE':
          await expenseApi.deleteStrict(item.payload.expenseId || item.payload.id);
          break;
        case 'SAVE_STORE_PROFILE':
          await storeApi.saveProfileStrict(item.payload);
          break;
        case 'SAVE_PRODUCT':
          await productApi.save(item.payload);
          break;
        case 'DELETE_PRODUCT':
          await productApi.delete(item.payload.productId || item.payload.id);
          break;
        case 'SYNC_ALL':
          await storeApi.syncAllStrict(
            item.payload.store,
            item.payload.customers,
            item.payload.transactions,
            item.payload.expenses
          );
          if (Array.isArray(item.payload.products) && item.payload.products.length > 0) {
            await productApi.batchSync(item.payload.products);
          }
          break;
      }
      syncedCount++;
    } catch (err: any) {
      console.warn(`Sync item failed for action ${item.action}:`, err);
      const rawError = (err?.message || '').trim();
      item.error = rawError || 'অপ্রত্যাশিত নেটওয়ার্ক বা সার্ভার ত্রুটি';

      const isFatalClientError =
        err?.status === 400 || err?.status === 403 || err?.status === 404 || err?.status === 422;
      const hasExceededRetries = (item.attempts || 0) >= 8;

      if (!isFatalClientError && !hasExceededRetries) {
        remainingQueue.push(item);
      } else {
        lastDiscardedError = `সিঙ্ক বাতিল (${item.action}): ${item.error}`;
        console.warn(`Discarding non-recoverable sync item (${item.action}):`, item.error);
      }

      // If network is unreachable, preserve all remaining queue items untouched and break
      if (
        !navigator.onLine ||
        err?.status === 0 ||
        err?.isNetworkError ||
        err?.message?.includes('Failed to fetch')
      ) {
        currentStatus.isOnline = false;
        for (let j = i + 1; j < queue.length; j++) {
          remainingQueue.push(queue[j]);
        }
        break;
      }
    }
  }

  savePendingQueue(remainingQueue, uid);
  currentStatus.isSyncing = false;
  if (remainingQueue.length === 0) {
    currentStatus.isOnline = true;
    currentStatus.lastSyncedAt = Date.now();
  }
  currentStatus.lastError =
    remainingQueue.length > 0
      ? remainingQueue[0].error || 'সিঙ্কে সমস্যা হয়েছে'
      : lastDiscardedError;
  notifyListeners();

  return {
    success: remainingQueue.length === 0,
    syncedCount,
    remainingCount: remainingQueue.length,
    error: currentStatus.lastError || undefined,
  };
}

/**
 * Trigger background sync with debouncing
 */
let syncDebounceTimer: any = null;
export function triggerBackgroundSync(userId?: string): void {
  if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
  syncDebounceTimer = setTimeout(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      processSyncQueue(userId).catch(() => {});
    }
  }, 1000);
}

/**
 * Full Manual Sync: Flushes local queue and syncs current full ledger to cloud (owner) or queue (field officer)
 */
export async function performFullCloudSync(userId?: string): Promise<{
  success: boolean;
  message: string;
}> {
  const uid = userId || getActiveUserId();
  const user = getStoredUser();

  if (!navigator.onLine) {
    return {
      success: false,
      message: '📶 ইন্টারনেট সংযোগ নেই। ডাটা আপনার ফোনে অফলাইনে সংরক্ষিত আছে।',
    };
  }

  try {
    currentStatus.isSyncing = true;
    notifyListeners();

    // 1. Process queued single actions first
    const queueResult = await processSyncQueue(uid);
    if (!queueResult.success && queueResult.remainingCount > 0) {
      return {
        success: false,
        message: `⚠️ ${queueResult.remainingCount}টি ডাটা সিঙ্ক অপেক্ষমাণ আছে: ${queueResult.error || 'সার্ভার সংযোগে সমস্যা'}`,
      };
    }

    // Field officers sync scoped pending items only (cannot overwrite full owner store)
    if (user?.role === 'field_officer') {
      currentStatus.isSyncing = false;
      currentStatus.isOnline = true;
      currentStatus.lastSyncedAt = Date.now();
      currentStatus.lastError = null;
      notifyListeners();
      return {
        success: true,
        message: `☁️ মাঠকর্মীর ${queueResult.syncedCount > 0 ? `${queueResult.syncedCount}টি এন্ট্রি` : 'সকল'} ক্লাউডে সিঙ্ক হয়েছে!`,
      };
    }

    // 2. Perform whole ledger sync backup for store owner
    const store = loadStoreProfile(uid);
    const custs = loadCustomers(uid);
    const txs = loadTransactions(uid);
    const exps = loadDailyExpenses(uid);
    const prods = loadProducts(uid);

    await storeApi.syncAllStrict(store, custs, txs, exps);

    if (Array.isArray(prods) && prods.length > 0) {
      await productApi.batchSync(prods).catch((e) => console.warn('Product batch sync warning:', e));
    }

    currentStatus.isSyncing = false;
    currentStatus.isOnline = true;
    currentStatus.lastSyncedAt = Date.now();
    currentStatus.lastError = null;
    savePendingQueue([], uid);
    notifyListeners();

    return {
      success: true,
      message: '☁️ আপনার সম্পূর্ণ খাতার হিসাব ক্লাউড ডাটাবেজে সফলভাবে ব্যাকআপ ও সিঙ্ক হয়েছে!',
    };
  } catch (err: any) {
    currentStatus.isSyncing = false;
    currentStatus.lastError = err?.message || 'সিঙ্ক ব্যর্থ হয়েছে';
    notifyListeners();
    return {
      success: false,
      message: `⚠️ সিঙ্ক ব্যর্থ হয়েছে: ${err?.message || 'সার্ভার সংযোগে ত্রুটি'}`,
    };
  }
}

// -------------------------------------------------------------
// Auto-initialize Global Online / Offline Event Listeners
// -------------------------------------------------------------
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    currentStatus.isOnline = true;
    notifyListeners();
    triggerBackgroundSync();
  });

  window.addEventListener('offline', () => {
    currentStatus.isOnline = false;
    notifyListeners();
  });

  // Periodic heartbeat sync every 30 seconds
  setInterval(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine && getPendingQueueCount() > 0) {
      processSyncQueue().catch(() => {});
    }
  }, 30000);
}
