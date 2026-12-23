export type UserRole = 'super_admin' | 'admin' | 'manager' | 'user';
export type UserStatus = 'active' | 'expired' | 'suspended' | 'pending';
export type SubStatus = 'trial' | 'active' | 'expiring_soon' | 'expired' | 'suspended';

export interface AppUser {
  id: string;
  name: string;
  phone: string;
  email: string;
  shopName: string;
  businessType: string;
  address: string;
  role: UserRole;
  status: UserStatus;
  subscriptionPlan: string;
  subscriptionStatus: SubStatus;
  subscriptionExpiresAt: number; // Unix timestamp in ms
  registeredAt: number;
  lastActiveAt: number;
  totalCustomers: number;
  totalTransactions: number;
  smsBalance?: number;
  notes?: string;
  deviceInfo?: string;
  appVersion?: string;
  isSuperAdminSandbox?: boolean;
}

export interface SandboxCategoryAccount {
  id: string;
  categoryId: string;
  labelBn: string;
  subtitleBn: string;
  shopName: string;
  accentColor: string;
  isSuperAdminSandbox: true;
  noCredentials: true;
  totalCustomers: number;
  totalProducts: number;
  totalTransactions: number;
  lastActiveAt: number;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  nameBn: string;
  price: number;
  originalPrice?: number;
  durationDays: number;
  features: string[];
  isPopular?: boolean;
  isEnabled?: boolean;
  badge?: string;
}

export type AdminPaymentMethod = 'bkash' | 'nagad' | 'rocket' | 'upay' | 'bangla_qr' | 'bank' | 'sslcommerz' | 'card' | 'cash' | 'paymently' | 'other';
export type PaymentStatus = 'pending' | 'approved' | 'rejected' | 'failed' | 'refunded';
export type RefundStatus = 'none' | 'refund_pending' | 'refunded' | 'refund_rejected';
export type PaymentMode = 'manual_mfs' | 'bank_transfer' | 'automated_gateway' | 'cash_offline';

export interface BankAccountDetails {
  bankName: string;
  accountName: string;
  accountNumber: string;
  branchName: string;
  routingNumber: string;
  instructions?: string;
}

export interface MfsAccountDetails {
  number: string;
  accountType: 'personal' | 'merchant' | 'agent';
  instructions?: string;
}

export interface BanglaQrConfig {
  isEnabled: boolean;
  accountTitle: string; // যেমন: "TWING হিসাবি / সুপার এডমিন"
  merchantId: string; // যেমন: "01306908115"
  bankOrMfsName: string; // যেমন: "Mutual Trust Bank / বিকাশ বাংলা কিউআর / সেলফিন"
  terminalId?: string; // যেমন: "TWING-BQR-01"
  routingNumber?: string;
  qrCodeUrl?: string; // সরাসরি কিউআর কোডের ইমেজ লিংক বা আপলোড করা ডাটা
  qrPayload?: string; // EMVCo বা বাংলা কিউআর টেক্সট স্পেসিফিকেশন
  instructions?: string; // গ্রাহকদের জন্য পেমেন্ট নির্দেশিকা
}

export interface PaymentGatewayConfig {
  gatewayId: 'bkash_direct' | 'nagad_direct' | 'sslcommerz' | 'amarpay' | 'shurjopay';
  name: string;
  isEnabled: boolean;
  isLive: boolean; // Sandbox vs Live
  appKeyMasked?: string;
  appKey?: string;
  appSecret?: string;
  merchantNumber?: string;
  notes?: string;
}

export interface FreeTrialConfig {
  isTrialEnabled: boolean; // Enable/disable free trial on registration
  trialDays: number; // e.g. 14 days, can be adjusted
  trialPlanName?: string;
}

export interface BonusConfig {
  isBonusEnabled: boolean; // Enable/disable bonus days
  bonusDays: number; // e.g. 7 days, can be adjusted
  bonusTitle?: string;
  bonusDescription?: string;
}

export interface SystemPaymentSettings {
  id: 'system_payment_settings';
  // Master switch to enable/disable subscription system across the entire application
  isSubscriptionSystemEnabled?: boolean;
  // Free Trial Dynamic Settings
  trialConfig?: FreeTrialConfig;
  // Bonus Days Dynamic Settings
  bonusConfig?: BonusConfig;
  // MFS Channels
  bkash: {
    isEnabled: boolean;
    personal: MfsAccountDetails;
    merchant?: MfsAccountDetails;
  };
  nagad: {
    isEnabled: boolean;
    personal: MfsAccountDetails;
    merchant?: MfsAccountDetails;
  };
  rocket: {
    isEnabled: boolean;
    personal: MfsAccountDetails;
  };
  upay: {
    isEnabled: boolean;
    personal: MfsAccountDetails;
  };
  // 🇧🇩 Bangla QR Channel (Bangladesh Bank interoperable standard)
  banglaQr?: BanglaQrConfig;
  // Bank Channel
  bankTransfer: {
    isEnabled: boolean;
    accounts: BankAccountDetails[];
  };
  // Gateways (Future-ready)
  gateways: PaymentGatewayConfig[];
  // Paymently Gateway Integration
  paymently?: {
    isEnabled: boolean;
    baseUrl?: string;
    apiKeyMasked?: string;
    apiKey?: string;
    isConfigured?: boolean;
    isSandbox?: boolean;
  };
  // Dynamic Pricing Packages
  customPlans?: SubscriptionPlan[];
  updatedAt: number;
  updatedBy?: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  senderPhone?: string;
  shopName: string;
  planId: string;
  planName: string;
  durationDays: number;
  bonusDays?: number;
  amount: number;
  paymentMethod: AdminPaymentMethod;
  paymentMode?: PaymentMode;
  trxId: string;
  invoiceId?: string;
  senderNumber: string;
  bankDetails?: {
    bankName?: string;
    accountName?: string;
    branchName?: string;
    depositSlipUrl?: string;
  };
  status: PaymentStatus;
  refundStatus?: RefundStatus;
  refundReason?: string;
  refundAmount?: number;
  refundProcessedAt?: number;
  gatewayMetadata?: {
    gatewayOrderId?: string;
    gatewayPaymentId?: string;
    verificationSource?: 'manual_admin' | 'webhook' | 'server_api';
    verifiedAt?: number;
  };
  createdAt: number;
  approvedAt?: number;
  adminNotes?: string;
  rejectedReason?: string;
}

export type NotificationType =
  | 'general'
  | 'update'
  | 'payment_receipt'
  | 'security';

export type NotificationTarget = 'all' | 'active' | 'specific';
export type PriorityLevel = 'low' | 'normal' | 'high' | 'urgent';

export interface AdminNotification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  target: NotificationTarget;
  targetUserId?: string;
  targetUserName?: string;
  priority: PriorityLevel;
  createdAt: number;
  isRead?: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  priority: 'info' | 'warning' | 'success' | 'alert';
  isActive: boolean;
  showAsPopup: boolean;
  createdAt: number;
  expiresAt?: number;
  actionButtonText?: string;
  actionButtonUrl?: string;
}

export interface AppUpdateConfig {
  id: string;
  versionName: string;
  versionCode: number;
  minRequiredVersion: string;
  isForceUpdate: boolean;
  updateTitle: string;
  releaseNotes: string;
  downloadUrl: string;
  updatedAt: number;
}

export interface AdminActivityLog {
  id: string;
  adminEmail: string;
  action: string;
  targetEntity: string;
  targetId?: string;
  targetName?: string;
  details: string;
  timestamp: number;
}

export interface SupportMessage {
  id: string;
  userId: string;
  userName: string;
  userPhone: string;
  shopName: string;
  sender: 'user' | 'admin';
  senderName: string;
  text: string;
  createdAt: number;
  isReadByAdmin: boolean;
  isReadByUser: boolean;
  isOptimistic?: boolean;
  failed?: boolean;
}

export interface SupportThread {
  id: string; // Same as userId
  userId: string;
  userName: string;
  userPhone: string;
  userEmail?: string;
  shopName: string;
  businessType?: string;
  photoUrl?: string;
  lastMessage: string;
  lastSender: 'user' | 'admin';
  lastSenderName?: string;
  updatedAt: number;
  status: 'open' | 'closed';
  unreadAdminCount: number;
  unreadUserCount: number;
}

export type StaffPermission =
  | '*'
  | 'users_view'
  | 'users_edit'
  | 'users_suspend'
  | 'users_delete'
  | 'shop_manage'
  | 'sms_purchases_manage'
  | 'payment_settings_manage'
  | 'sms_gateway_manage'
  | 'tagada_templates_manage'
  | 'ads_manage'
  | 'dashboard_banners_manage'
  | 'support_view'
  | 'support_reply'
  | 'reports_view'
  | 'notifications_manage'
  | 'announcements_manage'
  | 'app_update_manage'
  | 'settings_manage'
  | 'activity_logs_view'
  | 'database_view'
  | 'staff_manage';

export interface StaffPermissionCategory {
  categoryName: string;
  permissions: {
    key: StaffPermission;
    label: string;
    description: string;
  }[];
}

export const ALL_STAFF_PERMISSION_CATEGORIES: StaffPermissionCategory[] = [
  {
    categoryName: 'ইউজার ম্যানেজমেন্ট ও দোকান নিয়ন্ত্রণ',
    permissions: [
      { key: 'users_view', label: 'ইউজারদের তালিকা ও প্রোফাইল দেখা', description: 'সকল রেজিস্ট্রার্ড ইউজারদের তালিকা ও দোকান প্রোফাইল দেখতে পারবে' },
      { key: 'users_edit', label: 'ইউজার তথ্য এডিট ও সংশোধন', description: 'ইউজারের ফোন, নাম ও দোকানের তথ্য পরিবর্তন করতে পারবে' },
      { key: 'users_suspend', label: 'ইউজার সাসপেন্ড বা ব্যান/আনব্যান', description: 'ইউজার অ্যাকাউন্ট সাময়িক ব্লক বা পুনরায় চালু করতে পারবে' },
      { key: 'users_delete', label: 'ইউজার অ্যাকাউন্ট ডিলিট করা', description: 'ইউজার অ্যাকাউন্ট স্থায়ীভাবে সিস্টেম থেকে মুছে ফেলতে পারবে' },
      { key: 'shop_manage', label: 'দোকান ডাটাবেজ ও খাতা ভিউ', description: 'ইউজারের দোকানের ক্যাশবুক, কাস্টমার হিসাব ও ট্রানজেকশন দেখতে পারবে' },
    ],
  },
  {
    categoryName: 'পেমেন্ট চ্যানেল সেটিংস',
    permissions: [
      { key: 'payment_settings_manage', label: 'পেমেন্ট চ্যানেল সেটিংস', description: 'এসএমএস কেনার জন্য বিকাশ, নগদ, রকেট, উপায়, ব্যাংকিং ও বাংলা কিউআর নম্বর কনফিগার করতে পারবে' },
    ],
  },
  {
    categoryName: 'এসএমএস ও তাগাদা ম্যানেজমেন্ট',
    permissions: [
      { key: 'sms_gateway_manage', label: 'এসএমএস গেটওয়ে কনফিগারেশন', description: 'এসএমএস প্রভাইডার, এপিআই কী, ইউজারনেম ও সেন্ডার আইডি সেট করতে পারবে' },
      { key: 'sms_purchases_manage', label: 'SMS পেমেন্ট রিকোয়েস্ট ম্যানেজ', description: 'ইউজারদের কেনা এসএমএস বান্ডেল পেমেন্ট অনুমোদন বা বাতিল করতে পারবে' },
      { key: 'tagada_templates_manage', label: 'তাগাদা মেসেজ ও টেমপ্লেট', description: 'বকেয়া তাগাদার ডিফল্ট এসএমএস মেসেজ টেমপ্লেট পরিবর্তন করতে পারবে' },
    ],
  },
  {
    categoryName: 'গুগল অ্যাড ও ব্যানার কন্ট্রোল',
    permissions: [
      { key: 'ads_manage', label: 'গুগল অ্যাডস (AdSense) সেটিংস', description: 'অ্যাপের গুগল অ্যাডস পাবলিশার আইডি, স্লট এবং প্লেসমেন্ট পরিচালনা করতে পারবে' },
      { key: 'dashboard_banners_manage', label: 'ড্যাশবোর্ড প্রোমো ব্যানার', description: 'ইউজার ড্যাশবোর্ডের অফার ও প্রোমোশনাল ব্যানার পরিবর্তন করতে পারবে' },
    ],
  },
  {
    categoryName: 'কাস্টমার সাপোর্ট ও হেল্পডেস্ক',
    permissions: [
      { key: 'support_view', label: 'সাপোর্ট মেসেজ দেখা', description: 'ইউজারদের পাঠানো হেল্পডেস্ক মেসেজ ও অভিযোগ পড়তে পারবে' },
      { key: 'support_reply', label: 'সাপোর্টে রিপ্লাই ও সমাধান দেওয়া', description: 'ইউজারদের চ্যাট মেসেজের সরাসরি উত্তর পাঠাতে পারবে' },
    ],
  },
  {
    categoryName: 'নোটিফিকেশন ও ঘোষণা',
    permissions: [
      { key: 'notifications_manage', label: 'পুশ নোটিফিকেশন পাঠানো', description: 'ইউজারদের ইন-অ্যাপ নোটিফিকেশন ও জরুরি বার্তা পাঠাতে পারবে' },
      { key: 'announcements_manage', label: 'ব্যানার ও নোটিশ বোর্ড', description: 'অ্যাপের জন্য নোটিশ, আপডেট ঘোষণা বা অফার ব্যানার যোগ করতে পারবে' },
    ],
  },
  {
    categoryName: 'রিপোর্ট, অ্যানালিটিক্স ও সেটিংস',
    permissions: [
      { key: 'reports_view', label: 'রিপোর্ট ও ড্যাশবোর্ড অ্যানালিটিক্স', description: 'এসএমএস সেলস ও ব্যবহারকারীর অ্যানালিটিক্স দেখতে পারবে' },
      { key: 'settings_manage', label: 'সিস্টেম ও জেনারেল সেটিংস', description: 'সাধারণ সিস্টেম সেটিংস পরিবর্তন করতে পারবে' },
    ],
  },
  {
    categoryName: 'সিস্টেম ডাটা, অডিট ও স্টাফ কন্ট্রোল',
    permissions: [
      { key: 'app_update_manage', label: 'ভার্সন আপডেট কন্ট্রোল', description: 'অ্যাপ আপডেট বা ফোর্স আপডেট ভার্সন কনফিগার করতে পারবে' },
      { key: 'activity_logs_view', label: 'অ্যাক্টিভিটি ও অডিট লগ দেখা', description: 'সিস্টেমের সকল স্টাফ ও অ্যাডমিনের কাজের ইতিহাস দেখতে পারবে' },
      { key: 'database_view', label: 'লাইভ ডাটাবেজ ভিউয়ার', description: 'সিস্টেম ডাটা, গুগল ড্রাইভ ব্যাকআপ ও লাইভ ডাটাবেজ টেবিল পর্যবেক্ষণ করতে পারবে' },
      { key: 'staff_manage', label: 'স্টাফ অ্যাকাউন্ট ও পারমিশন কন্ট্রোল', description: 'অন্যান্য স্টাফদের অ্যাকাউন্ট তৈরি, এডিট ও পারমিশন পরিচালনা করতে পারবে' },
    ],
  },
];

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  email: string;
  password?: string;
  role: 'staff' | 'manager';
  status: 'active' | 'disabled';
  permissions: StaffPermission[];
  createdAt: number;
  lastActiveAt?: number;
  notes?: string;
  createdBy?: string;
}

export interface AdminSession {
  role: 'super_admin' | 'staff';
  email: string;
  staffData?: StaffMember;
}

export const SUPPORT_CONTACT = {
  email: 'twinginfobd@mail.com',
  phone: '01306908115',
  photoHelpNote: 'স্ক্রিনশট বা কোনো ছবি পাঠানোর প্রয়োজন হলে আমাদের অফিসিয়াল ইমেইল (twinginfobd@mail.com) অথবা ফোনে (01306908115) যোগাযোগ করুন।',
};

export interface SmsGatewayConfig {
  provider: 'greenweb' | 'bulksmsbd' | 'alphasms' | 'mimsms' | 'custom';
  apiKey: string;
  senderId: string;
  username?: string;
  customUrl?: string;
  isEnabled: boolean;
  maskedApiKey?: string;
  hasApiKey?: boolean;
}

export interface SystemAdSettings {
  id?: 'system_ad_settings';
  isAdsEnabled: boolean; // Master switch: গুগল অ্যাড চালু / বন্ধ
  adProvider: 'hybrid' | 'google_adsense' | 'admob';
  adsensePublisherId?: string; // ca-pub-xxxxxxxxxxxxxxxx
  bannerAdSlotId?: string; // Header / Top banner AdSense slot ID
  cardAdSlotId?: string; // Dashboard card AdSense slot ID
  footerAdSlotId?: string; // Footer banner AdSense slot ID
  adFormat?: 'auto' | 'horizontal' | 'rectangle';
  enableAutoAds?: boolean; // Google AdSense Auto Ads script in <head>
  adTestMode?: boolean; // data-adtest="on"
  admobEnabled?: boolean; // Enable AdMob inside Play Store / Android app runtime
  admobAppId?: string;
  admobBannerUnitId?: string;
  admobFooterBannerUnitId?: string;
  admobInterstitialUnitId?: string;
  admobTestMode?: boolean; // Use official Google AdMob test units in Android app
  bannerAdEnabled: boolean; // Switch: হেডার ব্যানার বিজ্ঞাপন
  dashboardCardAdEnabled: boolean; // Switch: ড্যাশবোর্ড কার্ড বিজ্ঞাপন
  footerBannerAdEnabled: boolean; // Switch: ফুটার স্লিম ব্যানার
  updatedAt: number;
  updatedBy?: string;
}

export interface UserSmsLog {
  id: string;
  userId: string;
  customerName?: string;
  customerPhone: string;
  message: string;
  smsType: 'tagada' | 'deposit' | 'custom';
  status: 'sent' | 'delivered' | 'failed';
  costSms: number;
  createdAt: number;
}

export interface SmsPackageItem {
  id: string;
  name: string;
  smsCount: number;
  price: number;
  badge?: string;
  isPopular?: boolean;
  ratePerSms: string;
}

export interface SmsPurchaseRecord {
  id: string;
  userId: string;
  documentNo?: string;
  userName: string;
  userPhone: string;
  senderNumber?: string;
  accountPhone?: string;
  shopName: string;
  shopAddress?: string;
  packageName?: string;
  smsCount: number;
  amount: number;
  paymentMethod: string;
  paymentMode?: string;
  bankDetails?: {
    bankName?: string;
    accountName?: string;
    accountNumber?: string;
    branchName?: string;
    note?: string;
  } | null;
  trxId: string;
  status: 'pending' | 'confirmed' | 'approved' | 'rejected' | 'cancelled';
  isCredited?: boolean;
  rejectedReason?: string;
  createdAt: number;
  approvedAt?: number | null;
  approvedBy?: string;
}

export type BannerActionType = 'none' | 'sms' | 'support' | 'url' | 'tel';

export interface DashboardBannerItem {
  id: string;
  title: string;
  subtitle: string;
  badgeText?: string;
  imageUrl?: string;
  bgGradient: 'emerald' | 'teal' | 'indigo' | 'amber' | 'rose' | 'purple' | 'cyan' | 'slate';
  textColor?: 'dark' | 'light';
  actionType: BannerActionType;
  actionUrl?: string;
  actionText?: string;
  isActive: boolean;
  order: number;
}

export interface DashboardBannerSettings {
  isEnabled: boolean;
  autoPlay: boolean;
  intervalSeconds: number;
  banners: DashboardBannerItem[];
  updatedAt: number;
}

export type AdminTab =
  | 'dashboard'
  | 'platform_control'
  | 'dashboard_banners'
  | 'payment_settings'
  | 'ads_management'
  | 'sms_gateway'
  | 'tagada_templates'
  | 'sms_purchases'
  | 'user_history'
  | 'super_admin_security'
  | 'staff_management'
  | 'users'
  | 'support'
  | 'notifications'
  | 'announcements'
  | 'app_update'
  | 'live_db_viewer'
  | 'data_management'
  | 'activity_logs'
  | 'visitor_analytics'
  | 'apps_management'
  | 'news_management';

export interface AdminHistoryTransactionItem {
  id: string;
  userId: string;
  userName?: string;
  userPhone?: string;
  shopName?: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  type: 'sale' | 'payment' | string;
  amount: number;
  paidAmount?: number;
  dueAmount?: number;
  balanceAfter?: number;
  description: string;
  receiptNo?: string;
  paymentMethod?: string;
  date: string;
  time?: string;
  recordedByName?: string;
  createdAt: number;
}

export interface AdminHistoryExpenseItem {
  id: string;
  userId: string;
  userName?: string;
  userPhone?: string;
  shopName?: string;
  type: 'expense' | 'income' | string;
  category: string;
  amount: number;
  description: string;
  date: string;
  time?: string;
  recordedByName?: string;
  createdAt: number;
}

export interface AdminHistorySmsLogItem {
  id: string;
  userId: string;
  userName?: string;
  userPhone?: string;
  shopName?: string;
  customerName: string;
  customerPhone: string;
  message: string;
  templateId?: string | null;
  smsType: string;
  status: 'sent' | 'failed' | string;
  costSms: number;
  createdAt: number;
}

export interface AdminHistoryOverviewResponse {
  transactions: AdminHistoryTransactionItem[];
  expenses: AdminHistoryExpenseItem[];
  smsPurchases: SmsPurchaseRecord[];
  smsLogs: AdminHistorySmsLogItem[];
  recentUsers: AppUser[];
  totals: {
    totalUsers: number;
    totalTransactions: number;
    totalExpenses: number;
    totalSmsPurchases: number;
    totalSmsLogs: number;
  };
}

export interface AdminUserFullHistoryResponse {
  matches: AppUser[];
  selectedUser: AppUser | null;
  storeProfile: any | null;
  customers: Array<{
    id: string;
    name: string;
    phone: string;
    address: string;
    balance: number;
    savingsBalance: number;
    samityCenter: string;
    updatedAt: number;
  }>;
  transactions: AdminHistoryTransactionItem[];
  expenses: AdminHistoryExpenseItem[];
  smsPurchases: SmsPurchaseRecord[];
  smsLogs: AdminHistorySmsLogItem[];
  fieldOfficers: Array<{
    id: string;
    name: string;
    phone: string;
    status: string;
    assignedCenters: string[];
    createdAt: number;
  }>;
  stats: {
    totalCustomers: number;
    totalDue: number;
    totalTransactionsCount: number;
    totalSalesAmount: number;
    totalCashCollected: number;
    totalExpensesAmount: number;
    totalCashbookIncome: number;
    totalSmsPurchased: number;
    totalSmsPurchaseAmount: number;
    totalSmsPurchaseRequests: number;
    totalSmsSent: number;
    totalSmsFailed: number;
    fieldOfficersCount: number;
  } | null;
}

export interface SystemDiagnosticIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  type: 'missing_store_profile' | 'category_mismatch' | 'stale_counts' | 'orphaned_field_officer';
  userId?: string;
  userName?: string;
  description: string;
  fixed?: boolean;
}

export interface SystemDiagnosticsReport {
  checkedAt: number;
  durationMs: number;
  latencyMs: number;
  dbConnected: boolean;
  summary: {
    totalUsers: number;
    totalStoreProfiles: number;
    totalCustomers: number;
    totalTransactions: number;
    totalFieldOfficers: number;
    issuesFound: number;
    fixedCount: number;
  };
  issues: SystemDiagnosticIssue[];
}

export interface VisitorAnalyticsDailyPoint {
  dateKey: string;
  twinghisabiVisits: number;
  twinghisabiUnique: number;
  twingsaveVisits: number;
  twingsaveUnique: number;
  totalVisits: number;
  totalUnique: number;
}

export interface VisitorAnalyticsMonthTotal {
  monthKey: string;
  twinghisabiVisits: number;
  twinghisabiUnique: number;
  twingsaveVisits: number;
  twingsaveUnique: number;
  totalVisits: number;
  totalUnique: number;
}

export interface VisitorAnalyticsCountryItem {
  countryCode: string;
  countryName: string;
  unique: number;
  visits: number;
}

export interface VisitorAnalyticsLogItem {
  id: string;
  dateKey: string;
  monthKey: string;
  app: 'twinghisabi' | 'twingsave';
  ip: string;
  countryCode: string;
  countryName: string;
  deviceType: 'mobile' | 'desktop' | 'tablet';
  browser: string;
  os: string;
  lastPath: string;
  visitCount: number;
  firstVisitAt: number;
  lastVisitAt: number;
}

export interface VisitorAnalyticsReport {
  retention: {
    currentMonth: string;
    oldestKeptMonth: string;
    keptMonths: string[];
    retainedMonthsCount: number;
    lastCleanupAt: number;
  };
  summary: {
    todayKey: string;
    todayVisits: number;
    todayUnique: number;
    todayTwingHisabiVisits: number;
    todayTwingHisabiUnique: number;
    todayTwingSaveVisits: number;
    todayTwingSaveUnique: number;
    rangeVisits: number;
    rangeUnique: number;
    rangeTwingHisabiVisits: number;
    rangeTwingHisabiUnique: number;
    rangeTwingSaveVisits: number;
    rangeTwingSaveUnique: number;
    countryCount: number;
    totalCountriesIncludingUnknown: number;
  };
  monthTotals: VisitorAnalyticsMonthTotal[];
  dailySeries: VisitorAnalyticsDailyPoint[];
  countries: VisitorAnalyticsCountryItem[];
  devices: { mobile: number; desktop: number; tablet: number };
  topPaths: Array<{ pathKey: string; label: string; count: number }>;
  recentVisitors: VisitorAnalyticsLogItem[];
}

export type StoreAppPlatform = 'android' | 'windows' | 'mac' | 'linux' | 'web';

export interface StoreAppVersionEntry {
  version: string;
  downloadUrl: string;
  updatedAt: number;
  releaseNotes?: string;
}

export interface StoreAppItem {
  id: string;
  slug: string;
  name: string;
  developer: string;
  platform: StoreAppPlatform;
  category: string;
  version: string;
  fileSize: string;
  shortDescription: string;
  fullDescription: string;
  releaseNotes?: string;
  versionHistory?: StoreAppVersionEntry[];
  lastVersionCheckedAt?: number;
  iconUrl: string;
  screenshotUrls: string[];
  downloadUrl: string;
  originalUrl?: string;
  linkSource: string;
  rating: number;
  downloadsCount: number;
  isFeatured: boolean;
  updatedAt: number;
}

export interface StoreAppAdminItem extends StoreAppItem {
  isPublished: boolean;
  createdAt: number;
}




