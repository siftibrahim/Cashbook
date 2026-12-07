export type PaymentMethod = 'cash' | 'card' | 'bkash' | 'nagad' | 'rocket' | 'bank' | 'other';

export type BusinessCategoryId =
  | 'grocery'
  | 'pharmacy'
  | 'hardware'
  | 'ngo_somity'
  | 'dealer'
  | 'garments_worker'
  | 'shopping_mall';

export interface InvoiceItem {
  id: string;
  productId?: string;
  name: string;
  quantity: number;
  unit: string;
  price: number;
  buyPrice?: number;
  total: number;
  sku?: string;
  barcode?: string;
  brand?: string;
  size?: string;
  color?: string;
  department?: string;
  mrp?: number;
  discountAmount?: number;
  vatPercent?: number;
  vatAmount?: number;
  isReturn?: boolean;
}

export interface Transaction {
  id: string;
  customerId: string;
  type: 'sale' | 'payment'; // sale = দিলাম (বাকি/ঋণ বৃদ্ধি), payment = পেলাম (টাকা/কিস্তি জমা)
  amount: number;
  description: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM AM/PM
  balanceAfter: number;
  createdAt: number;
  paymentMethod?: PaymentMethod;
  items?: InvoiceItem[];
  receiptNo?: string;
  subtotal?: number;
  discount?: number;
  netAmount?: number;
  paidAmount?: number;
  dueAmount?: number;
  prevBalance?: number;
  deliveryCharge?: number;
  vatAmount?: number;
  tenderAmount?: number;
  changeAmount?: number;
  counterNo?: string;
  cashierName?: string;
  loyaltyPointsEarned?: number;
  loyaltyPointsRedeemed?: number;
  isReturnExchange?: boolean;
  savingsAmount?: number; // NGO / Somity সঞ্চয় জমা বা উত্তোলন (-)
  dpsAmount?: number; // NGO / Somity ডিপিএস জমা বা উত্তোলন (-)
  fdrAmount?: number; // NGO / Somity এফডিআর জমা বা উত্তোলন (-)
  shareAmount?: number; // NGO / Somity শেয়ার তহবিল জমা
  feeAmount?: number; // ভর্তি / ফরম / সার্ভিস ফি
  fineAmount?: number; // বিলম্ব জরিমানা
  installmentNo?: number; // NGO / Somity কিস্তি নং
  txSubType?:
    | 'installment'
    | 'loan_disburse'
    | 'savings_deposit'
    | 'savings_withdraw'
    | 'dps_deposit'
    | 'dps_withdraw'
    | 'fdr_deposit'
    | 'fdr_withdraw'
    | 'profit_dividend'
    | 'share_fee';
  recordedById?: string;
  recordedByName?: string;
  recordedByRole?: 'owner' | 'field_officer';
  updatedAt?: number;
}

export type CustomerCategory = 'regular' | 'vip' | 'retail' | 'wholesale';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  balance: number; // Positive = Customer owes store (বাকি/ঋণ), Negative = Advance (অগ্রিম)
  category?: CustomerCategory;
  creditLimit?: number; // সর্বোচ্চ বাকি / ঋণ সীমা
  notes?: string;
  // NGO / Somity specific optional metadata
  memberNo?: string;
  samityCenter?: string; // কেন্দ্র / গ্রুপ / এলাকা
  fieldOfficer?: string; // মাঠকর্মী / অফিসার
  nidNumber?: string; // জাতীয় পরিচয়পত্র (NID) নং
  fatherName?: string; // পিতার নাম (NID অনুযায়ী)
  motherName?: string; // মাতার নাম (NID অনুযায়ী)
  dateOfBirth?: string; // জন্ম তারিখ (YYYY-MM-DD)
  nidAddress?: string; // NID অনুযায়ী স্থায়ী ঠিকানা
  nomineeName?: string; // নমিনির পূর্ণ নাম
  nomineeRelation?: string; // নমিনির সাথে সম্পর্ক
  nomineePhone?: string; // নমিনির মোবাইল নং
  nomineeNid?: string; // নমিনির NID নং
  nomineeAddress?: string; // নমিনির ঠিকানা
  nomineePhotoUrl?: string; // নমিনির ১টি প্রোফাইল ছবি
  guarantorName?: string; // জামিনদারের পূর্ণ নাম
  guarantorRelation?: string; // জামিনদারের সাথে সম্পর্ক
  guarantorPhone?: string; // জামিনদারের মোবাইল নং
  guarantorNid?: string; // জামিনদারের NID নং
  guarantorOccupation?: string; // জামিনদারের পেশা
  guarantorAddress?: string; // জামিনদারের ঠিকানা
  guarantorPhotoUrl?: string; // জামিনদারের ১টি প্রোফাইল ছবি
  photoUrl?: string; // ঋণগ্রহীতা / সদস্যের ১টি প্রোফাইল ছবি
  installmentFrequency?: 'daily' | 'weekly' | 'monthly';
  installmentAmount?: number;
  savingsBalance?: number;
  dpsBalance?: number; // ডিপিএস / মেয়াদী সঞ্চয় জের
  dpsMonthlyAmount?: number; // নির্ধারিত ডিপিএস কিস্তি
  fdrBalance?: number; // এফডিআর / স্থায়ী আমানত জের
  fdrProfitRate?: number; // এফডিআর বাৎসরিক মুনাফা %
  fdrStartDate?: string; // এফডিআর শুরুর তারিখ (YYYY-MM-DD)
  fdrMaturityDate?: string; // এফডিআর মেয়াদপূর্তির তারিখ (YYYY-MM-DD)
  shareBalance?: number; // শেয়ার / জামানত তহবিল
  loanPrincipal?: number; // মূল ঋণের পরিমাণ
  loanProfitRate?: number; // মুনাফা / সার্ভিস চার্জ %
  totalInstallments?: number; // মোট কিস্তি সংখ্যা
  loanDisbursedDate?: string; // ঋণ বিতরণের তারিখ (YYYY-MM-DD)
  nextInstallmentDate?: string; // পরবর্তী কিস্তির তারিখ (YYYY-MM-DD)
  // Dealer / Wholesale specific optional metadata
  partyShopName?: string;
  srName?: string;
  // Shopping Mall / Loyalty specific optional metadata
  loyaltyPoints?: number;
  membershipId?: string;
  createdById?: string;
  createdByName?: string;
  createdByRole?: 'owner' | 'field_officer';
  updatedAt: number;
  createdAt: number;
}

export interface FieldOfficer {
  id: string;
  ownerUserId: string;
  name: string;
  phone: string;
  assignedCenters: string[];
  canDisburseLoan?: boolean;
  canWithdrawSavings?: boolean;
  status: 'active' | 'inactive';
  createdAt: number;
  updatedAt: number;
}

export type ExpenseCategory =
  | 'shop_rent'
  | 'electricity'
  | 'staff_salary'
  | 'tea_snacks'
  | 'transport'
  | 'inventory_purchase'
  | 'maintenance'
  | 'other';

export interface DailyExpense {
  id: string;
  type: 'expense' | 'income'; // expense = দোকান খরচ, income = অন্যান্য আয়
  category: ExpenseCategory;
  amount: number;
  description: string;
  date: string; // YYYY-MM-DD
  time: string;
  createdAt: number;
  isAutoSomity?: boolean;
  linkedTxId?: string;
  recordedById?: string;
  recordedByName?: string;
  recordedByRole?: 'owner' | 'field_officer';
}

export type PrintPaperSize = 'thermal_80' | 'thermal_58' | 'a4';
export type ThemeColor = 'teal' | 'emerald' | 'indigo' | 'amber' | 'navy';

export interface SupplierTransaction {
  id: string;
  supplierId: string;
  type: 'purchase' | 'payment';
  amount: number;
  paidNow?: number;
  description: string;
  date: string;
  time: string;
  createdAt: number;
}

export interface SupplierAccount {
  id: string;
  name: string;
  phone: string;
  company?: string;
  address?: string;
  balance: number; // Positive = Store owes supplier (মহাজন পাওনা)
  transactions?: SupplierTransaction[];
  updatedAt: number;
  createdAt: number;
}

export type GarmentsDayStatus = 'present' | 'absent' | 'leave' | 'holiday' | 'offday_duty';

export interface GarmentsSalaryConfig {
  designation?: string;
  cardNo?: string;
  department?: string;
  grossSalary: number;
  basicFormulaMode: 'bd_law' | 'percent' | 'custom';
  medicalAllowance: number;
  transportAllowance: number;
  foodAllowance: number;
  basicPercent: number;
  customBasicSalary: number;
  otRateMode: 'auto_bd_law' | 'custom';
  customOtRate: number;
  regularDutyHours: number;
  lunchBreakHours: number;
  attendanceBonus: number;
  attendanceBonusRule: 'strict_zero_absent' | 'reduce_per_absent' | 'always';
  tiffinBillPerDay: number;
  tiffinMinOtHours: number;
  nightBillPerDay: number;
  nightMinOtHours: number;
  offdayDutyBonus: number;
  offdayCountsAllAsOt: boolean;
  absentDeductionMode: 'basic_per_30' | 'gross_per_30' | 'gross_per_month_days';
  updatedAt?: number;
}

export interface GarmentsDailyEntry {
  date: string; // YYYY-MM-DD
  status: GarmentsDayStatus;
  inTime?: string; // HH:mm
  outTime?: string; // HH:mm
  otHours: number;
  hasTiffin?: boolean;
  hasNightBill?: boolean;
  extraAllowance?: number;
  advanceTaken?: number;
  note?: string;
  updatedAt: number;
}

export interface StoreProfile {
  id?: string;
  name: string;
  shopName?: string;
  owner: string;
  ownerName?: string;
  email?: string;
  phone: string;
  address: string;
  businessType?: BusinessCategoryId | string;
  logoUrl?: string;
  footerNote?: string;
  currencySymbol?: string;
  highDueLimit?: number;
  tagadaTemplate?: string;
  bkashNumber?: string;
  nagadNumber?: string;
  rocketNumber?: string;
  themeColor?: ThemeColor;
  enableSoundEffects?: boolean;
  printPaperSize?: PrintPaperSize;
  showQrOnInvoice?: boolean;
  defaultCreditLimit?: number;
  suppliers?: SupplierAccount[];
  garmentsConfig?: GarmentsSalaryConfig;
  garmentsEntries?: Record<string, GarmentsDailyEntry>;
}

export interface AppSettings {
  currencySymbol: string;
  highDueLimit: number;
  tagadaTemplate: string;
  footerNote: string;
  bkashNumber?: string;
  nagadNumber?: string;
  rocketNumber?: string;
  themeColor?: ThemeColor;
  enableSoundEffects?: boolean;
  printPaperSize?: PrintPaperSize;
  showQrOnInvoice?: boolean;
  defaultCreditLimit?: number;
}

export type CustomerFilter = 'all' | 'due' | 'paid' | 'vip' | 'wholesale';
export type CustomerSortOption = 'recent_activity' | 'due_desc' | 'due_asc' | 'name_asc';

export interface TagadaTemplate {
  id: string;
  title: string;
  message: string;
  category?: 'regular' | 'urgent' | 'short' | 'reminder' | 'custom';
  isDefault?: boolean;
  isActive?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export type NavTab = 'dashboard' | 'customers' | 'pos' | 'inventory' | 'cashbook' | 'support';

export interface Product {
  id: string;
  name: string;
  category: string;
  unit: string;
  buyPrice: number;
  salePrice: number;
  wholesalePrice?: number; // পাইকারি মূল্য (হার্ডওয়্যার / ডিলার)
  originalPrice?: number; // MRP / Regular price for discount ribbon
  discountPercent?: number; // e.g. 46 for 46% OFF
  rating?: number; // e.g. 4.9
  reviewCount?: number; // e.g. 181
  deliveryTime?: string; // e.g. '১২-২৪ ঘণ্টা'
  stock: number;
  minStock?: number;
  minStockAlert?: number;
  sku?: string; // Product code / Barcode / QR Code identifier (e.g. PRD-101)
  barcode?: string;
  qrCode?: string; // Base64 data or QR payload
  imageUrl?: string;
  description?: string;
  // Pharmacy specific optional fields
  batchNo?: string;
  expiryDate?: string; // YYYY-MM-DD
  genericName?: string;
  // Hardware / Electronics specific optional fields
  warrantyMonths?: number;
  brandModel?: string;
  // Shopping Mall / Retail specific optional fields (text-only metadata, no images)
  brand?: string;
  department?: string;
  subCategory?: string;
  size?: string;
  color?: string;
  rackLocation?: string;
  vatPercent?: number;
  supplierName?: string;
  season?: string;
  updatedAt: number;
}

export interface CategoryModuleFlags {
  customers: boolean;
  pos: boolean;
  inventory: boolean;
  cashbook: boolean;
  suppliers: boolean;
  smsTagada: boolean;
  somityPassbook: boolean;
  somityLoanCalc: boolean;
  somitySavingsDpsFdr: boolean;
  somityFieldOfficers: boolean;
  garmentsCalendar: boolean;
  garmentsSalarySetup: boolean;
  mallHoldBills?: boolean;
  mallBarcodeTags?: boolean;
  mallLoyaltyVat?: boolean;
  mallMultiCounter?: boolean;
}

export interface CategoryCustomOption {
  id: string;
  title: string;
  description: string;
  badge?: string;
  actionType:
    | 'info'
    | 'navigate_customers'
    | 'navigate_pos'
    | 'navigate_inventory'
    | 'open_cashbook'
    | 'open_sms'
    | 'open_support'
    | 'external_url';
  actionUrl?: string;
  isEnabled: boolean;
}

export interface CategoryDynamicConfig {
  id: BusinessCategoryId;
  isEnabled: boolean;
  allowSignup: boolean;
  labelBn: string;
  shortBadgeBn: string;
  subtitleBn: string;
  highlightsBn: string[];
  defaultCreditLimit: number;
  customNotice?: string;
  modules: CategoryModuleFlags;
  customOptions: CategoryCustomOption[];
}

export interface PlatformControlConfig {
  id: 'system_platform_config';
  configVersion: number;
  maintenanceMode: boolean;
  maintenanceTitle: string;
  maintenanceMessage: string;
  registrationEnabled: boolean;
  notifySuperAdminOnSignup: boolean;
  sendWelcomeMessageOnSignup: boolean;
  globalFeatures: {
    posEnabled: boolean;
    inventoryEnabled: boolean;
    cashbookEnabled: boolean;
    suppliersEnabled: boolean;
    smsTagadaEnabled: boolean;
    supportChatEnabled: boolean;
    backupEnabled: boolean;
  };
  categories: Record<BusinessCategoryId, CategoryDynamicConfig>;
  updatedAt: number;
  updatedBy?: string;
}

export interface FieldOfficerActivitySummary {
  officerId: string;
  name: string;
  phone: string;
  status: 'active' | 'inactive';
  assignedCenters: string[];
  canDisburseLoan: boolean;
  canWithdrawSavings: boolean;
  todayCollection: number;
  todayDisbursed: number;
  todayTxCount: number;
  totalCollection: number;
  totalDisbursed: number;
  totalTxCount: number;
  lastTxAt: number;
}


