import {
  BusinessCategoryId,
  CategoryDynamicConfig,
  CategoryModuleFlags,
  PlatformControlConfig,
} from '../types';
import { safeStorage } from './safeStorage';

export interface BusinessCategoryConfig {
  id: BusinessCategoryId;
  labelBn: string;
  shortBadgeBn: string;
  subtitleBn: string;
  highlightsBn: string[];
  iconKey: 'store' | 'pill' | 'wrench' | 'landmark' | 'truck' | 'clock' | 'shopping_bag';
  badgeClasses: string;
  darkCardClasses: string;
  terms: {
    orgNameLabel: string;
    orgNamePlaceholder: string;
    ownerLabel: string;
    customerSingular: string;
    customerPlural: string;
    addCustomerBtn: string;
    walkInName: string;
    dueLabel: string;
    dueSubLabel: string;
    collectedLabel: string;
    totalAccountsLabel: string;
    saleActionTitle: string;
    saleActionSub: string;
    paymentActionTitle: string;
    paymentActionSub: string;
    dueItemLabel: string;
    paidItemLabel: string;
    navCustomers: string;
    navPos: string;
    navInventory: string;
    posHeaderTitle: string;
    posHeaderSubtitle: string;
    posActionBtn: string;
    inventoryHeaderTitle: string;
    addItemBtn: string;
    itemLabel: string;
    serviceDueTitle: string;
    servicePosTitle: string;
    serviceCustomerListTitle: string;
    serviceStockTitle: string;
    serviceReportTitle: string;
    defaultCategory: string;
    defaultUnit: string;
    defaultUnits: string[];
    defaultProductCategories: string[];
    defaultCreditLimit: number;
    sampleItemPlaceholder: string;
    sampleTxSalePlaceholder: string;
    accountCategoryLabel: string;
    accountCategoryAllLabel: string;
    accountCategoryOptions: {
      regular: string;
      vip: string;
      retail: string;
      wholesale: string;
    };
    creditLimitLabel: string;
    creditLimitUsageLabel: string;
    creditLimitShortLabel: string;
  };
  features: {
    hasExpiryAndBatch: boolean;
    hasWarrantyAndModel: boolean;
    isNgoSomity: boolean;
    isDealer: boolean;
    isGarmentsWorker: boolean;
    isShoppingMall: boolean;
  };
}

export const BUSINESS_CATEGORIES: BusinessCategoryConfig[] = [
  {
    id: 'grocery',
    labelBn: 'মুদি ও সাধারণ দোকান',
    shortBadgeBn: 'মুদি ও জেনারেল',
    subtitleBn: 'দৈনন্দিন খুচরা বিক্রি, বাকি খাতা ও পণ্য স্টক হিসাব',
    highlightsBn: ['বাকি খাতা ও তাগাদা', 'দ্রুত ক্যাশ মেমো (POS)', 'কেজি/লিটার/পিস স্টক'],
    iconKey: 'store',
    badgeClasses: 'bg-[#e6f7f0] text-[#065f46] border-[#bbf0da]',
    darkCardClasses: 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300',
    terms: {
      orgNameLabel: 'দোকানের নাম',
      orgNamePlaceholder: 'যেমন: ভাই ভাই স্টোর / কামাল স্টোর',
      ownerLabel: 'প্রোপাইটর',
      customerSingular: 'কাস্টমার',
      customerPlural: 'কাস্টমার',
      addCustomerBtn: '+ নতুন কাস্টমার',
      walkInName: 'খুচরা খরিদ্দার',
      dueLabel: 'মোট বাকি',
      dueSubLabel: 'বকেয়া পাওনা',
      collectedLabel: 'মোট আদায়',
      totalAccountsLabel: 'সর্বমোট খাতা',
      saleActionTitle: '৳ দিলাম',
      saleActionSub: '(বাকি বিক্রয়)',
      paymentActionTitle: '৳ পেলাম',
      paymentActionSub: '(টাকা জমা / আদায়)',
      dueItemLabel: 'বাকি আছে',
      paidItemLabel: 'পরিশোধিত',
      navCustomers: 'কাস্টমার',
      navPos: 'দ্রুত বিক্রি',
      navInventory: 'পণ্য স্টক',
      posHeaderTitle: 'বিক্রয় ও পিওএস কাউন্টার',
      posHeaderSubtitle: 'দ্রুত ক্যাশ মেমো ও বাকি বিল তৈরি করুন',
      posActionBtn: 'পণ্য বিক্রয়',
      inventoryHeaderTitle: 'পণ্য তালিকা ও মজুদ',
      addItemBtn: '+ নতুন পণ্য',
      itemLabel: 'পণ্য',
      serviceDueTitle: 'বাকির খাতা',
      servicePosTitle: 'বেচা-বিক্রি',
      serviceCustomerListTitle: 'গ্রাহক তালিকা',
      serviceStockTitle: 'স্টকের হিসাব',
      serviceReportTitle: 'ইনভেন্টরি রিপোর্ট',
      defaultCategory: 'চাল ও ডাল',
      defaultUnit: 'কেজি',
      defaultUnits: ['কেজি', 'লিটার', 'প্যাকেট', 'টি', 'বোতল', 'বস্তা', 'ডজন'],
      defaultProductCategories: [
        'চাল ও ডাল',
        'তেল ও ঘি',
        'চিনি ও লবণ',
        'চা ও বিস্কুট',
        'সাবান ও প্রসাধন',
        'পোশাক ও ফ্যাশন',
        'কসমেটিক্স ও বিউটি',
        'অন্যান্য',
      ],
      defaultCreditLimit: 10000,
      sampleItemPlaceholder: 'যেমন: মিনিকেট চাল',
      sampleTxSalePlaceholder: 'যেমন: সয়াবিন তেল, চিনি, মসুর ডাল',
      accountCategoryLabel: 'কাস্টমার শ্রেণি / ক্যাটাগরি',
      accountCategoryAllLabel: 'সকল শ্রেণি',
      accountCategoryOptions: {
        regular: 'নিয়মিত (Regular)',
        vip: 'ভিআইপি (VIP)',
        retail: 'খুচরা কাস্টমার',
        wholesale: 'পাইকারি কাস্টমার',
      },
      creditLimitLabel: 'সর্বোচ্চ বাকি সীমা (Credit Limit)',
      creditLimitUsageLabel: 'বাকি সীমা ব্যবহার',
      creditLimitShortLabel: 'বাকি লিমিট',
    },
    features: {
      hasExpiryAndBatch: false,
      hasWarrantyAndModel: false,
      isNgoSomity: false,
      isDealer: false,
      isGarmentsWorker: false,
      isShoppingMall: false,
    },
  },
  {
    id: 'pharmacy',
    labelBn: 'ফার্মেসি / ওষুধের দোকান',
    shortBadgeBn: 'ফার্মেসি মোড',
    subtitleBn: 'ওষুধের মেয়াদ (Expiry), ব্যাচ নং ও রোগী/ক্রেতার হিসাব',
    highlightsBn: ['মেয়াদ উত্তীর্ণ সতর্কতা', 'ব্যাচ ও জেনেরিক নাম', 'পাতা/বক্স/বোতল বিলিং'],
    iconKey: 'pill',
    badgeClasses: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    darkCardClasses: 'border-cyan-400/60 bg-cyan-500/15 text-cyan-300',
    terms: {
      orgNameLabel: 'ফার্মেসির নাম',
      orgNamePlaceholder: 'যেমন: মা ফার্মেসি / শেফা মেডিকেল হল',
      ownerLabel: 'ফার্মাসিস্ট / স্বত্বাধিকারী',
      customerSingular: 'রোগী / ক্রেতা',
      customerPlural: 'রোগী ও ক্রেতা',
      addCustomerBtn: '+ নতুন ক্রেতা/রোগী',
      walkInName: 'নগদ ক্রেতা',
      dueLabel: 'মোট বাকি',
      dueSubLabel: 'ওষুধের বকেয়া',
      collectedLabel: 'মোট আদায়',
      totalAccountsLabel: 'রোগী/ক্রেতা খাতা',
      saleActionTitle: '৳ ওষুধ দিলাম',
      saleActionSub: '(বাকি ওষুধ)',
      paymentActionTitle: '৳ টাকা পেলাম',
      paymentActionSub: '(বকেয়া জমা)',
      dueItemLabel: 'বাকি আছে',
      paidItemLabel: 'পরিশোধিত',
      navCustomers: 'ক্রেতা/রোগী',
      navPos: 'ওষুধ বিল',
      navInventory: 'ওষুধ স্টক',
      posHeaderTitle: 'ফার্মেসি বিলিং ও কাউন্টার',
      posHeaderSubtitle: 'দ্রুত ওষুধের ক্যাশ মেমো ও বাকি হিসাব তৈরি করুন',
      posActionBtn: 'ওষুধ বিক্রয়',
      inventoryHeaderTitle: 'ওষুধের তালিকা ও মেয়াদ স্টক',
      addItemBtn: '+ নতুন ওষুধ',
      itemLabel: 'ওষুধ',
      serviceDueTitle: 'রোগী বাকি খাতা',
      servicePosTitle: 'ওষুধ বিক্রি',
      serviceCustomerListTitle: 'ক্রেতা তালিকা',
      serviceStockTitle: 'ওষুধ ও মেয়াদ',
      serviceReportTitle: 'ওষুধ স্টক রিপোর্ট',
      defaultCategory: 'ট্যাবলেট ও ক্যাপসুল',
      defaultUnit: 'পাতা',
      defaultUnits: ['পাতা', 'বক্স', 'পিস', 'বোতল', 'টিউব', 'ইনজেকশন', 'প্যাকেট'],
      defaultProductCategories: [
        'ট্যাবলেট ও ক্যাপসুল',
        'সিরাপ ও সাসপেনশন',
        'অ্যান্টিবায়োটিক',
        'ইনজেকশন ও ইনহেলার',
        'ভিটামিন ও সাপ্লিমেন্ট',
        'সার্জিক্যাল ও ফার্স্ট এইড',
        'শিশু ও বেবি কেয়ার',
        'অন্যান্য ওষুধ',
      ],
      defaultCreditLimit: 5000,
      sampleItemPlaceholder: 'যেমন: Napa 500mg / Seclo 20mg',
      sampleTxSalePlaceholder: 'যেমন: নাপা এক্সটেন্ড, সেকলো, ইনহেলার',
      accountCategoryLabel: 'রোগী / ক্রেতার ধরন',
      accountCategoryAllLabel: 'সকল ধরন',
      accountCategoryOptions: {
        regular: 'নিয়মিত রোগী / ক্রেতা',
        vip: 'বিশেষ / স্থায়ী রোগী',
        retail: 'খুচরা ক্রেতা',
        wholesale: 'ক্লিনিক / ফার্মেসি পার্টি',
      },
      creditLimitLabel: 'সর্বোচ্চ বাকি সীমা (Credit Limit)',
      creditLimitUsageLabel: 'বাকি সীমা ব্যবহার',
      creditLimitShortLabel: 'বাকি লিমিট',
    },
    features: {
      hasExpiryAndBatch: true,
      hasWarrantyAndModel: false,
      isNgoSomity: false,
      isDealer: false,
      isGarmentsWorker: false,
      isShoppingMall: false,
    },
  },
  {
    id: 'hardware',
    labelBn: 'হার্ডওয়্যার ও ইলেকট্রনিক্স',
    shortBadgeBn: 'হার্ডওয়্যার মোড',
    subtitleBn: 'ওয়ারেন্টি, ব্র্যান্ড/মডেল ও মিস্ত্রি/কন্ট্রাক্টর বাকি খাতা',
    highlightsBn: ['ওয়ারেন্টি ও মডেল ট্র্যাকিং', 'ফুট/গজ/বস্তা/কয়েল একক', 'প্রজেক্ট ও মিস্ত্রি বাকি'],
    iconKey: 'wrench',
    badgeClasses: 'bg-amber-50 text-amber-800 border-amber-200',
    darkCardClasses: 'border-amber-400/60 bg-amber-500/15 text-amber-300',
    terms: {
      orgNameLabel: 'দোকান / এন্টারপ্রাইজের নাম',
      orgNamePlaceholder: 'যেমন: বিসমিল্লাহ হার্ডওয়্যার / করিম ইলেকট্রিক',
      ownerLabel: 'প্রোপাইটর',
      customerSingular: 'কাস্টমার / মিস্ত্রি',
      customerPlural: 'কাস্টমার ও মিস্ত্রি',
      addCustomerBtn: '+ নতুন কাস্টমার',
      walkInName: 'নগদ ক্রেতা',
      dueLabel: 'মোট বাকি',
      dueSubLabel: 'কাস্টমার/সাইট পাওনা',
      collectedLabel: 'মোট আদায়',
      totalAccountsLabel: 'কাস্টমার খাতা',
      saleActionTitle: '৳ মাল দিলাম',
      saleActionSub: '(বাকি চালান)',
      paymentActionTitle: '৳ টাকা পেলাম',
      paymentActionSub: '(বকেয়া জমা)',
      dueItemLabel: 'বাকি আছে',
      paidItemLabel: 'পরিশোধিত',
      navCustomers: 'কাস্টমার',
      navPos: 'বিল ও মেমো',
      navInventory: 'মাল ও স্টক',
      posHeaderTitle: 'হার্ডওয়্যার বিল ও মেমো',
      posHeaderSubtitle: 'দ্রুত মেমো, ওয়ারেন্টি ও প্রজেক্ট বাকি হিসাব',
      posActionBtn: 'মাল বিক্রয়',
      inventoryHeaderTitle: 'মালামাল ও ওয়ারেন্টি স্টক',
      addItemBtn: '+ নতুন মালামাল',
      itemLabel: 'মালামাল',
      serviceDueTitle: 'বাকি ও সাইট খাতা',
      servicePosTitle: 'মেমো তৈরি',
      serviceCustomerListTitle: 'মিস্ত্রি ও ক্রেতা',
      serviceStockTitle: 'মালামাল স্টক',
      serviceReportTitle: 'স্টক রিপোর্ট',
      defaultCategory: 'ইলেকট্রিক্যাল ও তার',
      defaultUnit: 'পিস',
      defaultUnits: ['পিস', 'ফুট', 'গজ', 'কয়েল', 'বস্তা', 'কেজি', 'সেট', 'বক্স'],
      defaultProductCategories: [
        'ইলেকট্রিক্যাল ও তার',
        'প্লাম্বিং ও পাইপ',
        'স্যানিটারি ও বাথরুম',
        'রঙ ও পেইন্ট',
        'টুলস ও মেশিনারি',
        'লোহা, রড ও সিমেন্ট',
        'লাইট, ফ্যান ও সুইচ',
        'অন্যান্য মালামাল',
      ],
      defaultCreditLimit: 25000,
      sampleItemPlaceholder: 'যেমন: BRB কেবল ২.৫, স্টার ফ্যান',
      sampleTxSalePlaceholder: 'যেমন: ইলেকট্রিক তার ২ কয়েল, সুইচ বোর্ড',
      accountCategoryLabel: 'কাস্টমার / মিস্ত্রির ধরন',
      accountCategoryAllLabel: 'সকল ধরন',
      accountCategoryOptions: {
        regular: 'নিয়মিত কাস্টমার',
        vip: 'নিয়মিত মিস্ত্রি / কন্ট্রাক্টর',
        retail: 'খুচরা ক্রেতা',
        wholesale: 'প্রজেক্ট / পাইকারি পার্টি',
      },
      creditLimitLabel: 'সর্বোচ্চ বাকি সীমা (Credit Limit)',
      creditLimitUsageLabel: 'বাকি সীমা ব্যবহার',
      creditLimitShortLabel: 'বাকি লিমিট',
    },
    features: {
      hasExpiryAndBatch: false,
      hasWarrantyAndModel: true,
      isNgoSomity: false,
      isDealer: false,
      isGarmentsWorker: false,
      isShoppingMall: false,
    },
  },
  {
    id: 'ngo_somity',
    labelBn: 'ক্ষুদ্র এনজিও ও সমিতি',
    shortBadgeBn: 'সমিতি ও এনজিও',
    subtitleBn: 'সদস্য তালিকা, ঋণ বিতরণ, দৈনিক/সাপ্তাহিক কিস্তি ও সঞ্চয় হিসাব',
    highlightsBn: ['সদস্য পাসবই ও কিস্তি আদায়', 'ঋণ ও সঞ্চয় ব্যালেন্স', 'কিস্তি রিমাইন্ডার SMS'],
    iconKey: 'landmark',
    badgeClasses: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    darkCardClasses: 'border-indigo-400/60 bg-indigo-500/15 text-indigo-300',
    terms: {
      orgNameLabel: 'সমিতি / এনজিওর নাম',
      orgNamePlaceholder: 'যেমন: আলোর দিশা ক্ষুদ্র ব্যবসায়ী সমিতি',
      ownerLabel: 'পরিচালক / ম্যানেজার',
      customerSingular: 'সদস্য',
      customerPlural: 'সদস্যবৃন্দ',
      addCustomerBtn: '+ নতুন সদস্য',
      walkInName: 'সদস্য',
      dueLabel: 'মোট ঋণ পাওনা',
      dueSubLabel: 'মাঠে থাকা ঋণ',
      collectedLabel: 'কিস্তি আদায়',
      totalAccountsLabel: 'মোট সদস্য',
      saleActionTitle: '৳ ঋণ দিলাম',
      saleActionSub: '(নতুন ঋণ / বিতরণ)',
      paymentActionTitle: '৳ কিস্তি পেলাম',
      paymentActionSub: '(কিস্তি ও সঞ্চয় জমা)',
      dueItemLabel: 'ঋণ চলমান',
      paidItemLabel: 'ঋণ শোধ',
      navCustomers: 'সদস্য',
      navPos: 'কিস্তি আদায়',
      navInventory: 'পাসবই খাতা',
      posHeaderTitle: 'দ্রুত কিস্তি ও সঞ্চয় আদায়',
      posHeaderSubtitle: 'সদস্য নির্বাচন করে তাৎক্ষণিক কিস্তি, সঞ্চয় ও রসিদ নিন',
      posActionBtn: 'কিস্তি আদায়',
      inventoryHeaderTitle: 'সদস্য পাসবই ও ঋণ-সঞ্চয় সারসংক্ষেপ',
      addItemBtn: '+ নতুন সদস্য',
      itemLabel: 'সদস্য',
      serviceDueTitle: 'ঋণ ও সদস্য খাতা',
      servicePosTitle: 'কিস্তি ও সঞ্চয় আদায়',
      serviceCustomerListTitle: 'সদস্য তালিকা',
      serviceStockTitle: 'পাসবই ও সঞ্চয়',
      serviceReportTitle: 'কিস্তি স্টেটমেন্ট',
      defaultCategory: 'দৈনিক কিস্তি',
      defaultUnit: 'কিস্তি',
      defaultUnits: ['কিস্তি', 'সঞ্চয়', 'বিস্তারিত'],
      defaultProductCategories: ['দৈনিক কিস্তি', 'সাপ্তাহিক কিস্তি', 'মাসিক কিস্তি'],
      defaultCreditLimit: 50000,
      sampleItemPlaceholder: 'সদস্যের নাম',
      sampleTxSalePlaceholder: 'যেমন: ক্ষুদ্র ব্যবসা ঋণ বিতরণ (সাপ্তাহিক কিস্তি)',
      accountCategoryLabel: 'সদস্যের ধরন / গ্রুপ',
      accountCategoryAllLabel: 'সকল সদস্যের ধরন',
      accountCategoryOptions: {
        regular: 'নিয়মিত সাপ্তাহিক সদস্য',
        vip: 'বিশেষ / স্থায়ী সদস্য',
        retail: 'দৈনিক ক্ষুদ্র ঋণ সদস্য',
        wholesale: 'মাসিক ডিপিএস / উদ্যোক্তা সদস্য',
      },
      creditLimitLabel: 'সর্বোচ্চ ঋণের সীমা (Loan Limit)',
      creditLimitUsageLabel: 'ঋণ সীমা ব্যবহার',
      creditLimitShortLabel: 'ঋণের সীমা',
    },
    features: {
      hasExpiryAndBatch: false,
      hasWarrantyAndModel: false,
      isNgoSomity: true,
      isDealer: false,
      isGarmentsWorker: false,
      isShoppingMall: false,
    },
  },
  {
    id: 'dealer',
    labelBn: 'ডিলার ও পাইকারি ব্যবসা',
    shortBadgeBn: 'ডিলার / হোলসেল',
    subtitleBn: 'রিটেইলার ও পার্টি খাতা, কার্টুন/বস্তা স্টক ও চালান মেমো',
    highlightsBn: ['পার্টি ও রিটেইলার খাতা', 'কার্টুন/ডজন/বস্তা হিসাব', 'SR ও মার্কেট বকেয়া ট্র্যাকিং'],
    iconKey: 'truck',
    badgeClasses: 'bg-purple-50 text-purple-800 border-purple-200',
    darkCardClasses: 'border-purple-400/60 bg-purple-500/15 text-purple-300',
    terms: {
      orgNameLabel: 'ডিলার / এজেন্সির নাম',
      orgNamePlaceholder: 'যেমন: মেসার্স রহমান ডিস্ট্রিবিউশন',
      ownerLabel: 'ডিলার / স্বত্বাধিকারী',
      customerSingular: 'পার্টি / রিটেইলার',
      customerPlural: 'পার্টি ও রিটেইলার',
      addCustomerBtn: '+ নতুন পার্টি',
      walkInName: 'ক্যাশ পার্টি',
      dueLabel: 'মোট মার্কেট বাকি',
      dueSubLabel: 'পার্টি পাওনা',
      collectedLabel: 'পার্টি আদায়',
      totalAccountsLabel: 'মোট পার্টি',
      saleActionTitle: '৳ চালান দিলাম',
      saleActionSub: '(পাইকারি বাকি)',
      paymentActionTitle: '৳ কালেকশন পেলাম',
      paymentActionSub: '(পার্টি জমা / চেক)',
      dueItemLabel: 'বাকি আছে',
      paidItemLabel: 'ক্লিয়ার পার্টি',
      navCustomers: 'পার্টি খাতা',
      navPos: 'চালান ও বিল',
      navInventory: 'পাইকারি স্টক',
      posHeaderTitle: 'ডিলার চালান ও হোলসেল বিল',
      posHeaderSubtitle: 'রিটেইলার ও পার্টির জন্য পাইকারি চালান তৈরি করুন',
      posActionBtn: 'চালান তৈরি',
      inventoryHeaderTitle: 'পাইকারি গোডাউন ও পণ্য স্টক',
      addItemBtn: '+ নতুন মাল',
      itemLabel: 'মালামাল',
      serviceDueTitle: 'পার্টি বাকি খাতা',
      servicePosTitle: 'হোলসেল চালান',
      serviceCustomerListTitle: 'পার্টি তালিকা',
      serviceStockTitle: 'গোডাউন স্টক',
      serviceReportTitle: 'ডিলার স্টক রিপোর্ট',
      defaultCategory: 'হোলসেল ফুড ও বেভারেজ',
      defaultUnit: 'কার্টুন',
      defaultUnits: ['কার্টুন', 'বস্তা', 'ডজন', 'কেস', 'প্যাকেট', 'কেজি', 'লিটার'],
      defaultProductCategories: [
        'হোলসেল ফুড ও বেভারেজ',
        'চাল, আটা ও ডাল (বস্তা)',
        'ভোজ্যতেল ও ডালডা',
        'টয়লেট্রিজ ও ডিটারজেন্ট',
        'সিমেন্ট ও নির্মাণ সামগ্রী',
        'সার ও কীটনাশক',
        'অন্যান্য হোলসেল',
      ],
      defaultCreditLimit: 50000,
      sampleItemPlaceholder: 'যেমন: সয়াবিন তেল ৫ লিটার (কার্টুন)',
      sampleTxSalePlaceholder: 'যেমন: তেল ১০ কার্টুন, চিনি ৫ বস্তা (চালান)',
      accountCategoryLabel: 'পার্টি / রিটেইলারের ধরন',
      accountCategoryAllLabel: 'সকল পার্টি ধরন',
      accountCategoryOptions: {
        regular: 'নিয়মিত রিটেইলার',
        vip: 'বিশেষ / ভিআইপি পার্টি',
        retail: 'খুচরা দোকানদার',
        wholesale: 'সাব-ডিলার / পাইকারি পার্টি',
      },
      creditLimitLabel: 'সর্বোচ্চ পার্টি বাকি সীমা (Credit Limit)',
      creditLimitUsageLabel: 'পার্টি সীমা ব্যবহার',
      creditLimitShortLabel: 'পার্টি লিমিট',
    },
    features: {
      hasExpiryAndBatch: false,
      hasWarrantyAndModel: false,
      isNgoSomity: false,
      isDealer: true,
      isGarmentsWorker: false,
      isShoppingMall: false,
    },
  },
  {
    id: 'garments_worker',
    labelBn: 'গার্মেন্টস শ্রমিক (ওভারটাইম ও হাজিরা)',
    shortBadgeBn: 'ওভারটাইম ও হাজিরা',
    subtitleBn: 'দৈনিক হাজিরা, ওভারটাইম (OT) ঘণ্টা, টিফিন/নাইট বিল ও স্বয়ংক্রিয় বেতন হিসাব',
    highlightsBn: ['দৈনিক ওভারটাইম ও হাজিরা', 'স্বয়ংক্রিয় বেসিক ও OT রেট', 'মাসিক ক্যালেন্ডার ও বেতন স্লিপ'],
    iconKey: 'clock',
    badgeClasses: 'bg-rose-50 text-rose-800 border-rose-200',
    darkCardClasses: 'border-rose-400/60 bg-rose-500/15 text-rose-300',
    terms: {
      orgNameLabel: 'আপনার ওভারটাইম খাতার নাম (ঐচ্ছিক)',
      orgNamePlaceholder: 'যেমন: আমার ওভারটাইম খাতা (চাইলে কর্মস্থল লিখতে পারেন)',
      ownerLabel: 'আপনার পূর্ণ নাম (কর্মী)',
      customerSingular: 'দিন',
      customerPlural: 'হাজিরা রেকর্ড',
      addCustomerBtn: '+ আজকের হাজিরা',
      walkInName: 'কর্মী',
      dueLabel: 'মোট অগ্রিম কর্তন',
      dueSubLabel: 'অগ্রিম ও ছুটি কর্তন',
      collectedLabel: 'সম্ভাব্য মোট বেতন',
      totalAccountsLabel: 'মোট উপস্থিত দিন',
      saleActionTitle: 'অগ্রিম / কর্তন',
      saleActionSub: '(অগ্রিম টাকা)',
      paymentActionTitle: 'ওভারটাইম যোগ',
      paymentActionSub: '(দৈনিক হাজিরা ও OT)',
      dueItemLabel: 'অনুপস্থিত',
      paidItemLabel: 'উপস্থিত',
      navCustomers: 'মাসের খাতা',
      navPos: 'মাসের খাতা',
      navInventory: 'বেতন ঠিক',
      posHeaderTitle: 'দৈনিক হাজিরা ও ওভারটাইম খাতা',
      posHeaderSubtitle: 'তারিখ অনুযায়ী উপস্থিতি ও ওভারটাইম ঘণ্টা লিখুন',
      posActionBtn: 'হাজিরা লিখুন',
      inventoryHeaderTitle: 'বেতন কাঠামো ও ওভারটাইম রেট সেটআপ',
      addItemBtn: 'সেভ করুন',
      itemLabel: 'হিসাব',
      serviceDueTitle: 'হাজিরা খাতা',
      servicePosTitle: 'দৈনিক ওভারটাইম',
      serviceCustomerListTitle: 'মাসিক ক্যালেন্ডার',
      serviceStockTitle: 'বেতন সেটআপ',
      serviceReportTitle: 'বেতন স্লিপ',
      defaultCategory: 'ওভারটাইম',
      defaultUnit: 'ঘণ্টা',
      defaultUnits: ['ঘণ্টা', 'দিন'],
      defaultProductCategories: ['উপস্থিত', 'ওভারটাইম', 'নাইট বিল', 'টিফিন বিল'],
      defaultCreditLimit: 0,
      sampleItemPlaceholder: 'যেমন: ২ ঘণ্টা ওভারটাইম',
      sampleTxSalePlaceholder: 'যেমন: ২ ঘণ্টা OT + টিফিন বিল',
      accountCategoryLabel: 'হাজিরার ধরন',
      accountCategoryAllLabel: 'সকল ধরন',
      accountCategoryOptions: {
        regular: 'উপস্থিত',
        vip: 'ছুটির দিনে ডিউটি',
        retail: 'সবেতন ছুটি',
        wholesale: 'অনুপস্থিত',
      },
      creditLimitLabel: 'অগ্রিম সীমা',
      creditLimitUsageLabel: 'অগ্রিম',
      creditLimitShortLabel: 'অগ্রিম',
    },
    features: {
      hasExpiryAndBatch: false,
      hasWarrantyAndModel: false,
      isNgoSomity: false,
      isDealer: false,
      isGarmentsWorker: true,
      isShoppingMall: false,
    },
  },
  {
    id: 'shopping_mall',
    labelBn: 'শপিং মল ও সুপারশপ',
    shortBadgeBn: 'শপিং মল POS',
    subtitleBn: 'মাল্টি-কাউন্টার POS, বারকোড প্রাইস-ট্যাগ, সাইজ/ব্র্যান্ড/র‍্যাক স্টক ও VAT বিলিং',
    highlightsBn: ['কাউন্টার POS ও বিল হোল্ড', 'বারকোড প্রাইস-ট্যাগ ও ভ্যাট', 'লয়ালটি পয়েন্ট ও রিটার্ন/এক্সচেঞ্জ'],
    iconKey: 'shopping_bag',
    badgeClasses: 'bg-sky-50 text-sky-800 border-sky-200',
    darkCardClasses: 'border-sky-400/60 bg-sky-500/15 text-sky-300',
    terms: {
      orgNameLabel: 'শপিং মল / সুপারশপের নাম',
      orgNamePlaceholder: 'যেমন: স্বপ্ন স্টাইল মল / সিটি সুপার শপ',
      ownerLabel: 'ব্যবস্থাপক / স্বত্বাধিকারী',
      customerSingular: 'ক্রেতা / মেম্বার',
      customerPlural: 'ক্রেতা ও মেম্বার',
      addCustomerBtn: '+ নতুন মেম্বার',
      walkInName: 'ওয়াক-ইন কাস্টমার',
      dueLabel: 'মোট বকেয়া',
      dueSubLabel: 'মেম্বার ক্রেডিট বকেয়া',
      collectedLabel: 'মোট কালেকশন',
      totalAccountsLabel: 'মোট মেম্বার খাতা',
      saleActionTitle: '৳ বিল / বিক্রি',
      saleActionSub: '(কাউন্টার বিক্রয়)',
      paymentActionTitle: '৳ বকেয়া জমা',
      paymentActionSub: '(ক্রেতা পরিশোধ)',
      dueItemLabel: 'বকেয়া আছে',
      paidItemLabel: 'পরিশোধিত',
      navCustomers: 'মেম্বার খাতা',
      navPos: 'মল POS',
      navInventory: 'ক্যাটালগ ও ট্যাগ',
      posHeaderTitle: 'শপিং মল মাল্টি-কাউন্টার POS',
      posHeaderSubtitle: 'বারকোড স্ক্যান, বিল হোল্ড, ভ্যাট ও কার্ড/ক্যাশ পেমেন্ট',
      posActionBtn: 'কাউন্টার POS',
      inventoryHeaderTitle: 'প্রোডাক্ট ক্যাটালগ, ভ্যারিয়েন্ট ও প্রাইস-ট্যাগ',
      addItemBtn: '+ নতুন প্রোডাক্ট',
      itemLabel: 'প্রোডাক্ট',
      serviceDueTitle: 'মেম্বার ও বকেয়া',
      servicePosTitle: 'কাউন্টার POS',
      serviceCustomerListTitle: 'মেম্বার ও লয়ালটি',
      serviceStockTitle: 'প্রোডাক্ট ক্যাটালগ',
      serviceReportTitle: 'প্রাইস-ট্যাগ প্রিন্ট',
      defaultCategory: 'মেনস ওয়্যার',
      defaultUnit: 'পিস',
      defaultUnits: ['পিস', 'জোড়া', 'সেট', 'বক্স', 'প্যাকেট', 'কেজি', 'লিটার', 'বোতল'],
      defaultProductCategories: [
        'মেনস ওয়্যার',
        'উইমেনস ফ্যাশন',
        'কিডস কালেকশন',
        'ফুটওয়্যার ও জুতা',
        'কসমেটিক্স ও বিউটি',
        'ব্যাগ ও অ্যাক্সেসরিজ',
        'ইলেকট্রনিক্স ও গ্যাজেট',
        'হোম ও কিচেন',
        'সুপারশপ গ্রোসারি',
      ],
      defaultCreditLimit: 15000,
      sampleItemPlaceholder: 'যেমন: Slim Fit Polo T-Shirt / Face Wash',
      sampleTxSalePlaceholder: 'যেমন: শার্ট ২ পিস, জুতা ১ জোড়া (Counter-01)',
      accountCategoryLabel: 'মেম্বার / ক্রেতা শ্রেণি',
      accountCategoryAllLabel: 'সকল মেম্বার শ্রেণি',
      accountCategoryOptions: {
        regular: 'নিয়মিত কাস্টমার',
        vip: 'গোল্ড / VIP মেম্বার',
        retail: 'খুচরা ক্রেতা',
        wholesale: 'কর্পোরেট / বাল্ক ক্রেতা',
      },
      creditLimitLabel: 'সর্বোচ্চ ক্রেডিট সীমা',
      creditLimitUsageLabel: 'ক্রেডিট ব্যবহার',
      creditLimitShortLabel: 'ক্রেডিট লিমিট',
    },
    features: {
      hasExpiryAndBatch: false,
      hasWarrantyAndModel: false,
      isNgoSomity: false,
      isDealer: false,
      isGarmentsWorker: false,
      isShoppingMall: true,
    },
  },
];

export function normalizeBusinessCategory(raw?: string | null): BusinessCategoryId {
  if (!raw) return 'grocery';
  const v = String(raw).trim().toLowerCase();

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

export const DEFAULT_CATEGORY_MODULES: CategoryModuleFlags = {
  customers: true,
  pos: true,
  inventory: true,
  cashbook: true,
  suppliers: true,
  smsTagada: true,
  somityPassbook: true,
  somityLoanCalc: true,
  somitySavingsDpsFdr: true,
  somityFieldOfficers: true,
  garmentsCalendar: true,
  garmentsSalarySetup: true,
  mallHoldBills: true,
  mallBarcodeTags: true,
  mallLoyaltyVat: true,
  mallMultiCounter: true,
};

export const DEFAULT_PLATFORM_CONFIG: PlatformControlConfig = {
  id: 'system_platform_config',
  configVersion: 1,
  maintenanceMode: false,
  maintenanceTitle: 'সিস্টেম আপডেট ও মেইনটেন্যান্স চলছে',
  maintenanceMessage:
    'উন্নত সেবার লক্ষ্যে সফটওয়্যারটির রক্ষণাবেক্ষণ কাজ চলছে। অনুগ্রহ করে কিছুক্ষণ পর পুনরায় চেষ্টা করুন।',
  registrationEnabled: true,
  notifySuperAdminOnSignup: true,
  sendWelcomeMessageOnSignup: true,
  globalFeatures: {
    posEnabled: true,
    inventoryEnabled: true,
    cashbookEnabled: true,
    suppliersEnabled: true,
    smsTagadaEnabled: true,
    supportChatEnabled: true,
    backupEnabled: true,
  },
  categories: {
    grocery: {
      id: 'grocery',
      isEnabled: true,
      allowSignup: true,
      labelBn: BUSINESS_CATEGORIES[0].labelBn,
      shortBadgeBn: BUSINESS_CATEGORIES[0].shortBadgeBn,
      subtitleBn: BUSINESS_CATEGORIES[0].subtitleBn,
      highlightsBn: [...BUSINESS_CATEGORIES[0].highlightsBn],
      defaultCreditLimit: BUSINESS_CATEGORIES[0].terms.defaultCreditLimit,
      customNotice: '',
      modules: { ...DEFAULT_CATEGORY_MODULES },
      customOptions: [],
    },
    pharmacy: {
      id: 'pharmacy',
      isEnabled: true,
      allowSignup: true,
      labelBn: BUSINESS_CATEGORIES[1].labelBn,
      shortBadgeBn: BUSINESS_CATEGORIES[1].shortBadgeBn,
      subtitleBn: BUSINESS_CATEGORIES[1].subtitleBn,
      highlightsBn: [...BUSINESS_CATEGORIES[1].highlightsBn],
      defaultCreditLimit: BUSINESS_CATEGORIES[1].terms.defaultCreditLimit,
      customNotice: '',
      modules: { ...DEFAULT_CATEGORY_MODULES },
      customOptions: [],
    },
    hardware: {
      id: 'hardware',
      isEnabled: true,
      allowSignup: true,
      labelBn: BUSINESS_CATEGORIES[2].labelBn,
      shortBadgeBn: BUSINESS_CATEGORIES[2].shortBadgeBn,
      subtitleBn: BUSINESS_CATEGORIES[2].subtitleBn,
      highlightsBn: [...BUSINESS_CATEGORIES[2].highlightsBn],
      defaultCreditLimit: BUSINESS_CATEGORIES[2].terms.defaultCreditLimit,
      customNotice: '',
      modules: { ...DEFAULT_CATEGORY_MODULES },
      customOptions: [],
    },
    ngo_somity: {
      id: 'ngo_somity',
      isEnabled: true,
      allowSignup: true,
      labelBn: BUSINESS_CATEGORIES[3].labelBn,
      shortBadgeBn: BUSINESS_CATEGORIES[3].shortBadgeBn,
      subtitleBn: BUSINESS_CATEGORIES[3].subtitleBn,
      highlightsBn: [...BUSINESS_CATEGORIES[3].highlightsBn],
      defaultCreditLimit: BUSINESS_CATEGORIES[3].terms.defaultCreditLimit,
      customNotice: '',
      modules: { ...DEFAULT_CATEGORY_MODULES },
      customOptions: [],
    },
    dealer: {
      id: 'dealer',
      isEnabled: true,
      allowSignup: true,
      labelBn: BUSINESS_CATEGORIES[4].labelBn,
      shortBadgeBn: BUSINESS_CATEGORIES[4].shortBadgeBn,
      subtitleBn: BUSINESS_CATEGORIES[4].subtitleBn,
      highlightsBn: [...BUSINESS_CATEGORIES[4].highlightsBn],
      defaultCreditLimit: BUSINESS_CATEGORIES[4].terms.defaultCreditLimit,
      customNotice: '',
      modules: { ...DEFAULT_CATEGORY_MODULES },
      customOptions: [],
    },
    garments_worker: {
      id: 'garments_worker',
      isEnabled: true,
      allowSignup: true,
      labelBn: BUSINESS_CATEGORIES[5].labelBn,
      shortBadgeBn: BUSINESS_CATEGORIES[5].shortBadgeBn,
      subtitleBn: BUSINESS_CATEGORIES[5].subtitleBn,
      highlightsBn: [...BUSINESS_CATEGORIES[5].highlightsBn],
      defaultCreditLimit: BUSINESS_CATEGORIES[5].terms.defaultCreditLimit,
      customNotice: '',
      modules: {
        ...DEFAULT_CATEGORY_MODULES,
        customers: false,
        suppliers: false,
        smsTagada: false,
        somityPassbook: false,
        somityLoanCalc: false,
        somitySavingsDpsFdr: false,
        somityFieldOfficers: false,
      },
      customOptions: [],
    },
    shopping_mall: {
      id: 'shopping_mall',
      isEnabled: true,
      allowSignup: true,
      labelBn: BUSINESS_CATEGORIES[6].labelBn,
      shortBadgeBn: BUSINESS_CATEGORIES[6].shortBadgeBn,
      subtitleBn: BUSINESS_CATEGORIES[6].subtitleBn,
      highlightsBn: [...BUSINESS_CATEGORIES[6].highlightsBn],
      defaultCreditLimit: BUSINESS_CATEGORIES[6].terms.defaultCreditLimit,
      customNotice: '',
      modules: { ...DEFAULT_CATEGORY_MODULES },
      customOptions: [],
    },
  },
  updatedAt: 0,
};

const PLATFORM_CONFIG_CACHE_KEY = 'twing_platform_control_config_v1';

export function mergePlatformConfigClient(raw?: Partial<PlatformControlConfig> | null): PlatformControlConfig {
  const base = DEFAULT_PLATFORM_CONFIG;
  if (!raw || typeof raw !== 'object') return base;
  const mergedCategories = { ...base.categories };
  const rawCats = raw.categories || ({} as any);
  (Object.keys(base.categories) as BusinessCategoryId[]).forEach((catId) => {
    const defCat = base.categories[catId];
    const over = rawCats[catId];
    if (over && typeof over === 'object') {
      mergedCategories[catId] = {
        ...defCat,
        ...over,
        id: catId,
        isEnabled: over.isEnabled !== undefined ? Boolean(over.isEnabled) : defCat.isEnabled,
        allowSignup: over.allowSignup !== undefined ? Boolean(over.allowSignup) : defCat.allowSignup,
        labelBn: typeof over.labelBn === 'string' && over.labelBn.trim() ? over.labelBn.trim() : defCat.labelBn,
        shortBadgeBn:
          typeof over.shortBadgeBn === 'string' && over.shortBadgeBn.trim()
            ? over.shortBadgeBn.trim()
            : defCat.shortBadgeBn,
        subtitleBn:
          typeof over.subtitleBn === 'string' && over.subtitleBn.trim() ? over.subtitleBn.trim() : defCat.subtitleBn,
        highlightsBn: Array.isArray(over.highlightsBn)
          ? over.highlightsBn.map((h: any) => String(h || '').trim()).filter(Boolean)
          : defCat.highlightsBn,
        defaultCreditLimit:
          over.defaultCreditLimit !== undefined && !isNaN(Number(over.defaultCreditLimit))
            ? Math.max(0, Number(over.defaultCreditLimit))
            : defCat.defaultCreditLimit,
        customNotice: typeof over.customNotice === 'string' ? over.customNotice : '',
        modules: {
          ...defCat.modules,
          ...(over.modules && typeof over.modules === 'object' ? over.modules : {}),
        },
        customOptions: Array.isArray(over.customOptions)
          ? over.customOptions.filter((o: any) => o && typeof o.title === 'string' && o.title.trim())
          : defCat.customOptions,
      };
    }
  });

  return {
    id: 'system_platform_config',
    configVersion: Math.max(1, Number(raw.configVersion || base.configVersion)),
    maintenanceMode: Boolean(raw.maintenanceMode),
    maintenanceTitle:
      typeof raw.maintenanceTitle === 'string' && raw.maintenanceTitle.trim()
        ? raw.maintenanceTitle.trim()
        : base.maintenanceTitle,
    maintenanceMessage:
      typeof raw.maintenanceMessage === 'string' && raw.maintenanceMessage.trim()
        ? raw.maintenanceMessage.trim()
        : base.maintenanceMessage,
    registrationEnabled: raw.registrationEnabled !== false,
    notifySuperAdminOnSignup: raw.notifySuperAdminOnSignup !== false,
    sendWelcomeMessageOnSignup: raw.sendWelcomeMessageOnSignup !== false,
    globalFeatures: {
      ...base.globalFeatures,
      ...(raw.globalFeatures && typeof raw.globalFeatures === 'object' ? raw.globalFeatures : {}),
    },
    categories: mergedCategories,
    updatedAt: Number(raw.updatedAt || Date.now()),
    updatedBy: raw.updatedBy,
  };
}

let activePlatformConfig: PlatformControlConfig = (() => {
  try {
    const cached = safeStorage.getItem(PLATFORM_CONFIG_CACHE_KEY);
    if (cached) return mergePlatformConfigClient(JSON.parse(cached));
  } catch {
    // ignore cache parse errors
  }
  return DEFAULT_PLATFORM_CONFIG;
})();

const platformListeners = new Set<(cfg: PlatformControlConfig) => void>();

export function getActivePlatformConfig(): PlatformControlConfig {
  return activePlatformConfig;
}

export function setActivePlatformConfig(cfg: Partial<PlatformControlConfig> | null | undefined): PlatformControlConfig {
  activePlatformConfig = mergePlatformConfigClient(cfg);
  try {
    safeStorage.setItem(PLATFORM_CONFIG_CACHE_KEY, JSON.stringify(activePlatformConfig));
  } catch {
    // ignore storage errors
  }
  platformListeners.forEach((cb) => {
    try {
      cb(activePlatformConfig);
    } catch {
      // ignore listener errors
    }
  });
  return activePlatformConfig;
}

export function subscribeActivePlatformConfig(cb: (cfg: PlatformControlConfig) => void): () => void {
  platformListeners.add(cb);
  return () => {
    platformListeners.delete(cb);
  };
}

export function mergeCategoryWithDynamicConfig(
  cat: BusinessCategoryConfig,
  overrideConfig?: PlatformControlConfig
): BusinessCategoryConfig {
  const cfg = overrideConfig || activePlatformConfig;
  const dyn = cfg?.categories?.[cat.id];
  if (!dyn) return cat;
  return {
    ...cat,
    labelBn: dyn.labelBn || cat.labelBn,
    shortBadgeBn: dyn.shortBadgeBn || cat.shortBadgeBn,
    subtitleBn: dyn.subtitleBn || cat.subtitleBn,
    highlightsBn: dyn.highlightsBn?.length ? dyn.highlightsBn : cat.highlightsBn,
    terms: {
      ...cat.terms,
      defaultCreditLimit:
        dyn.defaultCreditLimit !== undefined && !isNaN(Number(dyn.defaultCreditLimit))
          ? Number(dyn.defaultCreditLimit)
          : cat.terms.defaultCreditLimit,
    },
  };
}

export function getBusinessCategoriesList(overrideConfig?: PlatformControlConfig): BusinessCategoryConfig[] {
  const cfg = overrideConfig || activePlatformConfig;
  return BUSINESS_CATEGORIES.map((cat) => mergeCategoryWithDynamicConfig(cat, cfg));
}

export function getCategoryDynamicConfig(
  raw?: string | null,
  overrideConfig?: PlatformControlConfig
): CategoryDynamicConfig {
  const id = normalizeBusinessCategory(raw);
  const cfg = overrideConfig || activePlatformConfig;
  return cfg?.categories?.[id] || DEFAULT_PLATFORM_CONFIG.categories[id];
}

export function isGlobalFeatureEnabled(
  featureKey:
    | 'pos'
    | 'inventory'
    | 'cashbook'
    | 'suppliers'
    | 'smsTagada'
    | 'supportChat'
    | 'backup'
    | 'customers',
  rawBizType?: string | null,
  overrideConfig?: PlatformControlConfig
): boolean {
  const cfg = overrideConfig || activePlatformConfig;
  const dyn = getCategoryDynamicConfig(rawBizType, cfg);
  switch (featureKey) {
    case 'customers':
      return dyn.modules.customers !== false;
    case 'pos':
      return cfg.globalFeatures.posEnabled !== false && dyn.modules.pos !== false;
    case 'inventory':
      return cfg.globalFeatures.inventoryEnabled !== false && dyn.modules.inventory !== false;
    case 'cashbook':
      return cfg.globalFeatures.cashbookEnabled !== false && dyn.modules.cashbook !== false;
    case 'suppliers':
      return cfg.globalFeatures.suppliersEnabled !== false && dyn.modules.suppliers !== false;
    case 'smsTagada':
      return cfg.globalFeatures.smsTagadaEnabled !== false && dyn.modules.smsTagada !== false;
    case 'supportChat':
      return cfg.globalFeatures.supportChatEnabled !== false;
    case 'backup':
      return cfg.globalFeatures.backupEnabled !== false;
    default:
      return true;
  }
}

export function getBusinessProfile(
  raw?: string | null,
  overrideConfig?: PlatformControlConfig
): BusinessCategoryConfig {
  const id = normalizeBusinessCategory(raw);
  const base = BUSINESS_CATEGORIES.find((b) => b.id === id) || BUSINESS_CATEGORIES[0];
  return mergeCategoryWithDynamicConfig(base, overrideConfig);
}

export function getExpiryStatus(expiryDate?: string): {
  status: 'none' | 'expired' | 'expiring_soon' | 'ok';
  daysLeft: number | null;
  label: string;
} {
  if (!expiryDate) return { status: 'none', daysLeft: null, label: '' };
  const target = new Date(expiryDate + 'T23:59:59');
  if (isNaN(target.getTime())) return { status: 'none', daysLeft: null, label: '' };
  const diffDays = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { status: 'expired', daysLeft: diffDays, label: 'মেয়াদোত্তীর্ণ!' };
  }
  if (diffDays <= 30) {
    return { status: 'expiring_soon', daysLeft: diffDays, label: `${diffDays} দিনে মেয়াদ শেষ` };
  }
  return { status: 'ok', daysLeft: diffDays, label: expiryDate };
}
