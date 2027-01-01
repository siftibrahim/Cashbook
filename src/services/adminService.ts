import {
  AppUser,
  PaymentRecord,
  SystemPaymentSettings,
  PaymentStatus,
  RefundStatus,
  AdminNotification,
  Announcement,
  AppUpdateConfig,
  AdminActivityLog,
  SubscriptionPlan,
  UserStatus,
  SubStatus,
  SupportMessage,
  SupportThread,
  SUPPORT_CONTACT,
  StaffMember,
  StaffPermission,
  StaffPermissionCategory,
  ALL_STAFF_PERMISSION_CATEGORIES as DEFINED_PERMISSION_CATEGORIES,
  AdminSession,
  DashboardBannerItem,
  DashboardBannerSettings,
} from '../types/adminTypes';
import {
  hashPassword,
  verifyPassword,
  checkLoginRateLimit,
  recordFailedLoginAttempt,
  clearLoginAttempts,
  generateSecureOtp,
  verifySubmittedOtp,
} from './securityService';
import {
  adminApi,
  subscriptionApi,
  supportApi,
  notificationApi,
  authApi,
  getStoredUser,
  getAuthToken,
} from './apiService';

export { SUPPORT_CONTACT };

export const ADMIN_EMAIL = 'admin@twing.com';

export const SUPER_ADMIN_EMAILS = [
  'admin@twing.com',
  'siftibrahim@gmail.com',
  'siftraihan@gmail.com',
  'siftibrahim75@gmail.com',
  'twinginfobd@gmail.com',
  'twinginfobd@mail.com',
];

export function isSuperAdminUser(
  user?: { role?: string; email?: string; phone?: string; id?: string; userId?: string; isImpersonated?: boolean } | null
): boolean {
  if (!user || user.isImpersonated) return false;
  if (user.role === 'super_admin' || user.id === 'usr_super_admin' || user.userId === 'usr_super_admin') return true;
  const email = (user.email || '').toLowerCase().trim();
  if (email && SUPER_ADMIN_EMAILS.includes(email)) return true;
  const phone = (user.phone || '').replace(/\D/g, '');
  if (phone === '01306908115' || phone === '01619665875') return true;
  return false;
}

export const DEFAULT_PLANS: SubscriptionPlan[] = [];

const STORAGE_KEYS = {
  USERS: 'admin_users_cache_v2',
  PAYMENTS: 'admin_payments_cache_v2',
  PAYMENT_SETTINGS: 'admin_payment_settings_cache_v2',
  NOTIFICATIONS: 'admin_notifications_cache_v2',
  ANNOUNCEMENTS: 'admin_announcements_cache_v2',
  APP_UPDATE: 'admin_app_update_cache_v2',
  LOGS: 'admin_activity_logs_cache_v2',
  SUPPORT_THREADS: 'admin_support_threads_cache_v2',
  SUPPORT_MESSAGES: 'admin_support_messages_cache_v2',
  STAFF: 'admin_staff_members_cache_v2',
  DASHBOARD_BANNERS: 'admin_dashboard_banners_cache_v2',
};

export const INITIAL_DASHBOARD_BANNER_SETTINGS: DashboardBannerSettings = {
  isEnabled: true,
  autoPlay: true,
  intervalSeconds: 6,
  banners: [
    {
      id: 'banner_store_companion',
      title: 'আপনার ব্যবসার বিশ্বস্ত ডিজিটাল সঙ্গী',
      subtitle: 'সহজে হিসাব রাখুন, এগিয়ে যান নির্ভুল খাতা নিয়ে',
      badgeText: 'আপনার ব্যবসার সঙ্গী',
      imageUrl: '',
      bgGradient: 'teal',
      textColor: 'dark',
      actionType: 'none',
      actionText: 'অফারটি দেখুন',
      actionUrl: '',
      isActive: true,
      order: 1,
    },
  ],
  updatedAt: Date.now(),
};

export const INITIAL_PAYMENT_SETTINGS: SystemPaymentSettings = {
  id: 'system_payment_settings',
  isSubscriptionSystemEnabled: false,
  bkash: {
    isEnabled: true,
    personal: {
      number: '01306908115',
      accountType: 'personal',
      instructions: 'বিকাশ অ্যাপ বা *247# থেকে "Send Money" (সেন্ড মানি) করুন।',
    },
    merchant: {
      number: '01306908115',
      accountType: 'merchant',
      instructions: 'বিকাশ অ্যাপ থেকে "Make Payment" (পেমেন্ট) করুন। কাউন্টার নম্বর: 1',
    },
  },
  nagad: {
    isEnabled: true,
    personal: {
      number: '01306908115',
      accountType: 'personal',
      instructions: 'নগদ অ্যাপ বা *167# থেকে "Send Money" করুন।',
    },
  },
  rocket: {
    isEnabled: true,
    personal: {
      number: '01306908115-8',
      accountType: 'personal',
      instructions: 'রকেট অ্যাপ বা *322# থেকে সেন্ড মানি করুন।',
    },
  },
  upay: {
    isEnabled: true,
    personal: {
      number: '01306908115',
      accountType: 'personal',
      instructions: 'উপায় (Upay) অ্যাপ থেকে সেন্ড মানি করুন।',
    },
  },
  banglaQr: {
    isEnabled: true,
    accountTitle: 'TWING হিসাবি / সুপার এডমিন',
    merchantId: '01306908115',
    bankOrMfsName: 'মিউচুয়াল ট্রাস্ট ব্যাংক / বিকাশ বাংলা কিউআর',
    terminalId: 'TWING-BQR-01',
    routingNumber: '',
    qrCodeUrl: '',
    qrPayload: '',
    instructions: 'যেকোনো ব্যাংক বা এমএফএস (বিকাশ, নগদ, সেলফিন, সিটিটাচ, উপায় ইত্যাদি) অ্যাপ দিয়ে বাংলা কিউআর স্ক্যান করে পেমেন্ট করুন এবং ট্রানজেকশন আইডি দিন।',
  },
  bankTransfer: {
    isEnabled: true,
    accounts: [
      {
        bankName: 'Islami Bank Bangladesh Ltd (IBBL)',
        accountName: 'Ibrahim Khalil / Twing Soft',
        accountNumber: '2050213020198765',
        branchName: 'Mirpur-10 Branch, Dhaka',
        routingNumber: '125262789',
        instructions: 'অনলাইন ব্যাংক ট্রান্সফার (NPSB/BEFTN/RTGS) অথবা ব্যাংক ডিপোজিট করে ডিপোজিট স্লিপ/স্ক্রিনশটের তথ্য দিন।',
      },
      {
        bankName: 'Dutch-Bangla Bank Ltd (DBBL)',
        accountName: 'Ibrahim Khalil',
        accountNumber: '115.110.456789',
        branchName: 'Dhanmondi Branch, Dhaka',
        routingNumber: '090261234',
        instructions: 'DBBL NexusPay বা ডাচ-বাংলা অ্যাকাউন্টে সরাসরি ট্রান্সফার করুন।',
      },
    ],
  },
  gateways: [],
  updatedAt: Date.now(),
  updatedBy: 'super_admin',
};

const NOW = Date.now();
const ONE_DAY_MS = 86400000;

export const INITIAL_STAFF: StaffMember[] = [];

export const ALL_STAFF_PERMISSION_CATEGORIES: StaffPermissionCategory[] = DEFINED_PERMISSION_CATEGORIES;

export const INITIAL_USERS: AppUser[] = [];

export const INITIAL_PAYMENTS: PaymentRecord[] = [];

// Automatic purge of mock/demo payments from localStorage if any exist
try {
  const pKey = 'twing_admin_payments';
  const rawP = localStorage.getItem(pKey);
  if (rawP) {
    const list = JSON.parse(rawP);
    if (Array.isArray(list)) {
      const filtered = list.filter(
        (p: any) =>
          p &&
          p.id !== 'pay_101' &&
          p.id !== 'pay_102' &&
          p.trxId !== 'BK89X77Q12' &&
          p.trxId !== 'NG44P90L66'
      );
      if (filtered.length !== list.length) {
        localStorage.setItem(pKey, JSON.stringify(filtered));
      }
    }
  }
} catch {}

export const INITIAL_NOTIFICATIONS: AdminNotification[] = [
  {
    id: 'notif_1',
    title: 'স্বাগত বার্তা ও সিস্টেম আপডেট',
    message: 'TWING হিসাবি অ্যাপ্লিকেশনে আপনাকে স্বাগতম। আপনার সকল হিসাব এখন সুরক্ষিত Firebase Firestore ক্লাউডে সিঙ্ক হচ্ছে।',
    type: 'general',
    target: 'all',
    priority: 'normal',
    createdAt: NOW - ONE_DAY_MS * 5,
    isRead: false,
  },
];

export const INITIAL_ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'ann_1',
    title: '📢 নতুন আপডেট v2.5.0 প্রকাশিত হয়েছে!',
    message: 'এখন থেকে থার্মাল প্রিন্টার (80mm & 58mm) দিয়ে সরাসরি ক্যাশমেমো প্রিন্ট ও ডাউনলোড করতে পারবেন। সাথে থাকছে দ্রুত বাকি কালেকশন তাগাদা সিস্টেম।',
    priority: 'info',
    isActive: true,
    showAsPopup: false,
    createdAt: NOW - ONE_DAY_MS * 2,
    actionButtonText: 'বিস্তারিত দেখুন',
  },
];

export const INITIAL_APP_UPDATE: AppUpdateConfig = {
  id: 'app_update',
  versionName: '2.5.0',
  versionCode: 25,
  minRequiredVersion: '2.0.0',
  isForceUpdate: false,
  updateTitle: 'খাতা অ্যাপের নতুন সংস্করণ উপলব্ধ!',
  releaseNotes: '• নতুন Firebase Firestore ক্লাউড ডাটাবেজ ব্যাকএন্ড\n• অফলাইন ও অনলাইন অটোমেটিক ডাটা সিঙ্ক\n• দ্রুত ইনভয়েস প্রিন্টিং ও পিওএস সেলস',
  downloadUrl: 'https://ibrahim-general-store.web.app',
  updatedAt: NOW,
};

export const INITIAL_LOGS: AdminActivityLog[] = [
  {
    id: 'log_1',
    adminEmail: ADMIN_EMAIL,
    action: 'SYSTEM_BOOT',
    targetEntity: 'System',
    details: 'Firebase Firestore ব্যাকএন্ড ও এপিআই সার্ভিস সক্রিয় করা হয়েছে।',
    timestamp: NOW - ONE_DAY_MS * 3,
  },
];

// Helper to load from cache
function getCached<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

// Helper to save to cache
function setCached<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.error('Failed to cache data for', key, e);
  }
}

const logListeners = new Set<(logs: AdminActivityLog[]) => void>();

function notifyLogListeners(logs: AdminActivityLog[]) {
  logListeners.forEach((cb) => {
    try {
      cb(logs);
    } catch (err) {
      console.error('Error in log listener:', err);
    }
  });
}

// Log admin action
export async function logAdminActivity(
  action: string,
  targetEntity: string,
  details: string,
  targetId?: string,
  targetName?: string
): Promise<void> {
  const adminEmail = getStoredUser()?.email || ADMIN_EMAIL;
  const newLog: AdminActivityLog = {
    id: 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
    adminEmail,
    action,
    targetEntity,
    targetId,
    targetName,
    details,
    timestamp: Date.now(),
  };

  const logs = getCached<AdminActivityLog[]>(STORAGE_KEYS.LOGS, INITIAL_LOGS);
  const updatedLogs = [newLog, ...logs.filter((l) => l && l.id !== newLog.id)].slice(0, 300);
  setCached(STORAGE_KEYS.LOGS, updatedLogs);
  notifyLogListeners(updatedLogs);

  try {
    await adminApi.createActivityLog(newLog);
  } catch (err) {
    console.warn('Could not persist activity log to backend:', err);
  }
}

// ----------------------------------------------------
// 1. USERS MANAGEMENT
// ----------------------------------------------------
export function subscribeToAdminUsers(
  onUpdate: (users: AppUser[]) => void,
  onError?: (err: Error) => void
) {
  const cached = getCached<AppUser[]>(STORAGE_KEYS.USERS, INITIAL_USERS);
  const filterSuperAdmin = (list: AppUser[]) =>
    list.filter(
      (u) =>
        u.role !== 'super_admin' &&
        u.id !== 'usr_super_admin' &&
        u.email !== 'siftibrahim@gmail.com' &&
        u.email !== 'admin@twing.com' &&
        u.shopName !== 'সুপার অ্যাডমিন ড্যাশবোর্ড'
    );

  onUpdate(filterSuperAdmin(cached));

  let isSubscribed = true;
  const fetchUsers = async () => {
    try {
      const users = await adminApi.getUsers();
      if (isSubscribed) {
        const cleanUsers = filterSuperAdmin(users);
        setCached(STORAGE_KEYS.USERS, cleanUsers);
        onUpdate(cleanUsers);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchUsers();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchUsers();
  }, 60000);
  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

export async function saveAppUser(user: AppUser): Promise<void> {
  const users = getCached<AppUser[]>(STORAGE_KEYS.USERS, INITIAL_USERS);
  const idx = users.findIndex((u) => u.id === user.id);
  let updatedUsers: AppUser[];
  if (idx >= 0) {
    updatedUsers = [...users];
    updatedUsers[idx] = user;
  } else {
    updatedUsers = [user, ...users];
  }
  setCached(STORAGE_KEYS.USERS, updatedUsers);

  try {
    await adminApi.updateUser(user.id, user);
  } catch (err) {
    console.error('Failed to save user to backend:', err);
  }
}

export async function updateUserStatus(userId: string, newStatus: UserStatus, note?: string): Promise<void> {
  const users = getCached<AppUser[]>(STORAGE_KEYS.USERS, INITIAL_USERS);
  const target = users.find((u) => u.id === userId);
  if (!target) return;

  const updated: AppUser = {
    ...target,
    status: newStatus,
    subscriptionStatus: newStatus === 'suspended' ? 'suspended' : target.subscriptionStatus,
    notes: note !== undefined ? note : target.notes,
  };

  await saveAppUser(updated);
  await logAdminActivity(
    'USER_STATUS_CHANGE',
    'User',
    `ইউজার "${target.name}" (${target.shopName})-এর স্ট্যাটাস পরিবর্তন করে "${newStatus}" করা হয়েছে।`,
    userId,
    target.shopName
  );
}

export async function extendUserSubscription(
  userId: string,
  daysToAdd: number,
  planName?: string
): Promise<void> {
  const users = getCached<AppUser[]>(STORAGE_KEYS.USERS, INITIAL_USERS);
  const target = users.find((u) => u.id === userId);
  if (target) {
    const curExp = Number(target.subscriptionExpiresAt) || Date.now();
    const newExp = Math.max(Date.now(), curExp) + (daysToAdd * 86400000);
    const updatedUsers = users.map((u) => {
      if (u.id === userId) {
        return {
          ...u,
          subscriptionExpiresAt: newExp,
          subscriptionPlan: planName || u.subscriptionPlan || 'স্পেশাল প্রিমিয়াম প্যাক',
          subscriptionStatus: 'active' as const,
          status: 'active' as const,
        };
      }
      return u;
    });
    setCached(STORAGE_KEYS.USERS, updatedUsers);
  }

  try {
    await adminApi.extendSubscription(userId, daysToAdd, planName);
  } catch (err) {
    console.error('Failed to extend subscription on backend:', err);
  }
}

export async function deleteAppUser(userId: string): Promise<void> {
  const users = getCached<AppUser[]>(STORAGE_KEYS.USERS, INITIAL_USERS);
  const target = users.find((u) => u.id === userId);
  const updatedUsers = users.filter((u) => u.id !== userId);
  setCached(STORAGE_KEYS.USERS, updatedUsers);

  try {
    await adminApi.deleteUser(userId);
  } catch (err) {
    console.error('Failed to delete user:', err);
  }
}

export async function resetUserPasswordWithSms(
  userId: string,
  newPassword?: string
): Promise<{
  success: boolean;
  smsSent: boolean;
  maskedPhone: string;
  tempPin?: string;
  message: string;
}> {
  try {
    const res = await adminApi.resetUserPassword(userId, newPassword);
    return res;
  } catch (err: any) {
    return {
      success: false,
      smsSent: false,
      maskedPhone: '',
      message: `❌ পাসওয়ার্ড রিসেট ও SMS পাঠানো ব্যর্থ হয়েছে: ${err?.message || 'অজানা ত্রুটি'}`,
    };
  }
}

export async function triggerUserPasswordReset(
  email: string,
  userName?: string
): Promise<{ success: boolean; message: string }> {
  try {
    const res = await authApi.forgotPassword(email);
    return {
      success: true,
      message: res.message || `✅ ${email} ঠিকানায় পাসওয়ার্ড রিসেট তথ্য পাঠানো হয়েছে!`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: `❌ রিসেট পাঠানো ব্যর্থ হয়েছে: ${err.message}`,
    };
  }
}

// ----------------------------------------------------
// 2. PAYMENTS MANAGEMENT
// ----------------------------------------------------

const paymentSubscribers = new Set<(payments: PaymentRecord[]) => void>();

function sanitizePaymentList(list: PaymentRecord[]): PaymentRecord[] {
  if (!Array.isArray(list)) return [];
  return list.filter(
    (p) =>
      p &&
      p.id !== 'pay_101' &&
      p.id !== 'pay_102' &&
      p.trxId !== 'BK89X77Q12' &&
      p.trxId !== 'NG44P90L66'
  );
}

function notifyPaymentSubscribers(payments: PaymentRecord[]) {
  const clean = sanitizePaymentList(payments);
  paymentSubscribers.forEach((cb) => {
    try {
      cb(clean);
    } catch (e) {
      console.error('Error in payment subscriber:', e);
    }
  });
}

export function subscribeToPayments(
  onUpdate: (payments: PaymentRecord[]) => void,
  onError?: (err: Error) => void
) {
  paymentSubscribers.add(onUpdate);
  const rawCached = getCached<PaymentRecord[]>(STORAGE_KEYS.PAYMENTS, INITIAL_PAYMENTS);
  const cached = sanitizePaymentList(rawCached);
  onUpdate(cached);

  let isSubscribed = true;
  const fetchPayments = async () => {
    try {
      const payments = await adminApi.getPayments();
      if (isSubscribed) {
        const clean = sanitizePaymentList(payments || []);
        setCached(STORAGE_KEYS.PAYMENTS, clean);
        notifyPaymentSubscribers(clean);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchPayments();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchPayments();
  }, 60000);
  return () => {
    isSubscribed = false;
    paymentSubscribers.delete(onUpdate);
    clearInterval(interval);
  };
}

export const subscribeToAdminPayments = subscribeToPayments;

export async function savePaymentRecord(record: PaymentRecord): Promise<void> {
  const list = sanitizePaymentList(getCached<PaymentRecord[]>(STORAGE_KEYS.PAYMENTS, INITIAL_PAYMENTS));
  const updated = [record, ...list.filter((p) => p.id !== record.id)];
  setCached(STORAGE_KEYS.PAYMENTS, updated);
  notifyPaymentSubscribers(updated);

  try {
    await subscriptionApi.submitPayment(record);
  } catch (err) {
    console.error('Failed to save payment record:', err);
  }
}

export async function deletePaymentRecord(paymentId: string): Promise<void> {
  const list = sanitizePaymentList(getCached<PaymentRecord[]>(STORAGE_KEYS.PAYMENTS, INITIAL_PAYMENTS));
  const updated = list.filter((p) => p.id !== paymentId);
  setCached(STORAGE_KEYS.PAYMENTS, updated);
  notifyPaymentSubscribers(updated);

  try {
    await adminApi.deletePayment(paymentId);
  } catch (err) {
    console.error('Failed to delete payment on backend:', err);
  }
}

export async function approvePayment(paymentId: string, adminNotes?: string, activateOnlineStore?: boolean): Promise<void> {
  const list = sanitizePaymentList(getCached<PaymentRecord[]>(STORAGE_KEYS.PAYMENTS, INITIAL_PAYMENTS));
  const updated = list.map((p) => {
    if (p.id === paymentId) {
      return {
        ...p,
        status: 'approved' as const,
        approvedAt: Date.now(),
        adminNotes: adminNotes || p.adminNotes || 'অনুমোদিত করা হয়েছে',
      };
    }
    return p;
  });
  setCached(STORAGE_KEYS.PAYMENTS, updated);
  notifyPaymentSubscribers(updated);

  try {
    await adminApi.approvePayment(paymentId, adminNotes);
  } catch (err) {
    console.error('Failed to approve payment on backend:', err);
  }
}

export async function rejectPayment(paymentId: string, rejectedReason: string): Promise<void> {
  const list = sanitizePaymentList(getCached<PaymentRecord[]>(STORAGE_KEYS.PAYMENTS, INITIAL_PAYMENTS));
  const updated = list.map((p) => {
    if (p.id === paymentId) {
      return {
        ...p,
        status: 'rejected' as const,
        rejectedReason: rejectedReason || 'বাতিল করা হয়েছে',
      };
    }
    return p;
  });
  setCached(STORAGE_KEYS.PAYMENTS, updated);
  notifyPaymentSubscribers(updated);

  try {
    await adminApi.rejectPayment(paymentId, rejectedReason);
  } catch (err) {
    console.error('Failed to reject payment on backend:', err);
  }
}

export async function processPaymentRefund(
  paymentId: string,
  refundStatus: RefundStatus | string,
  refundReason?: string,
  refundAmount?: number
): Promise<void> {
  const list = sanitizePaymentList(getCached<PaymentRecord[]>(STORAGE_KEYS.PAYMENTS, INITIAL_PAYMENTS));
  const updated = list.map((p) => {
    if (p.id === paymentId) {
      return {
        ...p,
        refundStatus: refundStatus as any,
        refundReason,
        refundAmount: refundAmount || p.amount,
      };
    }
    return p;
  });
  setCached(STORAGE_KEYS.PAYMENTS, updated);
  notifyPaymentSubscribers(updated);

  try {
    await adminApi.refundPayment(paymentId, refundStatus, refundReason, refundAmount);
  } catch (err) {
    console.error('Failed to refund payment on backend:', err);
  }

  await logAdminActivity('PAYMENT_REFUND', 'Payment', `পেমেন্ট রিফান্ড: ${refundReason || refundStatus}`, paymentId);
}

// ----------------------------------------------------
// 3. PAYMENT SETTINGS
// ----------------------------------------------------
const paymentSettingsSubscribers = new Set<(settings: SystemPaymentSettings) => void>();

export function subscribeToPaymentSettings(
  onUpdate: (settings: SystemPaymentSettings) => void,
  onError?: (err: Error) => void
) {
  paymentSettingsSubscribers.add(onUpdate);

  const cached = getCached<SystemPaymentSettings>(STORAGE_KEYS.PAYMENT_SETTINGS, INITIAL_PAYMENT_SETTINGS);
  onUpdate(cached);

  let isSubscribed = true;
  const fetchSettings = async () => {
    try {
      const settings = await subscriptionApi.getPaymentSettings();
      if (isSubscribed && settings) {
        setCached(STORAGE_KEYS.PAYMENT_SETTINGS, settings);
        onUpdate(settings);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  const handleCustomEvent = (e: any) => {
    if (isSubscribed && e.detail) {
      onUpdate(e.detail);
    }
  };

  const handleStorageEvent = (e: StorageEvent) => {
    if (isSubscribed && e.key === STORAGE_KEYS.PAYMENT_SETTINGS && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue);
        onUpdate(parsed);
      } catch {}
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('twing_payment_settings_updated', handleCustomEvent);
    window.addEventListener('storage', handleStorageEvent);
  }

  fetchSettings();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchSettings();
  }, 60000);
  return () => {
    isSubscribed = false;
    paymentSettingsSubscribers.delete(onUpdate);
    clearInterval(interval);
    if (typeof window !== 'undefined') {
      window.removeEventListener('twing_payment_settings_updated', handleCustomEvent);
      window.removeEventListener('storage', handleStorageEvent);
    }
  };
}

export async function savePaymentSettings(settings: SystemPaymentSettings, updatedBy?: string): Promise<void> {
  setCached(STORAGE_KEYS.PAYMENT_SETTINGS, settings);
  // Notify all in-memory subscribers immediately!
  paymentSettingsSubscribers.forEach((cb) => {
    try {
      cb(settings);
    } catch {}
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('twing_payment_settings_updated', { detail: settings }));
  }

  try {
    await adminApi.updatePaymentSettings(settings);
  } catch (err) {
    console.error('Failed to save payment settings to backend:', err);
  }
}

export const savePaymentSettingsToCloud = savePaymentSettings;

// ----------------------------------------------------
// 4. NOTIFICATIONS
// ----------------------------------------------------
export function subscribeToAdminNotifications(
  onUpdate: (notifications: AdminNotification[]) => void,
  onError?: (err: Error) => void
) {
  const cached = getCached<AdminNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []);
  if (cached.length > 0) {
    onUpdate(cached);
  }

  let isSubscribed = true;
  const fetchNotifs = async () => {
    try {
      const notifs = await notificationApi.getAdminNotifications();
      if (isSubscribed) {
        setCached(STORAGE_KEYS.NOTIFICATIONS, notifs);
        onUpdate(notifs);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchNotifs();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchNotifs();
  }, 60000);
  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

export async function createAdminNotification(notif: AdminNotification): Promise<void> {
  const list = getCached<AdminNotification[]>(STORAGE_KEYS.NOTIFICATIONS, INITIAL_NOTIFICATIONS);
  setCached(STORAGE_KEYS.NOTIFICATIONS, [notif, ...list]);
  try {
    await notificationApi.sendNotification(notif);
  } catch (err) {
    console.error('Failed to send notification to backend:', err);
  }
  await logAdminActivity(
    'SEND_NOTIFICATION',
    'Notification',
    `পুশ নোটিফিকেশন প্রেরণ: "${notif.title}" (${notif.target === 'all' ? 'সকল ইউজার' : notif.targetUserName || 'নির্দিষ্ট ইউজার'})`,
    notif.id,
    notif.title
  );
}

export const sendAdminNotification = createAdminNotification;

export async function deleteNotification(notifId: string): Promise<void> {
  const list = getCached<AdminNotification[]>(STORAGE_KEYS.NOTIFICATIONS, INITIAL_NOTIFICATIONS);
  setCached(STORAGE_KEYS.NOTIFICATIONS, list.filter((n) => n.id !== notifId));
  try {
    await notificationApi.deleteNotification(notifId);
  } catch (err) {
    console.error('Failed to delete notification on backend:', err);
  }
}

export const deleteAdminNotification = deleteNotification;

export async function markNotificationAsRead(notifId: string): Promise<void> {
  const list = getCached<AdminNotification[]>(STORAGE_KEYS.NOTIFICATIONS, INITIAL_NOTIFICATIONS);
  const updated = list.map((n) => (n.id === notifId ? { ...n, isRead: true } : n));
  setCached(STORAGE_KEYS.NOTIFICATIONS, updated);
  try {
    await notificationApi.markAsRead(notifId);
  } catch (err) {
    console.error('Failed to mark read on backend:', err);
  }
}

export async function markAllNotificationsAsRead(): Promise<void> {
  const list = getCached<AdminNotification[]>(STORAGE_KEYS.NOTIFICATIONS, INITIAL_NOTIFICATIONS);
  const updated = list.map((n) => ({ ...n, isRead: true }));
  setCached(STORAGE_KEYS.NOTIFICATIONS, updated);
  try {
    await notificationApi.markAllAsRead();
  } catch (err) {
    console.error('Failed to mark all read on backend:', err);
  }
}

// ----------------------------------------------------
// 5. ANNOUNCEMENTS
// ----------------------------------------------------
export function subscribeToAnnouncements(
  onUpdate: (announcements: Announcement[]) => void,
  onError?: (err: Error) => void
) {
  const cached = getCached<Announcement[]>(STORAGE_KEYS.ANNOUNCEMENTS, INITIAL_ANNOUNCEMENTS);
  onUpdate(cached);

  let isSubscribed = true;
  const fetchAnn = async () => {
    try {
      const anns = await notificationApi.getAnnouncements();
      if (isSubscribed && anns.length > 0) {
        setCached(STORAGE_KEYS.ANNOUNCEMENTS, anns);
        onUpdate(anns);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchAnn();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchAnn();
  }, 60000);
  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

export async function saveAnnouncement(ann: Announcement): Promise<void> {
  const list = getCached<Announcement[]>(STORAGE_KEYS.ANNOUNCEMENTS, INITIAL_ANNOUNCEMENTS);
  const idx = list.findIndex((a) => a.id === ann.id);
  let updated: Announcement[];
  if (idx >= 0) {
    updated = [...list];
    updated[idx] = ann;
  } else {
    updated = [ann, ...list];
  }
  setCached(STORAGE_KEYS.ANNOUNCEMENTS, updated);
  try {
    await notificationApi.saveAnnouncement(ann);
  } catch (err) {
    console.error('Failed to save announcement on backend:', err);
  }
  await logAdminActivity(
    'SAVE_ANNOUNCEMENT',
    'Announcement',
    `অ্যাপ নোটিশ ও ব্যানার সংরক্ষণ: "${ann.title}" (${ann.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'})`,
    ann.id,
    ann.title
  );
}

export async function deleteAnnouncement(annId: string): Promise<void> {
  const list = getCached<Announcement[]>(STORAGE_KEYS.ANNOUNCEMENTS, INITIAL_ANNOUNCEMENTS);
  setCached(STORAGE_KEYS.ANNOUNCEMENTS, list.filter((a) => a.id !== annId));
  try {
    await notificationApi.deleteAnnouncement(annId);
  } catch (err) {
    console.error('Failed to delete announcement on backend:', err);
  }
}

// ----------------------------------------------------
// 6. APP UPDATE CONFIG
// ----------------------------------------------------
export function subscribeToAppUpdateConfig(
  onUpdate: (config: AppUpdateConfig) => void,
  onError?: (err: Error) => void
) {
  const cached = getCached<AppUpdateConfig>(STORAGE_KEYS.APP_UPDATE, INITIAL_APP_UPDATE);
  onUpdate(cached);

  let isSubscribed = true;
  const fetchCfg = async () => {
    try {
      const cfg = await notificationApi.getAppUpdate();
      if (isSubscribed && cfg) {
        setCached(STORAGE_KEYS.APP_UPDATE, cfg);
        onUpdate(cfg);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchCfg();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchCfg();
  }, 120000);
  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

export async function saveAppUpdateConfig(config: AppUpdateConfig): Promise<void> {
  setCached(STORAGE_KEYS.APP_UPDATE, config);
  try {
    await notificationApi.saveAppUpdate(config);
  } catch (err) {
    console.error('Failed to save app update on backend:', err);
  }
  await logAdminActivity(
    'UPDATE_APP_VERSION',
    'AppUpdate',
    `অ্যাপ ভার্সন ও আপডেট কনফিগারেশন আপডেট করা হয়েছে: v${config.versionName} (Force Update: ${config.isForceUpdate ? 'হ্যাঁ' : 'না'})`,
    config.id,
    `v${config.versionName}`
  );
}

export const saveAppUpdateConfigToCloud = saveAppUpdateConfig;

// ----------------------------------------------------
// 6.1 DASHBOARD HERO BANNER (SUPER ADMIN CONTROLLED)
// ----------------------------------------------------
export function subscribeToDashboardBanners(
  onUpdate: (settings: DashboardBannerSettings) => void,
  onError?: (err: Error) => void
) {
  const cached = getCached<DashboardBannerSettings>(
    STORAGE_KEYS.DASHBOARD_BANNERS,
    INITIAL_DASHBOARD_BANNER_SETTINGS
  );
  onUpdate(cached);

  const handleCustomEvent = (e: Event) => {
    try {
      const customEvent = e as CustomEvent<DashboardBannerSettings>;
      if (customEvent.detail) {
        onUpdate(customEvent.detail);
      } else {
        const latest = getCached<DashboardBannerSettings>(
          STORAGE_KEYS.DASHBOARD_BANNERS,
          INITIAL_DASHBOARD_BANNER_SETTINGS
        );
        onUpdate(latest);
      }
    } catch {}
  };

  window.addEventListener('dashboard_banners_updated', handleCustomEvent);

  let isSubscribed = true;
  const fetchBanners = async () => {
    try {
      const remote = await subscriptionApi.getDashboardBanners();
      if (isSubscribed && remote && Array.isArray(remote.banners)) {
        setCached(STORAGE_KEYS.DASHBOARD_BANNERS, remote);
        onUpdate(remote);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchBanners();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchBanners();
  }, 60000);

  return () => {
    isSubscribed = false;
    clearInterval(interval);
    window.removeEventListener('dashboard_banners_updated', handleCustomEvent);
  };
}

export async function saveDashboardBanners(
  settings: DashboardBannerSettings,
  updatedBy?: string
): Promise<void> {
  const finalSettings: DashboardBannerSettings = {
    ...settings,
    updatedAt: Date.now(),
  };
  setCached(STORAGE_KEYS.DASHBOARD_BANNERS, finalSettings);

  try {
    window.dispatchEvent(
      new CustomEvent('dashboard_banners_updated', { detail: finalSettings })
    );
  } catch {}

  try {
    await adminApi.saveDashboardBanners(finalSettings);
  } catch (err) {
    console.warn('Failed to save dashboard banners to cloud:', err);
  }

  try {
    await logAdminActivity(
      'DASHBOARD_BANNERS_UPDATE',
      'DashboardBanner',
      `ড্যাশবোর্ড প্রোমো ব্যানার আপডেট করা হয়েছে (${finalSettings.banners?.length || 0}টি ব্যানার)`,
      'dashboard_banner_settings',
      'ড্যাশবোর্ড ব্যানার'
    );
  } catch {}
}

export const saveDashboardBannersToCloud = saveDashboardBanners;


// ----------------------------------------------------
// 7. AUDIT & ACTIVITY LOGS
// ----------------------------------------------------
export function subscribeToAdminLogs(
  onUpdate: (logs: AdminActivityLog[]) => void,
  onError?: (err: Error) => void
) {
  logListeners.add(onUpdate);
  const cached = getCached<AdminActivityLog[]>(STORAGE_KEYS.LOGS, INITIAL_LOGS);
  onUpdate(cached);

  let isSubscribed = true;
  const fetchLogs = async () => {
    try {
      const logs = await adminApi.getActivityLogs();
      if (isSubscribed && Array.isArray(logs)) {
        setCached(STORAGE_KEYS.LOGS, logs);
        notifyLogListeners(logs);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchLogs();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchLogs();
  }, 60000);
  return () => {
    isSubscribed = false;
    logListeners.delete(onUpdate);
    clearInterval(interval);
  };
}

export const subscribeToActivityLogs = subscribeToAdminLogs;

export async function refreshActivityLogs(): Promise<AdminActivityLog[]> {
  try {
    const logs = await adminApi.getActivityLogs();
    if (Array.isArray(logs)) {
      setCached(STORAGE_KEYS.LOGS, logs);
      notifyLogListeners(logs);
      return logs;
    }
  } catch {}
  return getCached<AdminActivityLog[]>(STORAGE_KEYS.LOGS, []);
}

export async function clearAllActivityLogs(): Promise<void> {
  setCached(STORAGE_KEYS.LOGS, []);
  notifyLogListeners([]);
  try {
    await adminApi.clearActivityLogs();
  } catch (err) {
    console.error('Failed to clear activity logs on backend:', err);
  }
}

export async function deleteSingleActivityLog(logId: string): Promise<void> {
  const current = getCached<AdminActivityLog[]>(STORAGE_KEYS.LOGS, []);
  const updated = current.filter((l) => l && l.id !== logId);
  setCached(STORAGE_KEYS.LOGS, updated);
  notifyLogListeners(updated);
  try {
    await adminApi.deleteActivityLog(logId);
  } catch (err) {
    console.error('Failed to delete activity log on backend:', err);
  }
}

// ----------------------------------------------------
// 8. LIVE SUPPORT MESSAGING (SSE Real-time + Polling Fallback)
// ----------------------------------------------------
type SupportRealtimeEvent =
  | { type: 'support:message'; payload: SupportMessage }
  | { type: 'support:read'; payload: { userId: string; by: 'admin' | 'user'; readAt: number } }
  | { type: 'support:status'; payload: { userId: string; status: 'open' | 'closed'; updatedAt: number } }
  | { type: 'support:deleted'; payload: { userId: string; deletedAt: number } };

const supportEventListeners = new Set<(evt: SupportRealtimeEvent) => void>();
let sharedEventSource: EventSource | null = null;
let sseTokenInUse: string | null = null;
let sseReconnectTimer: ReturnType<typeof setTimeout> | null = null;

function notifySupportListeners(evt: SupportRealtimeEvent) {
  supportEventListeners.forEach((cb) => {
    try {
      cb(evt);
    } catch {}
  });
}

function teardownSharedEventSource() {
  if (sseReconnectTimer) {
    clearTimeout(sseReconnectTimer);
    sseReconnectTimer = null;
  }
  if (sharedEventSource) {
    try {
      sharedEventSource.close();
    } catch {}
    sharedEventSource = null;
  }
  sseTokenInUse = null;
}

function ensureSharedEventSource() {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  if (supportEventListeners.size === 0) return;

  const token = getAuthToken();
  if (!token) return;

  if (sharedEventSource && sseTokenInUse === token && sharedEventSource.readyState !== EventSource.CLOSED) {
    return;
  }

  teardownSharedEventSource();
  sseTokenInUse = token;

  try {
    const rawEnvUrl =
      (typeof import.meta !== 'undefined' && (import.meta as any)?.env?.VITE_API_URL) || '';
    const base = rawEnvUrl ? String(rawEnvUrl).replace(/\/+$/, '') : '';
    const url = `${base}/api/events?token=${encodeURIComponent(token)}`;
    const es = new EventSource(url);
    sharedEventSource = es;

    const bindEvent = (eventName: SupportRealtimeEvent['type']) => {
      es.addEventListener(eventName, (raw: MessageEvent) => {
        try {
          const parsed = JSON.parse(raw.data);
          notifySupportListeners({ type: eventName, payload: parsed } as SupportRealtimeEvent);
        } catch {}
      });
    };

    bindEvent('support:message');
    bindEvent('support:read');
    bindEvent('support:status');
    bindEvent('support:deleted');

    es.onerror = () => {
      if (sharedEventSource === es) {
        try {
          es.close();
        } catch {}
        sharedEventSource = null;
        sseTokenInUse = null;
        if (supportEventListeners.size > 0 && !sseReconnectTimer) {
          sseReconnectTimer = setTimeout(() => {
            sseReconnectTimer = null;
            ensureSharedEventSource();
          }, 3000);
        }
      }
    };
  } catch {
    sharedEventSource = null;
  }
}

export function subscribeToSupportRealtimeEvents(
  listener: (evt: SupportRealtimeEvent) => void
): () => void {
  supportEventListeners.add(listener);
  ensureSharedEventSource();
  return () => {
    supportEventListeners.delete(listener);
    if (supportEventListeners.size === 0) {
      teardownSharedEventSource();
    }
  };
}

export function subscribeToSupportThreads(
  onUpdate: (threads: SupportThread[]) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;
  let refreshPending = false;

  const fetchThreads = async () => {
    if (!isSubscribed) return;
    try {
      const threads = await adminApi.getSupportThreads();
      if (isSubscribed) onUpdate(threads);
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  const scheduleRefresh = () => {
    if (refreshPending || !isSubscribed) return;
    refreshPending = true;
    setTimeout(() => {
      refreshPending = false;
      fetchThreads();
    }, 80);
  };

  fetchThreads();
  const unsubSse = subscribeToSupportRealtimeEvents(() => {
    scheduleRefresh();
  });

  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchThreads();
  }, 25000);

  return () => {
    isSubscribed = false;
    unsubSse();
    clearInterval(interval);
  };
}

export const subscribeToAllSupportThreads = subscribeToSupportThreads;

function mergeSupportMessages(
  prev: SupportMessage[],
  incoming: SupportMessage
): SupportMessage[] {
  const existingIdx = prev.findIndex((m) => m.id === incoming.id);
  if (existingIdx >= 0) {
    const next = [...prev];
    next[existingIdx] = { ...next[existingIdx], ...incoming, isOptimistic: false, failed: false };
    return next.sort((a, b) => a.createdAt - b.createdAt);
  }
  return [...prev, incoming].sort((a, b) => a.createdAt - b.createdAt);
}

export function subscribeToSupportMessages(
  userId: string,
  onUpdate: (messages: SupportMessage[]) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;
  let currentMessages: SupportMessage[] = [];

  const fetchMsgs = async () => {
    if (!isSubscribed || !userId) return;
    try {
      const messages = await adminApi.getSupportMessages(userId);
      if (isSubscribed) {
        currentMessages = messages;
        onUpdate(messages);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchMsgs();

  const unsubSse = subscribeToSupportRealtimeEvents((evt) => {
    if (!isSubscribed) return;
    if (evt.type === 'support:message' && evt.payload.userId === userId) {
      currentMessages = mergeSupportMessages(currentMessages, evt.payload);
      onUpdate(currentMessages);
      if (evt.payload.sender === 'user') {
        adminApi.markSupportRead(userId).catch(() => {});
      }
    } else if (evt.type === 'support:read' && evt.payload.userId === userId) {
      if (evt.payload.by === 'user') {
        currentMessages = currentMessages.map((m) =>
          m.sender === 'admin' ? { ...m, isReadByUser: true } : m
        );
        onUpdate(currentMessages);
      } else if (evt.payload.by === 'admin') {
        currentMessages = currentMessages.map((m) =>
          m.sender === 'user' ? { ...m, isReadByAdmin: true } : m
        );
        onUpdate(currentMessages);
      }
    } else if (evt.type === 'support:deleted' && evt.payload.userId === userId) {
      currentMessages = [];
      onUpdate([]);
    }
  });

  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchMsgs();
  }, 20000);

  return () => {
    isSubscribed = false;
    unsubSse();
    clearInterval(interval);
  };
}

export async function sendSupportMessage(
  userId: string,
  _userName: string,
  _userPhone: string,
  _shopName: string,
  sender: 'admin' | 'user',
  text: string,
  _senderName?: string
): Promise<SupportMessage> {
  if (sender === 'admin') {
    return await adminApi.replySupport(userId, text);
  }
  return await supportApi.sendMessage(text);
}

export async function sendAdminSupportReply(
  param1: string | { userId: string; text: string; userName?: string; userPhone?: string; shopName?: string; adminName?: string },
  param2?: string,
  _adminName?: string
): Promise<SupportMessage> {
  if (typeof param1 === 'object') {
    return await adminApi.replySupport(param1.userId, param1.text);
  }
  return await adminApi.replySupport(param1, param2 || '');
}

export async function updateSupportThreadStatus(
  userId: string,
  status: 'open' | 'closed' | 'pending'
): Promise<void> {
  const normalized: 'open' | 'closed' = status === 'closed' ? 'closed' : 'open';
  await adminApi.updateSupportStatus(userId, normalized);
}

export async function deleteSupportThread(userId: string): Promise<void> {
  await adminApi.deleteSupportThread(userId);
}

export async function markMessagesAsReadByAdmin(userId: string): Promise<void> {
  try {
    await adminApi.markSupportRead(userId);
  } catch (err) {
    console.warn('Failed to mark support messages read by admin:', err);
  }
}

export const markSupportMessagesAsReadByAdmin = markMessagesAsReadByAdmin;

export function subscribeToUserSupportMessages(
  userId: string,
  onUpdate: (messages: SupportMessage[]) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;
  let currentMessages: SupportMessage[] = [];

  const fetchMsgs = async () => {
    if (!isSubscribed) return;
    try {
      const messages = await supportApi.getMessages(false);
      if (isSubscribed) {
        currentMessages = messages;
        onUpdate(messages);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchMsgs();

  const unsubSse = subscribeToSupportRealtimeEvents((evt) => {
    if (!isSubscribed) return;
    if (evt.type === 'support:message' && (!userId || evt.payload.userId === userId)) {
      currentMessages = mergeSupportMessages(currentMessages, evt.payload);
      onUpdate(currentMessages);
    } else if (evt.type === 'support:read' && (!userId || evt.payload.userId === userId)) {
      if (evt.payload.by === 'admin') {
        currentMessages = currentMessages.map((m) =>
          m.sender === 'user' ? { ...m, isReadByAdmin: true } : m
        );
        onUpdate(currentMessages);
      } else if (evt.payload.by === 'user') {
        currentMessages = currentMessages.map((m) =>
          m.sender === 'admin' ? { ...m, isReadByUser: true } : m
        );
        onUpdate(currentMessages);
      }
    } else if (evt.type === 'support:deleted' && (!userId || evt.payload.userId === userId)) {
      currentMessages = [];
      onUpdate([]);
    }
  });

  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchMsgs();
  }, 20000);

  return () => {
    isSubscribed = false;
    unsubSse();
    clearInterval(interval);
  };
}

export async function sendUserSupportMessage(
  param1: string | { userId: string; userName: string; userPhone?: string; userEmail?: string; shopName?: string; text: string },
  _userName?: string,
  _userPhone?: string,
  _userEmail?: string,
  _shopName?: string,
  text?: string
): Promise<SupportMessage> {
  if (typeof param1 === 'object') {
    return await supportApi.sendMessage(param1.text);
  }
  return await supportApi.sendMessage(text || param1);
}

export async function markSupportMessagesAsReadByUser(_userId: string): Promise<void> {
  try {
    await supportApi.markAsRead();
  } catch (err) {
    console.warn('Failed to mark support messages read by user:', err);
  }
}

// ----------------------------------------------------
// 9. STAFF MEMBERS MANAGEMENT
// ----------------------------------------------------
const staffListeners = new Set<(staff: StaffMember[]) => void>();

function notifyStaffListeners(list: StaffMember[]) {
  staffListeners.forEach((cb) => {
    try {
      cb(list);
    } catch {}
  });
}

export function subscribeToStaff(
  onUpdate: (staff: StaffMember[]) => void,
  onError?: (err: Error) => void
) {
  staffListeners.add(onUpdate);
  const cached = getCached<StaffMember[]>(STORAGE_KEYS.STAFF, INITIAL_STAFF);
  onUpdate(cached);

  let isSubscribed = true;
  const fetchStaff = async () => {
    try {
      const list = await adminApi.getStaff();
      if (isSubscribed && Array.isArray(list)) {
        if (list.length > 0 || cached.length === 0) {
          setCached(STORAGE_KEYS.STAFF, list);
          notifyStaffListeners(list);
        }
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchStaff();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchStaff();
  }, 60000);
  return () => {
    isSubscribed = false;
    staffListeners.delete(onUpdate);
    clearInterval(interval);
  };
}

export const subscribeToStaffMembers = subscribeToStaff;

export async function saveStaffMember(staff: StaffMember, performedBy?: string): Promise<void> {
  const list = getCached<StaffMember[]>(STORAGE_KEYS.STAFF, INITIAL_STAFF);
  const existingIdx = list.findIndex(
    (s) => (staff.id && s.id === staff.id) || (staff.email && s.email?.toLowerCase() === staff.email.toLowerCase())
  );

  if (existingIdx >= 0 && (staff.id || list[existingIdx].id)) {
    const resolvedId = staff.id || list[existingIdx].id;
    const updatedStaff: StaffMember = {
      ...list[existingIdx],
      ...staff,
      id: resolvedId,
      permissions: Array.isArray(staff.permissions) ? staff.permissions : [],
    };
    await adminApi.updateStaff(resolvedId, updatedStaff);
    const updated = [...list];
    updated[existingIdx] = updatedStaff;
    setCached(STORAGE_KEYS.STAFF, updated);
    notifyStaffListeners(updated);
  } else {
    const res = await adminApi.createStaff(staff);
    const resolvedId = res?.staffId || staff.id || 'stf_' + Date.now().toString(36);
    const newStaff: StaffMember = {
      ...staff,
      id: resolvedId,
      createdAt: staff.createdAt || Date.now(),
      permissions: Array.isArray(staff.permissions) ? staff.permissions : [],
    };
    const updated = [newStaff, ...list.filter((s) => s.email?.toLowerCase() !== newStaff.email?.toLowerCase())];
    setCached(STORAGE_KEYS.STAFF, updated);
    notifyStaffListeners(updated);
  }
}

export async function updateStaffStatus(
  staffId: string,
  status: 'active' | 'disabled' | 'suspended',
  performedBy?: string
): Promise<void> {
  const list = getCached<StaffMember[]>(STORAGE_KEYS.STAFF, INITIAL_STAFF);
  const target = list.find((s) => s.id === staffId);
  if (target) {
    const updated: StaffMember = { ...target, status: status === 'suspended' ? 'disabled' : status };
    await saveStaffMember(updated, performedBy);
  }
}

export async function updateStaffPermissions(
  staffId: string,
  permissions: StaffPermission[],
  performedBy?: string
): Promise<void> {
  const list = getCached<StaffMember[]>(STORAGE_KEYS.STAFF, INITIAL_STAFF);
  const target = list.find((s) => s.id === staffId);
  if (target) {
    const updated = { ...target, permissions };
    await saveStaffMember(updated, performedBy);
  } else {
    await adminApi.updateStaff(staffId, { permissions });
  }
}

export async function deleteStaffMember(staffId: string, performedBy?: string): Promise<void> {
  const list = getCached<StaffMember[]>(STORAGE_KEYS.STAFF, INITIAL_STAFF);
  const filtered = list.filter((s) => s.id !== staffId);
  setCached(STORAGE_KEYS.STAFF, filtered);
  notifyStaffListeners(filtered);
  try {
    await adminApi.deleteStaff(staffId);
  } catch (err) {
    console.error('Failed to delete staff on backend:', err);
  }
}

export function hasStaffPermission(session: AdminSession | undefined, permissionKey: StaffPermission): boolean {
  if (!session) return false;
  if (session.role === 'super_admin') return true;
  if (
    session.email &&
    ['siftraihan@gmail.com', 'siftibrahim@gmail.com', 'admin@twing.com'].includes(session.email.toLowerCase().trim())
  ) {
    return true;
  }
  const perms: StaffPermission[] =
    session.staffData?.permissions || (session as any).permissions || [];
  if (Array.isArray(perms)) {
    if (perms.includes('*' as any) || perms.includes('all' as any)) return true;
    return perms.includes(permissionKey);
  }
  return false;
}

export async function authenticateStaff(
  identifier: string,
  plainPassword: string
): Promise<{ success: boolean; staff?: StaffMember; error?: string }> {
  try {
    const res = await authApi.staffLogin(identifier, plainPassword);
    if (res.staff) {
      return { success: true, staff: res.staff };
    }
    return { success: false, error: 'ভুল লগইন তথ্য' };
  } catch (err: any) {
    return { success: false, error: err.message || 'স্টাফ ভেরিফিকেশন ব্যর্থ হয়েছে' };
  }
}

// ---------------- SMS PURCHASES & BALANCE MANAGEMENT ----------------

export function subscribeToSmsPurchases(
  onUpdate: (purchases: any[]) => void,
  onError?: (err: Error) => void
) {
  let isSubscribed = true;
  const fetchPurchases = async () => {
    try {
      const list = await adminApi.getAdminSmsPurchases();
      if (isSubscribed && Array.isArray(list)) {
        onUpdate(list);
      }
    } catch (err: any) {
      if (onError) onError(err);
    }
  };

  fetchPurchases();
  const interval = setInterval(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fetchPurchases();
  }, 60000);

  return () => {
    isSubscribed = false;
    clearInterval(interval);
  };
}

export async function approveAdminSmsPurchase(purchaseId: string): Promise<{ message: string; newBalance?: number }> {
  return await adminApi.approveSmsPurchase(purchaseId);
}

export async function rejectAdminSmsPurchase(purchaseId: string, reason?: string): Promise<{ message: string }> {
  return await adminApi.rejectSmsPurchase(purchaseId, reason);
}

export async function setUserSmsBalance(userId: string, balance: number, note?: string): Promise<{ message: string; balance: number }> {
  return await adminApi.setSmsBalance(userId, balance, note);
}

export async function addUserSmsBalance(userId: string, amount: number, note?: string): Promise<{ message: string; newBalance: number }> {
  return await adminApi.addSmsBalance(userId, amount, note);
}

export async function getAdminSmsPackages(): Promise<any[]> {
  return await adminApi.getSmsPackages();
}

export async function saveAdminSmsPackages(packages: any[]): Promise<{ success: boolean; message: string; packages: any[] }> {
  return await adminApi.saveSmsPackages(packages);
}

export async function resetUserSmsPackage(userId: string, reason?: string): Promise<{ message: string; balance: number }> {
  return await adminApi.resetUserSms(userId, reason);
}

export async function resetUserSubscriptionPackage(userId: string): Promise<{ message: string }> {
  return await adminApi.resetUserSubscription(userId);
}
