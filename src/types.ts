export type PaymentMethod = 'cash' | 'bkash' | 'nagad' | 'rocket' | 'bank' | 'other';

export type BusinessCategoryId =
  | 'grocery'
  | 'pharmacy'
  | 'hardware'
  | 'ngo_somity'
  | 'dealer';

export interface InvoiceItem {
  id: string;
  productId?: string;
  name: string;
  quantity: number;
  unit: string;
  price: number;
  buyPrice?: number;
  total: number;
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
  savingsAmount?: number; // NGO / Somity সঞ্চয় জমা
  installmentNo?: number; // NGO / Somity কিস্তি নং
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
  installmentFrequency?: 'daily' | 'weekly' | 'monthly';
  installmentAmount?: number;
  savingsBalance?: number;
  nextInstallmentDate?: string;
  // Dealer / Wholesale specific optional metadata
  partyShopName?: string;
  srName?: string;
  updatedAt: number;
  createdAt: number;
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
  updatedAt: number;
}

