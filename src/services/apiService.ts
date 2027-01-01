/**
 * Twing Ledger Backend API Client
 * Powered by Node.js Express + Firebase Cloud Firestore Backend
 */

import {
  Customer,
  Transaction,
  StoreProfile,
  DailyExpense,
  TagadaTemplate,
  FieldOfficer,
  FieldOfficerActivitySummary,
  PlatformControlConfig,
} from '../types';
import {
  AppUser,
  PaymentRecord,
  SystemPaymentSettings,
  AdminNotification,
  Announcement,
  AppUpdateConfig,
  AdminActivityLog,
  SupportMessage,
  SupportThread,
  StaffMember,
  SystemDiagnosticsReport,
} from '../types/adminTypes';
import { DEFAULT_PLATFORM_CONFIG } from '../utils/businessProfile';
import {
  loadCustomers,
  saveCustomers,
  loadTransactions,
  saveTransactions,
  loadDailyExpenses,
  saveDailyExpenses,
  loadStoreProfile,
  saveStoreProfile,
} from '../utils/storage';
import {
  saveOfflineCredential,
  verifyOfflinePinLogin,
} from './offlineAuthService';
import { safeStorage } from '../utils/safeStorage';

const getEnvApiUrl = (): string => {
  try {
    // Vite client-side environment variable support
    // @ts-ignore
    if (typeof import.meta !== 'undefined' && import.meta && import.meta.env && import.meta.env.VITE_API_URL) {
      // @ts-ignore
      return String(import.meta.env.VITE_API_URL).trim();
    }
  } catch {
    // ignore
  }
  try {
    // Node environment fallback
    if (typeof process !== 'undefined' && process && process.env && process.env.VITE_API_URL) {
      return String(process.env.VITE_API_URL).trim();
    }
  } catch {
    // ignore
  }
  return '';
};

const RAW_API_URL = getEnvApiUrl();
const API_BASE = RAW_API_URL ? `${RAW_API_URL.replace(/\/+$/, '')}/api` : '/api';
const TOKEN_KEY = 'twing_jwt_token';
const USER_KEY = 'twing_user_data';

// Helper to get JWT token with safeStorage
export function getAuthToken(): string | null {
  return safeStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string) {
  safeStorage.setItem(TOKEN_KEY, token);
}

export function removeAuthToken() {
  safeStorage.removeItem(TOKEN_KEY);
  safeStorage.removeItem(USER_KEY);
  safeStorage.removeItem('twing_auth_token');
  safeStorage.removeItem('twing_auth_user');
}

export function getStoredUser(): any | null {
  return safeStorage.getJSON(USER_KEY, null);
}

export function setStoredUser(user: any) {
  safeStorage.setJSON(USER_KEY, user);
}

// Universal fetch wrapper with Bearer token, robust timeout and smart retry
async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {},
  retryCount = 0
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Safe AbortController support for Smart TV browsers
  let controller: AbortController | null = null;
  let signal: AbortSignal | undefined = options.signal as AbortSignal | undefined;
  let timeoutId: any = null;

  if (typeof AbortController !== 'undefined') {
    try {
      controller = new AbortController();
      signal = options.signal || controller.signal;
      // 10s timeout gives Smart TV browsers ample time
      timeoutId = setTimeout(() => {
        try {
          controller?.abort();
        } catch {}
      }, 10000);
    } catch {}
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
      signal,
    });
  } catch (networkErr: any) {
    if (timeoutId) clearTimeout(timeoutId);
    const isTimeout = networkErr?.name === 'AbortError';

    // Auto-retry once for idempotent GET requests on network blips / cold starts
    const isGet = !options.method || options.method.toUpperCase() === 'GET';
    if (isGet && retryCount < 1) {
      await new Promise((r) => setTimeout(r, 600));
      return apiRequest<T>(endpoint, options, retryCount + 1);
    }

    const err = new Error(
      isTimeout ? 'সার্ভার সংযোগে সময় শেষ (Timeout)' : networkErr?.message || 'নেটওয়ার্ক সংযোগ নেই (অফলাইন)'
    );
    (err as any).status = 0;
    (err as any).isNetworkError = true;
    (err as any).isTimeout = isTimeout;
    throw err;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  const contentType = response.headers.get('content-type') || '';
  let data: any = {};
  if (contentType.includes('application/json')) {
    data = await response.json().catch(() => ({}));
  } else {
    const text = await response.text().catch(() => '');
    data = { error: text || `Request failed with status ${response.status}` };
  }

  if (!response.ok) {
    // Retry once on 502/503/504 gateway timeouts for GET
    const isGet = !options.method || options.method.toUpperCase() === 'GET';
    if (isGet && (response.status === 502 || response.status === 503 || response.status === 504) && retryCount < 1) {
      await new Promise((r) => setTimeout(r, 800));
      return apiRequest<T>(endpoint, options, retryCount + 1);
    }

    const rawMsg = data.error || data.message;
    const rawStr =
      rawMsg && typeof rawMsg === 'string' && rawMsg.trim()
        ? rawMsg.trim()
        : typeof rawMsg === 'object'
        ? JSON.stringify(rawMsg)
        : `সার্ভার অনুরোধ ব্যর্থ হয়েছে (${response.status})`;
    const isQuotaError = /RESOURCE_EXHAUSTED|Quota exceeded|quota_exceeded/i.test(rawStr);
    const errorMsg = isQuotaError
      ? 'ডাটাবেস সার্ভিসের দৈনিক ফ্রি লিমিট শেষ হয়ে গেছে। অনুগ্রহ করে কিছুক্ষণ পর বা আগামীকাল (বাংলাদেশ সময় দুপুর ২টার পর) আবার চেষ্টা করুন।'
      : rawStr;
    const err = new Error(errorMsg);
    (err as any).status = response.status;
    (err as any).isQuotaExceeded = isQuotaError;
    (err as any).data = data;
    throw err;
  }

  return data;
}

// Helper to check if error is fallback-eligible (405 Method Not Allowed, 404 Not Found, Network failure)
function isFallbackEligible(err: any): boolean {
  if (!err) return false;
  const msg = String(err.message || '');
  const status = err.status;
  return (
    status === 405 ||
    status === 404 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    status === 0 ||
    msg.includes('405') ||
    msg.includes('404') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('Load failed') ||
    msg.includes('Network request failed')
  );
}

// ---------------- AUTH API ----------------
export const authApi = {
  async checkRegistrationPhone(phone: string): Promise<{ available: boolean; invalid?: boolean; message?: string }> {
    try {
      return await apiRequest<{ available: boolean; invalid?: boolean; message?: string }>('/auth/check-registration-phone', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
    } catch {
      return { available: true };
    }
  },

  async sendRegistrationOtp(params: {
    shopName: string;
    name?: string;
    phone: string;
  }) {
    try {
      return await apiRequest<{
        success: boolean;
        message: string;
        phone: string;
        maskedPhone: string;
        sessionToken: string;
        expiresInSeconds?: number;
        isSimulated?: boolean;
        simulatedOtp?: string;
        otp?: string;
      }>('/auth/send-registration-otp', {
        method: 'POST',
        body: JSON.stringify(params),
      });
    } catch (err: any) {
      if (isFallbackEligible(err)) {
        throw new Error('ইন্টারনেট সংযোগ না থাকায় রেজিস্ট্রেশন ওটিপি পাঠানো সম্ভব হয়নি। অনুগ্রহ করে ইন্টারনেট সংযোগ চালু করে আবার চেষ্টা করুন।');
      }
      throw err;
    }
  },

  async register(params: {
    name?: string;
    shopName: string;
    phone: string;
    email?: string;
    password?: string;
    pin?: string;
    otp: string;
    sessionToken: string;
    businessType?: string;
    address?: string;
  }) {
    try {
      const res = await apiRequest<{ token: string; user: any; store?: StoreProfile; message: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      if (res.token && res.user) {
        setAuthToken(res.token);
        setStoredUser(res.user);
        if (res.store && res.user.id) {
          saveStoreProfile(res.store, res.user.id);
        }
        if (res.user.role === 'user') {
          saveOfflineCredential(res.user, params.pin || params.password || '');
        }
      }
      return res;
    } catch (err: any) {
      if (err?.status === 0 || err?.isNetworkError) {
        throw new Error('ইন্টারনেট সংযোগ না থাকায় রেজিস্ট্রেশন সম্পন্ন করা যায়নি। মোবাইল নম্বর OTP যাচাইয়ের জন্য ইন্টারনেট চালু করুন।');
      }
      throw err;
    }
  },

  async login(identifier: string, password: string) {
    const cleanIdent = (identifier || '').trim().toLowerCase();
    const cleanDigits = cleanIdent.replace(/\D/g, '');
    const isKnownSuperAdminIdent =
      cleanDigits === '01306908115' ||
      cleanDigits === '01619665875' ||
      cleanIdent === 'admin' ||
      cleanIdent === 'admin@twing.com' ||
      cleanIdent === 'siftibrahim@gmail.com' ||
      cleanIdent === 'siftraihan@gmail.com' ||
      cleanIdent === 'siftibrahim75@gmail.com' ||
      cleanIdent === 'twinginfobd@gmail.com' ||
      cleanIdent === 'twinginfobd@mail.com';

    try {
      const res = await apiRequest<{
        token?: string;
        user?: any;
        store?: StoreProfile;
        staff?: any;
        requires2FA?: boolean;
        requiresOtpOnly?: boolean;
        role?: 'super_admin' | 'staff' | 'user';
        staffId?: string;
        staffName?: string;
        phone?: string;
        twoFaSessionToken?: string;
        maskedPhone?: string;
        superAdminEmail?: string;
        message?: string;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, email: identifier, password }),
      });
      if (res.token) {
        setAuthToken(res.token);
        if (res.user) {
          setStoredUser(res.user);
          if (res.store && res.user.id) {
            saveStoreProfile(res.store, res.user.id);
          }
          if (res.user.role === 'user') {
            saveOfflineCredential(res.user, password);
          }
        } else if (res.staff) {
          setStoredUser(res.staff);
        }
      }
      return res;
    } catch (err: any) {
      if (err?.data?.requiresOtpOnly) {
        (err as any).requiresOtpOnly = true;
        throw err;
      }

      // Only allow local salted-hash vault login when genuinely offline/network unreachable and NEVER for Super Admin/Staff
      const isGenuineNetworkOffline =
        err?.status === 0 ||
        Boolean(err?.isNetworkError) ||
        (typeof navigator !== 'undefined' && navigator.onLine === false);

      if (isGenuineNetworkOffline && !isKnownSuperAdminIdent) {
        try {
          const offlineCheck = await verifyOfflinePinLogin(identifier, password);
          if (offlineCheck.success && offlineCheck.user && offlineCheck.user.role === 'user') {
            const token = 'offline_user_token_' + Date.now();
            setAuthToken(token);
            setStoredUser(offlineCheck.user);
            return {
              token,
              user: offlineCheck.user,
              message: '✅ অফলাইন মোডে দোকানে প্রবেশ করা হয়েছে!',
            };
          }
        } catch (vaultErr) {
          console.warn('Vault verification check error:', vaultErr);
        }
      }

      throw err;
    }
  },

  async adminLogin(params: {
    email?: string;
    identifier?: string;
    phone?: string;
    password?: string;
    pin?: string;
    authType?: 'password' | 'pin';
    deviceFingerprint?: string;
    require2fa?: boolean;
  }) {
    try {
      const res = await apiRequest<{
        token?: string;
        user?: any;
        message: string;
        requires2FA?: boolean;
        twoFaSessionToken?: string;
        maskedPhone?: string;
        superAdminEmail?: string;
        simulatedOtp?: string;
        otp?: string;
        isSimulated?: boolean;
      }>('/auth/admin-login', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      if (res.token) {
        setAuthToken(res.token);
        setStoredUser(res.user);
      }
      return res;
    } catch (err: any) {
      throw err;
    }
  },

  async verifyAdmin2FA(params: {
    otp: string;
    twoFaSessionToken?: string;
    role?: string;
    staffId?: string;
    phone?: string;
    trustDevice?: boolean;
    deviceFingerprint?: string;
    deviceName?: string;
  }) {
    const res = await apiRequest<{
      success: boolean;
      message: string;
      token: string;
      role?: string;
      deviceFingerprint?: string;
      user?: any;
      staff?: any;
    }>('/auth/admin-verify-2fa', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (res.token) {
      setAuthToken(res.token);
      if (res.user) setStoredUser(res.user);
      else if (res.staff) setStoredUser(res.staff);
    }
    return res;
  },

  async sendSuperAdminLoginOtp(phoneOrIdentifier?: string) {
    return await apiRequest<{
      success: boolean;
      message: string;
      phone?: string;
      maskedPhone: string;
      sessionToken: string;
    }>('/auth/super-admin/send-login-otp', {
      method: 'POST',
      body: JSON.stringify({ phone: phoneOrIdentifier, identifier: phoneOrIdentifier }),
    });
  },

  async verifySuperAdminLoginOtp(params: {
    otp: string;
    phone?: string;
    sessionToken?: string;
    trustDevice?: boolean;
    deviceFingerprint?: string;
    deviceName?: string;
  }) {
    const res = await apiRequest<{
      success: boolean;
      message: string;
      token: string;
      role: string;
      user: any;
      deviceFingerprint?: string;
    }>('/auth/super-admin/verify-login-otp', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (res.token) {
      setAuthToken(res.token);
      if (res.user) setStoredUser(res.user);
    }
    return res;
  },

  async staffLogin(identifier: string, password: string) {
    try {
      const res = await apiRequest<{
        token?: string;
        staff?: any;
        message: string;
        requires2FA?: boolean;
        role?: string;
        staffId?: string;
        staffName?: string;
        phone?: string;
        maskedPhone?: string;
        twoFaSessionToken?: string;
        simulatedOtp?: string;
        otp?: string;
        isSimulated?: boolean;
      }>('/auth/staff-login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      if (res.token) {
        setAuthToken(res.token);
        setStoredUser(res.staff);
      }
      return res;
    } catch (err: any) {
      throw err;
    }
  },

  async getCurrentUser(): Promise<{ user: any; store?: StoreProfile; unauthorized?: boolean; networkError?: boolean } | null> {
    try {
      const res = await apiRequest<{ user: any; store?: StoreProfile }>('/auth/me');
      if (res && res.user) {
        setStoredUser(res.user);
        if (res.store && res.user.id && res.user.role !== 'super_admin' && res.user.role !== 'staff' && res.user.role !== 'manager') {
          saveStoreProfile(res.store, res.user.id);
        }
        return { user: res.user, store: res.store };
      }
      return { user: null, unauthorized: true };
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403 || err?.status === 404) {
        return { user: null, unauthorized: true };
      }
      return { user: null, networkError: true };
    }
  },

  async changePassword(email: string, newPassword: string) {
    return await apiRequest<{ success: boolean; message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ email, newPassword }),
    });
  },

  async forgotPassword(email: string) {
    return await apiRequest<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async sendResetOtp(params: { phone?: string; identifier?: string }) {
    return await apiRequest<{
      success: boolean;
      message: string;
      phone?: string;
      maskedPhone: string;
      sessionToken?: string;
      otpId?: string;
      expiresInSeconds?: number;
      isSuperAdmin?: boolean;
    }>('/auth/send-reset-otp', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  async verifyResetOtp(phone: string, otp: string, sessionToken?: string) {
    return await apiRequest<{
      success: boolean;
      message: string;
      resetSessionToken?: string;
      phone: string;
    }>('/auth/verify-reset-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, otp, sessionToken }),
    });
  },

  async resetPasswordWithOtp(params: {
    phone: string;
    otp?: string;
    newPassword: string;
    sessionToken?: string;
    resetSessionToken?: string;
  }) {
    return await apiRequest<{
      success: boolean;
      message: string;
      phone: string;
    }>('/auth/reset-password-with-otp', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  logout() {
    removeAuthToken();
    localStorage.removeItem('ibrahim_is_logged_in');
    localStorage.removeItem('ibrahim_user_role');
  },
};

// ---------------- CUSTOMERS API ----------------
export const customerApi = {
  async getAll(): Promise<Customer[]> {
    try {
      const res = await apiRequest<{ customers: Customer[] }>('/customers');
      if (res.customers) {
        saveCustomers(res.customers);
        return res.customers;
      }
    } catch (err) {
      console.warn('API getAll customers fallback to local storage:', err);
    }
    return loadCustomers();
  },

  async saveStrict(customer: Customer): Promise<Customer> {
    const res = await apiRequest<{ customer: Customer }>('/customers', {
      method: 'POST',
      body: JSON.stringify(customer),
    });
    const saved = res.customer || customer;
    const local = loadCustomers();
    const idx = local.findIndex((c) => c.id === customer.id);
    if (idx >= 0) local[idx] = saved;
    else local.unshift(saved);
    saveCustomers(local);
    return saved;
  },

  async save(customer: Customer): Promise<Customer> {
    try {
      return await this.saveStrict(customer);
    } catch (err) {
      console.warn('API save customer fallback to local storage:', err);
    }
    const local = loadCustomers();
    const idx = local.findIndex((c) => c.id === customer.id);
    if (idx >= 0) local[idx] = customer;
    else local.unshift(customer);
    saveCustomers(local);
    return customer;
  },

  async deleteStrict(customerId: string): Promise<void> {
    await apiRequest(`/customers/${customerId}`, { method: 'DELETE' });
    const local = loadCustomers().filter((c) => c.id !== customerId);
    saveCustomers(local);
  },

  async delete(customerId: string): Promise<void> {
    try {
      await this.deleteStrict(customerId);
      return;
    } catch (err) {
      console.warn('API delete customer fallback to local storage:', err);
    }
    const local = loadCustomers().filter((c) => c.id !== customerId);
    saveCustomers(local);
  },
};

// ---------------- TRANSACTIONS API ----------------
export const transactionApi = {
  async getAll(customerId?: string): Promise<{ list: Transaction[]; map: Record<string, Transaction[]> }> {
    try {
      const url = customerId ? `/transactions?customerId=${customerId}` : '/transactions';
      const res = await apiRequest<{ transactions: Transaction[]; transactionsMap: Record<string, Transaction[]> }>(url);
      if (res.transactions) {
        saveTransactions(res.transactionsMap || {});
        return {
          list: res.transactions || [],
          map: res.transactionsMap || {},
        };
      }
    } catch (err) {
      console.warn('API getAll transactions fallback to local storage:', err);
    }
    const map = loadTransactions();
    const list = customerId ? map[customerId] || [] : Object.values(map).flat();
    return { list, map };
  },

  async saveStrict(tx: Transaction): Promise<Transaction> {
    const res = await apiRequest<{ transaction: Transaction }>('/transactions', {
      method: 'POST',
      body: JSON.stringify(tx),
    });
    const saved = res.transaction || tx;
    const map = loadTransactions();
    const arr = map[tx.customerId] || [];
    const idx = arr.findIndex((t) => t.id === tx.id);
    if (idx >= 0) arr[idx] = saved;
    else arr.unshift(saved);
    map[tx.customerId] = arr;
    saveTransactions(map);
    return saved;
  },

  async save(tx: Transaction): Promise<Transaction> {
    try {
      return await this.saveStrict(tx);
    } catch (err) {
      console.warn('API save transaction fallback to local storage:', err);
    }
    const map = loadTransactions();
    const arr = map[tx.customerId] || [];
    const idx = arr.findIndex((t) => t.id === tx.id);
    if (idx >= 0) arr[idx] = tx;
    else arr.unshift(tx);
    map[tx.customerId] = arr;
    saveTransactions(map);
    return tx;
  },

  async deleteStrict(txId: string): Promise<void> {
    await apiRequest(`/transactions/${txId}`, { method: 'DELETE' });
    const map = loadTransactions();
    for (const cId in map) {
      map[cId] = map[cId].filter((t) => t.id !== txId);
    }
    saveTransactions(map);
  },

  async delete(txId: string): Promise<void> {
    try {
      await this.deleteStrict(txId);
      return;
    } catch (err) {
      console.warn('API delete transaction fallback to local storage:', err);
    }
    const map = loadTransactions();
    for (const cId in map) {
      map[cId] = map[cId].filter((t) => t.id !== txId);
    }
    saveTransactions(map);
  },
};

// ---------------- EXPENSES / CASHBOOK API ----------------
export const expenseApi = {
  async getAll(): Promise<DailyExpense[]> {
    try {
      const res = await apiRequest<{ expenses: DailyExpense[] }>('/expenses');
      if (res.expenses) {
        saveDailyExpenses(res.expenses);
        return res.expenses;
      }
    } catch (err) {
      console.warn('API getAll expenses fallback to local storage:', err);
    }
    return loadDailyExpenses();
  },

  async saveStrict(expense: DailyExpense): Promise<void> {
    await apiRequest('/expenses', {
      method: 'POST',
      body: JSON.stringify(expense),
    });
    const local = loadDailyExpenses();
    const idx = local.findIndex((e) => e.id === expense.id);
    if (idx >= 0) local[idx] = expense;
    else local.unshift(expense);
    saveDailyExpenses(local);
  },

  async save(expense: DailyExpense): Promise<void> {
    try {
      await this.saveStrict(expense);
      return;
    } catch (err) {
      console.warn('API save expense fallback to local storage:', err);
    }
    const local = loadDailyExpenses();
    const idx = local.findIndex((e) => e.id === expense.id);
    if (idx >= 0) local[idx] = expense;
    else local.unshift(expense);
    saveDailyExpenses(local);
  },

  async deleteStrict(expenseId: string): Promise<void> {
    await apiRequest(`/expenses/${expenseId}`, { method: 'DELETE' });
    const local = loadDailyExpenses().filter((e) => e.id !== expenseId);
    saveDailyExpenses(local);
  },

  async delete(expenseId: string): Promise<void> {
    try {
      await this.deleteStrict(expenseId);
      return;
    } catch (err) {
      console.warn('API delete expense fallback to local storage:', err);
    }
    const local = loadDailyExpenses().filter((e) => e.id !== expenseId);
    saveDailyExpenses(local);
  },
};

// ---------------- STORE PROFILE API ----------------
export const storeApi = {
  async getProfile(): Promise<StoreProfile> {
    try {
      const res = await apiRequest<{ profile: StoreProfile }>('/store/profile');
      if (res.profile) {
        saveStoreProfile(res.profile);
        return res.profile;
      }
    } catch (err) {
      console.warn('API getProfile fallback to local storage:', err);
    }
    return loadStoreProfile();
  },

  async saveProfileStrict(profile: StoreProfile): Promise<void> {
    await apiRequest('/store/profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    });
    saveStoreProfile(profile);
  },

  async saveProfile(profile: StoreProfile): Promise<void> {
    try {
      await this.saveProfileStrict(profile);
      return;
    } catch (err) {
      console.warn('API saveProfile fallback to local storage:', err);
    }
    saveStoreProfile(profile);
  },

  async updateProfilePicture(photoUrl: string): Promise<string> {
    try {
      const res = await apiRequest<{ success: boolean; photoUrl: string }>('/store/profile-picture', {
        method: 'POST',
        body: JSON.stringify({ photoUrl }),
      });
      const current = loadStoreProfile();
      current.logoUrl = res.photoUrl || photoUrl;
      saveStoreProfile(current);
      return res.photoUrl || photoUrl;
    } catch (err) {
      console.warn('API updateProfilePicture fallback to local storage:', err);
      const current = loadStoreProfile();
      current.logoUrl = photoUrl;
      saveStoreProfile(current);
      return photoUrl;
    }
  },

  async syncAllStrict(
    store: StoreProfile,
    customers: Customer[],
    transactions: Record<string, Transaction[]>,
    expenses: DailyExpense[] = []
  ): Promise<void> {
    await apiRequest('/store/sync-all', {
      method: 'POST',
      body: JSON.stringify({ store, customers, transactions, expenses }),
    });
    saveStoreProfile(store);
    saveCustomers(customers);
    saveTransactions(transactions);
    saveDailyExpenses(expenses);
  },

  async syncAll(
    store: StoreProfile,
    customers: Customer[],
    transactions: Record<string, Transaction[]>,
    expenses: DailyExpense[] = []
  ): Promise<void> {
    try {
      await this.syncAllStrict(store, customers, transactions, expenses);
    } catch (err) {
      console.warn('API syncAll fallback to local storage:', err);
      saveStoreProfile(store);
      saveCustomers(customers);
      saveTransactions(transactions);
      saveDailyExpenses(expenses);
    }
  },
};

// ---------------- FIELD OFFICER API ----------------
export const fieldOfficerApi = {
  async getAll(): Promise<FieldOfficer[]> {
    const res = await apiRequest<{ fieldOfficers: FieldOfficer[] }>('/field-officers');
    return res.fieldOfficers || [];
  },

  async save(officer: Partial<FieldOfficer> & { password?: string }): Promise<{ message: string; fieldOfficer: FieldOfficer }> {
    return await apiRequest<{ message: string; fieldOfficer: FieldOfficer }>('/field-officers', {
      method: 'POST',
      body: JSON.stringify(officer),
    });
  },

  async quickControl(
    id: string,
    updates: {
      status?: 'active' | 'inactive';
      canDisburseLoan?: boolean;
      canWithdrawSavings?: boolean;
      assignedCenters?: string[];
    }
  ): Promise<{ message: string; fieldOfficer: FieldOfficer }> {
    return await apiRequest<{ message: string; fieldOfficer: FieldOfficer }>(
      `/field-officers/${encodeURIComponent(id)}/quick-control`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      }
    );
  },

  async getActivitySummary(): Promise<{
    summaryByOfficer: FieldOfficerActivitySummary[];
    ownerTodayCollection: number;
    ownerTodayTxCount: number;
    today: string;
  }> {
    return await apiRequest('/field-officers/activity-summary');
  },

  async delete(id: string): Promise<{ message: string }> {
    return await apiRequest<{ message: string }>(`/field-officers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};

// ---------------- PUBLIC PLATFORM CONTROL CONFIG API ----------------
export const platformConfigApi = {
  async getPublicConfig(): Promise<PlatformControlConfig> {
    try {
      const res = await apiRequest<{ config: PlatformControlConfig }>('/subscription/platform-config');
      return res.config || DEFAULT_PLATFORM_CONFIG;
    } catch {
      return DEFAULT_PLATFORM_CONFIG;
    }
  },
};

// ---------------- MEDIA UPLOAD API ----------------
export const mediaApi = {
  async upload(
    dataUrl: string,
    scope: 'profile_photo' | 'member_photo' | 'nominee_photo' | 'guarantor_photo'
  ): Promise<{ success: boolean; mediaId: string; url: string }> {
    return await apiRequest<{ success: boolean; mediaId: string; url: string }>('/media/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, scope }),
    });
  },
};

// ---------------- PRODUCTS & INVENTORY API ----------------
export const productApi = {
  async getAll(): Promise<any[]> {
    try {
      const res = await apiRequest<{ products: any[] }>('/products').catch(() => null);
      return res?.products || [];
    } catch {
      return [];
    }
  },

  async getByCode(code: string): Promise<any | null> {
    try {
      const res = await apiRequest<{ product: any }>(`/products/by-code/${encodeURIComponent(code)}`);
      return res?.product || null;
    } catch {
      return null;
    }
  },

  async save(product: any): Promise<{ message: string; product: any }> {
    return await apiRequest<{ message: string; product: any }>('/products', {
      method: 'POST',
      body: JSON.stringify(product),
    });
  },

  async delete(productId: string): Promise<{ message: string }> {
    return await apiRequest<{ message: string }>(`/products/${productId}`, {
      method: 'DELETE',
    });
  },

  async batchSync(products: any[]): Promise<{ message: string }> {
    return await apiRequest<{ message: string }>('/products/batch', {
      method: 'POST',
      body: JSON.stringify({ products }),
    });
  },
};

// ---------------- SUBSCRIPTIONS & USER PAYMENTS API ----------------
export const subscriptionApi = {
  async getPlans() {
    try {
      const res = await apiRequest<{ plans: any[] }>('/subscription/plans');
      return res.plans || [];
    } catch {
      return [];
    }
  },

  async getPaymentSettings(): Promise<SystemPaymentSettings> {
    try {
      const res = await apiRequest<{ settings: SystemPaymentSettings }>('/subscription/payment-settings');
      return res.settings;
    } catch {
      return {
        id: 'system_payment_settings',
        isSubscriptionSystemEnabled: false,
        bkash: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'বিকাশ সেন্ড মানি করুন' } },
        nagad: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'নগদ সেন্ড মানি করুন' } },
        rocket: { isEnabled: true, personal: { number: '01306908115-8', accountType: 'personal', instructions: 'রকেট সেন্ড মানি করুন' } },
        upay: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'উপায় সেন্ড মানি করুন' } },
        bankTransfer: { isEnabled: true, accounts: [] },
        gateways: [],
        updatedAt: Date.now(),
      };
    }
  },

  async getMyStatus(): Promise<{
    subscriptionExpiresAt: number;
    isExpired: boolean;
    daysRemaining: number;
    msRemaining: number;
    hasPendingPayment: boolean;
    pendingPayment?: any;
    status: 'active' | 'expired' | 'pending_verification';
  }> {
    try {
      return await apiRequest('/subscription/my-status');
    } catch {
      const expiresAt = Date.now() + 36500 * 86400000;
      return {
        subscriptionExpiresAt: expiresAt,
        isExpired: false,
        daysRemaining: 36500,
        msRemaining: 36500 * 86400000,
        hasPendingPayment: false,
        status: 'active',
      };
    }
  },

  async submitPayment(paymentData: Partial<PaymentRecord>): Promise<void> {
    const res = await apiRequest<{ success: boolean; message?: string }>('/subscription/submit-payment', {
      method: 'POST',
      body: JSON.stringify(paymentData),
    });
    return;
  },

  async getMyPayments(): Promise<PaymentRecord[]> {
    try {
      const res = await apiRequest<{ payments: PaymentRecord[] }>('/subscription/my-payments');
      return res.payments || [];
    } catch {
      return [];
    }
  },

  async getDashboardBanners(): Promise<any> {
    try {
      const res = await apiRequest<{ settings: any }>('/subscription/dashboard-banners');
      return res.settings;
    } catch {
      return null;
    }
  },
};

// ---------------- SUPPORT API ----------------
export const supportApi = {
  async getMessages(markRead = false): Promise<SupportMessage[]> {
    const query = markRead ? '?markRead=1' : '';
    const res = await apiRequest<{ messages: SupportMessage[] }>(`/support/messages${query}`);
    return res.messages || [];
  },

  async getUnreadCount(): Promise<number> {
    try {
      const res = await apiRequest<{ unreadCount: number }>('/support/unread-count');
      return Number(res.unreadCount || 0);
    } catch {
      return 0;
    }
  },

  async markAsRead(): Promise<void> {
    await apiRequest('/support/mark-read', {
      method: 'POST',
    });
  },

  async sendMessage(text: string): Promise<SupportMessage> {
    const res = await apiRequest<{ supportMessage: SupportMessage }>('/support/send', {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
    if (!res?.supportMessage) {
      throw new Error('সার্ভার থেকে মেসেজের নিশ্চিতকরণ পাওয়া যায়নি');
    }
    return res.supportMessage;
  },
};

// ---------------- NOTIFICATIONS, ANNOUNCEMENTS, APP UPDATE ----------------
export const notificationApi = {
  async getNotifications(): Promise<AdminNotification[]> {
    try {
      const res = await apiRequest<{ notifications: AdminNotification[] }>('/notifications');
      return res.notifications || [];
    } catch (err) {
      return [];
    }
  },

  async getAdminNotifications(): Promise<AdminNotification[]> {
    try {
      const res = await apiRequest<{ notifications: AdminNotification[] }>('/notifications/admin-all');
      return res.notifications || [];
    } catch (err) {
      return this.getNotifications();
    }
  },

  async sendNotification(notif: Partial<AdminNotification>): Promise<AdminNotification | null> {
    try {
      const res = await apiRequest<{ message: string; notification: AdminNotification }>('/notifications', {
        method: 'POST',
        body: JSON.stringify(notif),
      });
      return res.notification;
    } catch (err) {
      return null;
    }
  },

  async markAsRead(id: string): Promise<void> {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    } catch (err) {}
  },

  async markAllAsRead(): Promise<void> {
    try {
      await apiRequest('/notifications/read-all', { method: 'POST' });
    } catch (err) {}
  },

  async deleteNotification(id: string): Promise<void> {
    try {
      await apiRequest(`/notifications/${id}`, { method: 'DELETE' });
    } catch (err) {}
  },

  async getAnnouncements(): Promise<Announcement[]> {
    try {
      const res = await apiRequest<{ announcements: Announcement[] }>('/notifications/announcements');
      return res.announcements || [];
    } catch (err) {
      return [];
    }
  },

  async saveAnnouncement(ann: Partial<Announcement>): Promise<void> {
    try {
      await apiRequest('/notifications/announcements', {
        method: 'POST',
        body: JSON.stringify(ann),
      });
    } catch (err) {}
  },

  async deleteAnnouncement(id: string): Promise<void> {
    try {
      await apiRequest(`/notifications/announcements/${id}`, {
        method: 'DELETE',
      });
    } catch (err) {}
  },

  async getAppUpdate(): Promise<AppUpdateConfig> {
    try {
      const res = await apiRequest<{ config: AppUpdateConfig }>('/notifications/app-update');
      return res.config;
    } catch {
      return {
        id: 'app_update',
        versionName: '2.5.0',
        versionCode: 25,
        minRequiredVersion: '2.0.0',
        isForceUpdate: false,
        updateTitle: 'নতুন আপডেট উপলব্ধ!',
        releaseNotes: '• ডিজিটাল ক্যাশ মেমো ডিজাইন উন্নত করা হয়েছে\n• দ্রুত ব্যাকআপ ও ইনস্ট্যান্ট সিঙ্ক',
        downloadUrl: 'https://play.google.com/store/apps',
        updatedAt: Date.now(),
      };
    }
  },

  async saveAppUpdate(config: AppUpdateConfig): Promise<void> {
    try {
      await apiRequest('/notifications/app-update', {
        method: 'POST',
        body: JSON.stringify(config),
      });
    } catch (err) {}
  },
};

// ---------------- ADMIN & STAFF API ----------------
export const adminApi = {
  async getUsers(): Promise<AppUser[]> {
    const res = await apiRequest<{ users: AppUser[] }>('/admin/users');
    return res.users || [];
  },

  async updateUser(userId: string, data: Partial<AppUser>): Promise<void> {
    await apiRequest(`/admin/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async extendSubscription(userId: string, days: number, planName?: string): Promise<void> {
    await apiRequest(`/admin/users/${userId}/extend-subscription`, {
      method: 'POST',
      body: JSON.stringify({ days, planName }),
    });
  },

  async deleteUser(userId: string): Promise<void> {
    await apiRequest(`/admin/users/${userId}`, { method: 'DELETE' });
  },

  async resetUserPassword(
    userId: string,
    newPassword?: string
  ): Promise<{
    success: boolean;
    smsSent: boolean;
    maskedPhone: string;
    tempPin?: string;
    message: string;
  }> {
    return await apiRequest(`/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify(newPassword ? { newPassword } : {}),
    });
  },

  async getPayments(): Promise<PaymentRecord[]> {
    try {
      const res = await apiRequest<{ payments: PaymentRecord[] }>('/admin/payments');
      return res.payments || [];
    } catch {
      return [];
    }
  },

  async approvePayment(paymentId: string, adminNotes?: string): Promise<void> {
    try {
      await apiRequest(`/admin/payments/${paymentId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ adminNotes }),
      });
    } catch {}
  },

  async rejectPayment(paymentId: string, rejectedReason?: string): Promise<void> {
    try {
      await apiRequest(`/admin/payments/${paymentId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ rejectedReason }),
      });
    } catch {}
  },

  async deletePayment(paymentId: string): Promise<void> {
    try {
      await apiRequest(`/admin/payments/${paymentId}`, {
        method: 'DELETE',
      });
    } catch {}
  },

  async refundPayment(paymentId: string, refundStatus: any, refundReason?: string, refundAmount?: number): Promise<void> {
    try {
      await apiRequest(`/admin/payments/${paymentId}/refund`, {
        method: 'POST',
        body: JSON.stringify({ refundStatus, refundReason, refundAmount }),
      });
    } catch {}
  },

  async getPaymentSettings(): Promise<SystemPaymentSettings> {
    try {
      const res = await apiRequest<{ settings: SystemPaymentSettings }>('/admin/payment-settings');
      return res.settings;
    } catch {
      return {
        id: 'system_payment_settings',
        bkash: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'বিকাশ সেন্ড মানি করুন' } },
        nagad: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'নগদ সেন্ড মানি করুন' } },
        rocket: { isEnabled: true, personal: { number: '01306908115-8', accountType: 'personal', instructions: 'রকেট সেন্ড মানি করুন' } },
        upay: { isEnabled: true, personal: { number: '01306908115', accountType: 'personal', instructions: 'উপায় সেন্ড মানি করুন' } },
        bankTransfer: { isEnabled: true, accounts: [] },
        gateways: [],
        customPlans: [],
        updatedAt: Date.now(),
      };
    }
  },

  async updatePaymentSettings(settings: SystemPaymentSettings): Promise<void> {
    try {
      await apiRequest('/admin/payment-settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
    } catch (err) {
      console.error('Failed to update payment settings on server:', err);
      throw err;
    }
  },

  async getStaff(): Promise<StaffMember[]> {
    try {
      const res = await apiRequest<{ staff: StaffMember[] }>('/admin/staff');
      return res.staff || [];
    } catch {
      return [];
    }
  },

  async createStaff(staffData: Partial<StaffMember>): Promise<{ message: string; staffId?: string }> {
    return await apiRequest<{ message: string; staffId?: string }>('/admin/staff', {
      method: 'POST',
      body: JSON.stringify(staffData),
    });
  },

  async updateStaff(staffId: string, staffData: Partial<StaffMember>): Promise<{ message: string; staffId?: string }> {
    return await apiRequest<{ message: string; staffId?: string }>(`/admin/staff/${staffId}`, {
      method: 'PUT',
      body: JSON.stringify(staffData),
    });
  },

  async deleteStaff(staffId: string): Promise<{ message: string }> {
    return await apiRequest<{ message: string }>(`/admin/staff/${staffId}`, { method: 'DELETE' });
  },

  async getDbStatus(): Promise<{ connected: boolean; message: string; provider: string; databaseName?: string; userCount?: number }> {
    try {
      return await apiRequest<{ connected: boolean; message: string; provider: string; databaseName?: string; userCount?: number }>('/admin/db-status');
    } catch (err: any) {
      return {
        connected: false,
        message: err.message || 'ডাটাবেজ কানেকশন বিচ্ছিন্ন',
        provider: 'Disconnected',
      };
    }
  },

  async getDataSummary(): Promise<{
    databaseConnected: boolean;
    postgresCounts: Record<string, number> | null;
    activeCounts: Record<string, number>;
    timestamp: number;
  }> {
    return await apiRequest('/admin/data/summary');
  },

  async exportMasterBackup(): Promise<any> {
    return await apiRequest('/admin/data/export-full');
  },

  async importMasterBackup(data: any, mode: 'merge' | 'replace' = 'merge'): Promise<{
    success: boolean;
    message: string;
    imported: {
      users: number;
      stores: number;
      customers: number;
      transactions: number;
      expenses: number;
      products: number;
      payments: number;
    };
    postgresSynced: boolean;
  }> {
    return await apiRequest('/admin/data/import-full', {
      method: 'POST',
      body: JSON.stringify({ data, mode }),
    });
  },

  async importSpecificTable(tableName: string, rows: any[], mode: 'merge' | 'replace' = 'merge'): Promise<{
    success: boolean;
    message: string;
    imported: any;
    postgresSynced: boolean;
  }> {
    return await apiRequest('/admin/data/import-table', {
      method: 'POST',
      body: JSON.stringify({ tableName, rows, mode }),
    });
  },

  // ---------------- LIVE DB VIEWER API ----------------
  async getLiveDbOverview(): Promise<{
    connected: boolean;
    storageType?: string;
    database: string;
    cluster?: string;
    host?: string;
    port?: number;
    region?: string;
    ssl?: string;
    latencyMs: number;
    dbEngine: string;
    versionSummary?: string;
    tables: Array<{ name: string; rowCount: number; columnCount: number; error?: string }>;
    totalRows: number;
    timestamp: number;
    error?: string;
  }> {
    return await apiRequest('/admin/live-db/overview');
  },

  async getLiveDbTable(
    tableName: string,
    params: { page?: number; limit?: number; search?: string; sortBy?: string; sortOrder?: 'ASC' | 'DESC' } = {}
  ): Promise<{
    tableName: string;
    columns: Array<{ name: string; type: string; isNullable: boolean; defaultVal?: any }>;
    rows: any[];
    totalCount: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.search) query.set('search', params.search);
    if (params.sortBy) query.set('sortBy', params.sortBy);
    if (params.sortOrder) query.set('sortOrder', params.sortOrder);
    return await apiRequest(`/admin/live-db/table/${encodeURIComponent(tableName)}?${query.toString()}`);
  },

  async runLiveDbQuery(sql: string): Promise<{
    columns: string[];
    rows: any[];
    rowCount: number;
    executionTimeMs: number;
  }> {
    return await apiRequest('/admin/live-db/query', {
      method: 'POST',
      body: JSON.stringify({ sql }),
    });
  },

  async getSupportThreads(): Promise<SupportThread[]> {
    try {
      const res = await apiRequest<{ threads: SupportThread[] }>('/admin/support/threads');
      return res.threads || [];
    } catch {
      return [];
    }
  },

  async getSupportMessages(userId: string): Promise<SupportMessage[]> {
    try {
      const res = await apiRequest<{ messages: SupportMessage[] }>(
        `/admin/support/${encodeURIComponent(userId)}/messages`
      );
      return res.messages || [];
    } catch {
      return [];
    }
  },

  async replySupport(userId: string, text: string): Promise<SupportMessage> {
    const res = await apiRequest<{ supportMessage: SupportMessage }>('/admin/support/reply', {
      method: 'POST',
      body: JSON.stringify({ userId, text }),
    });
    if (!res?.supportMessage) {
      throw new Error('রিপ্লাই সেভ হয়েছে কি না নিশ্চিত করা যায়নি');
    }
    return res.supportMessage;
  },

  async markSupportRead(userId: string): Promise<void> {
    await apiRequest(`/admin/support/${encodeURIComponent(userId)}/mark-read`, {
      method: 'POST',
    });
  },

  async updateSupportStatus(userId: string, status: 'open' | 'closed'): Promise<void> {
    await apiRequest(`/admin/support/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async deleteSupportThread(userId: string): Promise<void> {
    await apiRequest(`/admin/support/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
  },

  async getActivityLogs(): Promise<AdminActivityLog[]> {
    try {
      const res = await apiRequest<{ logs: AdminActivityLog[] }>('/admin/activity-logs');
      return Array.isArray(res.logs) ? res.logs : [];
    } catch {
      return [];
    }
  },

  async createActivityLog(logData: Partial<AdminActivityLog>): Promise<AdminActivityLog | null> {
    try {
      const res = await apiRequest<{ success: boolean; log: AdminActivityLog }>('/admin/activity-logs', {
        method: 'POST',
        body: JSON.stringify(logData),
      });
      return res.log || null;
    } catch {
      return null;
    }
  },

  async clearActivityLogs(): Promise<void> {
    try {
      await apiRequest('/admin/activity-logs', {
        method: 'DELETE',
      });
    } catch {}
  },

  async deleteActivityLog(logId: string): Promise<void> {
    try {
      await apiRequest(`/admin/activity-logs/${encodeURIComponent(logId)}`, {
        method: 'DELETE',
      });
    } catch {}
  },

  async getSuperAdminProfile(): Promise<{ id: string; name: string; email: string; phone: string; role: string }> {
    try {
      return await apiRequest('/admin/super-admin/profile');
    } catch {
      return {
        id: 'usr_super_admin',
        name: 'সুপার অ্যাডমিন',
        email: 'siftibrahim@gmail.com',
        phone: '01306908115',
        role: 'super_admin',
      };
    }
  },

  async updateSuperAdminCredentials(data: {
    name?: string;
    email?: string;
    phone?: string;
  }): Promise<{ message: string; updatedEmail?: string }> {
    return await apiRequest('/admin/super-admin/credentials', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  async getSmsConfig(): Promise<{
    provider: 'greenweb' | 'bulksmsbd' | 'alphasms' | 'mimsms' | 'custom';
    senderId: string;
    username: string;
    customUrl: string;
    isEnabled: boolean;
    hasApiKey: boolean;
    maskedApiKey: string;
    serverIp?: string;
  }> {
    try {
      return await apiRequest('/admin/sms-config');
    } catch {
      return {
        provider: 'bulksmsbd',
        senderId: '',
        username: '',
        customUrl: '',
        isEnabled: false,
        hasApiKey: false,
        maskedApiKey: '',
        serverIp: '',
      };
    }
  },

  async saveSmsConfig(config: {
    provider?: string;
    apiKey?: string;
    senderId?: string;
    username?: string;
    customUrl?: string;
    isEnabled?: boolean;
  }): Promise<{ message: string; serverIp?: string }> {
    return await apiRequest('/admin/sms-config', {
      method: 'POST',
      body: JSON.stringify(config),
    });
  },

  async testSms(phone: string, message?: string): Promise<any> {
    try {
      return await apiRequest('/admin/sms-test', {
        method: 'POST',
        body: JSON.stringify({ phone, message }),
      });
    } catch (adminErr) {
      try {
        return await apiRequest('/sms/test', {
          method: 'POST',
          body: JSON.stringify({ phone, message }),
        });
      } catch {
        throw adminErr;
      }
    }
  },

  async resetSubscription(
    userId: string,
    mode: 'trial' | 'expired' | 'custom',
    customDays?: number,
    note?: string,
    planName?: string
  ): Promise<{ message: string; subscriptionExpiresAt: number; subscriptionPlan: string; subscriptionStatus: string }> {
    return await apiRequest(`/admin/users/${userId}/reset-subscription`, {
      method: 'POST',
      body: JSON.stringify({ mode, customDays, note, planName }),
    });
  },

  async impersonateUser(userId: string): Promise<{ token: string; user: any; store: any; message: string }> {
    return await apiRequest(`/admin/impersonate/${userId}`, {
      method: 'POST',
    });
  },

  async getCategorySandboxAccounts(): Promise<any[]> {
    const res = await apiRequest<{ accounts: any[] }>('/admin/sandbox-accounts');
    return Array.isArray(res?.accounts) ? res.accounts : [];
  },

  async enterCategorySandbox(categoryId: string): Promise<{ token: string; user: any; store: any; message: string }> {
    return await apiRequest(`/admin/sandbox-accounts/${encodeURIComponent(categoryId)}/enter`, {
      method: 'POST',
    });
  },

  async getAdSettings(): Promise<any> {
    try {
      const res = await apiRequest<{ settings: any }>('/admin/ad-settings');
      return res.settings;
    } catch {
      return {
        isAdsEnabled: true,
        adProvider: 'hybrid',
        adsensePublisherId: 'ca-pub-1307182840858217',
        bannerAdSlotId: '',
        cardAdSlotId: '4378626379',
        footerAdSlotId: '6701537382',
        adFormat: 'horizontal',
        enableAutoAds: true,
        adTestMode: false,
        admobEnabled: true,
        admobAppId: '',
        admobBannerUnitId: '',
        admobFooterBannerUnitId: '',
        admobInterstitialUnitId: '',
        admobTestMode: false,
        bannerAdEnabled: false,
        dashboardCardAdEnabled: true,
        footerBannerAdEnabled: true,
      };
    }
  },

  async saveAdSettings(settings: any): Promise<{ message: string }> {
    return await apiRequest('/admin/ad-settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
  },

  async getDashboardBanners(): Promise<any> {
    try {
      const res = await apiRequest<{ settings: any }>('/admin/dashboard-banners');
      return res.settings;
    } catch {
      return null;
    }
  },

  async saveDashboardBanners(settings: any): Promise<{ message: string }> {
    return await apiRequest('/admin/dashboard-banners', {
      method: 'POST',
      body: JSON.stringify({ settings }),
    });
  },

  async addUserSms(userId: string, amount: number, note?: string): Promise<{ message: string; newBalance: number }> {
    return await apiRequest(`/admin/users/${userId}/add-sms`, {
      method: 'POST',
      body: JSON.stringify({ amount, note }),
    });
  },

  async getAdminSmsLogs(): Promise<any[]> {
    try {
      const res = await apiRequest<{ logs: any[] }>('/admin/sms-logs');
      return res.logs || [];
    } catch {
      return [];
    }
  },

  async getAdminSmsPurchases(): Promise<any[]> {
    try {
      const res = await apiRequest<{ purchases: any[] }>('/admin/sms-purchases');
      return res.purchases || [];
    } catch {
      return [];
    }
  },

  async approveSmsPurchase(purchaseId: string): Promise<{ message: string; newBalance?: number }> {
    return await apiRequest(`/admin/sms-purchases/${purchaseId}/approve`, {
      method: 'POST',
    });
  },

  async rejectSmsPurchase(purchaseId: string, reason?: string): Promise<{ message: string }> {
    return await apiRequest(`/admin/sms-purchases/${purchaseId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async setSmsBalance(userId: string, balance: number, note?: string): Promise<{ message: string; balance: number }> {
    return await apiRequest(`/admin/users/${userId}/set-sms-balance`, {
      method: 'POST',
      body: JSON.stringify({ balance, note }),
    });
  },

  async addSmsBalance(userId: string, amount: number, note?: string): Promise<{ message: string; newBalance: number }> {
    return await apiRequest(`/admin/users/${userId}/add-sms`, {
      method: 'POST',
      body: JSON.stringify({ amount, note }),
    });
  },

  async getSmsPackages(): Promise<any[]> {
    try {
      const res = await apiRequest<{ packages: any[] }>('/admin/sms-packages');
      return res.packages || [];
    } catch {
      return [];
    }
  },

  async saveSmsPackages(packages: any[]): Promise<{ success: boolean; message: string; packages: any[] }> {
    return await apiRequest('/admin/sms-packages', {
      method: 'PUT',
      body: JSON.stringify({ packages }),
    });
  },

  async resetUserSms(userId: string, reason?: string): Promise<{ message: string; balance: number }> {
    return await apiRequest(`/admin/users/${userId}/reset-sms`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  async resetUserSubscription(userId: string): Promise<{ message: string }> {
    return await apiRequest(`/admin/users/${userId}/reset-subscription`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  async getTagadaTemplates(): Promise<TagadaTemplate[]> {
    try {
      const res = await apiRequest<{ templates: TagadaTemplate[] }>('/admin/tagada-templates');
      return res.templates || [];
    } catch {
      return [];
    }
  },

  async saveTagadaTemplates(templates: TagadaTemplate[]): Promise<{ success: boolean; message: string; templates: TagadaTemplate[] }> {
    return await apiRequest('/admin/tagada-templates', {
      method: 'POST',
      body: JSON.stringify({ templates }),
    });
  },

  async getPlatformConfig(): Promise<PlatformControlConfig> {
    try {
      const res = await apiRequest<{ config: PlatformControlConfig }>('/admin/platform-config');
      return res.config || DEFAULT_PLATFORM_CONFIG;
    } catch {
      return DEFAULT_PLATFORM_CONFIG;
    }
  },

  async savePlatformConfig(
    config: Partial<PlatformControlConfig>
  ): Promise<{ success: boolean; message: string; config: PlatformControlConfig }> {
    return await apiRequest('/admin/platform-config', {
      method: 'PUT',
      body: JSON.stringify({ config }),
    });
  },

  async sendGreetingMessage(payload: {
    userId?: string;
    phone?: string;
    recipientName?: string;
    title?: string;
    message: string;
    sendSms?: boolean;
    sendInApp?: boolean;
    bonusSms?: number;
  }): Promise<{
    success: boolean;
    smsSent: boolean;
    smsError?: string;
    inAppSent: boolean;
    creditedSms: number;
    newSmsBalance?: number;
    message: string;
  }> {
    return await apiRequest('/admin/send-greeting-message', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async runDiagnostics(autoFixAll = false): Promise<{ report: SystemDiagnosticsReport }> {
    return await apiRequest('/admin/diagnostics/run', {
      method: 'POST',
      body: JSON.stringify({ autoFixAll }),
    });
  },

  async repairUser(
    userId: string,
    payload?: { targetBusinessType?: string; recalculateBalances?: boolean }
  ): Promise<{
    success: boolean;
    message: string;
    businessType: string;
    totalCustomers: number;
    totalTransactions: number;
    balancesAdjusted: number;
  }> {
    return await apiRequest(`/admin/users/${encodeURIComponent(userId)}/repair`, {
      method: 'POST',
      body: JSON.stringify(payload || { recalculateBalances: true }),
    });
  },

  async getUserHistoryOverview(params?: { search?: string; limit?: number }): Promise<any> {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return await apiRequest(`/admin/user-history/overview${q ? `?${q}` : ''}`);
  },

  async getUserFullHistoryByPhone(params: { phone?: string; userId?: string }): Promise<any> {
    const qs = new URLSearchParams();
    if (params.phone) qs.set('phone', params.phone);
    if (params.userId) qs.set('userId', params.userId);
    return await apiRequest(`/admin/user-history/by-phone?${qs.toString()}`);
  },

  async getVisitorAnalytics(params?: {
    app?: 'all' | 'twinghisabi' | 'twingsave';
    range?: 'today' | '7d' | '30d' | '3m';
    search?: string;
    limit?: number;
  }): Promise<any> {
    const qs = new URLSearchParams();
    if (params?.app) qs.set('app', params.app);
    if (params?.range) qs.set('range', params.range);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    return await apiRequest(`/admin/visitor-analytics?${qs.toString()}`);
  },

  async cleanupVisitorAnalytics(): Promise<{
    ok: boolean;
    oldestKeptMonth: string;
    keptMonths: string[];
    deletedStatsCount: number;
    deletedLogsCount: number;
    cleanedAt: number;
  }> {
    return await apiRequest('/admin/visitor-analytics/cleanup', {
      method: 'POST',
    });
  },

  async getStoreApps(): Promise<{ apps: any[]; categories?: string[]; countdownSec: number }> {
    return await apiRequest('/admin/apps');
  },

  async saveStoreAppCategories(categories: string[]): Promise<{ ok: boolean; categories: string[]; message: string }> {
    return await apiRequest('/admin/apps/categories', {
      method: 'PUT',
      body: JSON.stringify({ categories }),
    });
  },

  async saveStoreAppCountdown(countdownSec: number): Promise<{ ok: boolean; countdownSec: number; message: string }> {
    return await apiRequest('/admin/apps/countdown', {
      method: 'PUT',
      body: JSON.stringify({ countdownSec }),
    });
  },

  async createStoreApp(payload: Record<string, any>): Promise<{ app: any; message: string }> {
    return await apiRequest('/admin/apps', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateStoreApp(id: string, payload: Record<string, any>): Promise<{ app: any; message: string }> {
    return await apiRequest(`/admin/apps/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async toggleStoreApp(id: string): Promise<{ ok: boolean; id: string; isPublished: boolean }> {
    return await apiRequest(`/admin/apps/${encodeURIComponent(id)}/toggle`, {
      method: 'PATCH',
    });
  },

  async deleteStoreApp(id: string): Promise<{ ok: boolean; id: string; message: string }> {
    return await apiRequest(`/admin/apps/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};

// ---------------- USER SMS API ----------------
export const userSmsApi = {
  async getTagadaTemplates(): Promise<TagadaTemplate[]> {
    try {
      const res = await apiRequest<{ templates: TagadaTemplate[] }>('/sms/tagada-templates');
      return res.templates || [];
    } catch {
      return [];
    }
  },

  async getBalance(): Promise<{
    balance: number;
    totalSent: number;
    hasPendingPurchase?: boolean;
    pendingCount?: number;
    pendingPurchase?: any;
    latestConfirmed?: any;
  }> {
    try {
      return await apiRequest<{
        balance: number;
        totalSent: number;
        hasPendingPurchase?: boolean;
        pendingCount?: number;
        pendingPurchase?: any;
        latestConfirmed?: any;
      }>('/sms/balance');
    } catch {
      return { balance: 0, totalSent: 0, hasPendingPurchase: false, pendingCount: 0 };
    }
  },

  async getLogs(): Promise<any[]> {
    try {
      const res = await apiRequest<{ logs: any[] }>('/sms/logs');
      return res.logs || [];
    } catch {
      return [];
    }
  },

  async getMyPurchases(): Promise<any[]> {
    try {
      const res = await apiRequest<{ purchases: any[] }>('/sms/my-purchases');
      return res.purchases || [];
    } catch {
      return [];
    }
  },

  async getPackages(): Promise<any[]> {
    try {
      const res = await apiRequest<{ packages: any[] }>('/sms/packages');
      return res.packages || [];
    } catch {
      return [];
    }
  },

  async sendSms(params: {
    customerName?: string;
    customerPhone: string;
    templateId?: string;
    dueAmount?: number;
    storeName?: string;
    storePhone?: string;
    currencySymbol?: string;
    message?: string;
    smsType?: string;
  }): Promise<{
    success: boolean;
    message: string;
    sentMessage?: string;
    newBalance: number;
  }> {
    return await apiRequest('/sms/send', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  async purchasePackage(params: {
    packageId: string;
    paymentMethod: string;
    trxId: string;
    senderNumber?: string;
    bankingChannel?: string;
    bankDetails?: {
      bankName?: string;
      accountName?: string;
      accountNumber?: string;
      branchName?: string;
      note?: string;
    };
  }): Promise<{ message: string; purchaseId: string; documentNo?: string; purchase?: any; status?: string }> {
    return await apiRequest('/sms/purchase', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },
};

// ---------------- PUBLIC AD API ----------------
export const publicAdApi = {
  async getSettings(): Promise<any> {
    try {
      const res = await apiRequest<{ settings: any }>('/subscription/ad-settings');
      return res.settings;
    } catch {
      return {
        isAdsEnabled: true,
        adProvider: 'hybrid',
        adsensePublisherId: 'ca-pub-1307182840858217',
        bannerAdSlotId: '',
        cardAdSlotId: '4378626379',
        footerAdSlotId: '6701537382',
        adFormat: 'horizontal',
        enableAutoAds: true,
        adTestMode: false,
        admobEnabled: true,
        admobAppId: '',
        admobBannerUnitId: '',
        admobFooterBannerUnitId: '',
        admobInterstitialUnitId: '',
        admobTestMode: false,
        bannerAdEnabled: false,
        dashboardCardAdEnabled: true,
        footerBannerAdEnabled: true,
      };
    }
  },
};

