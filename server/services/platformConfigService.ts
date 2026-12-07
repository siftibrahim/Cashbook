import { BusinessCategoryId } from '../../src/types';
import { getSystemConfig, setSystemConfig } from '../db';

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

const DEFAULT_MODULES: CategoryModuleFlags = {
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
      labelBn: 'মুদি ও সাধারণ দোকান',
      shortBadgeBn: 'মুদি ও জেনারেল',
      subtitleBn: 'দৈনন্দিন খুচরা বিক্রি, বাকি খাতা ও পণ্য স্টক হিসাব',
      highlightsBn: ['বাকি খাতা ও তাগাদা', 'দ্রুত ক্যাশ মেমো (POS)', 'কেজি/লিটার/পিস স্টক'],
      defaultCreditLimit: 10000,
      customNotice: '',
      modules: { ...DEFAULT_MODULES },
      customOptions: [],
    },
    pharmacy: {
      id: 'pharmacy',
      isEnabled: true,
      allowSignup: true,
      labelBn: 'ফার্মেসি ও ঔষধ',
      shortBadgeBn: 'ফার্মেসি',
      subtitleBn: 'ব্যাচ ও মেয়াদ (Expiry) ট্র্যাকিং, জেনেরিক নাম ও দ্রুত বিল',
      highlightsBn: ['মেয়াদ ও ব্যাচ সতর্কতা', 'ওষুধের স্টক হিসাব', 'পাতা/বক্স ইউনিট'],
      defaultCreditLimit: 15000,
      customNotice: '',
      modules: { ...DEFAULT_MODULES },
      customOptions: [],
    },
    hardware: {
      id: 'hardware',
      isEnabled: true,
      allowSignup: true,
      labelBn: 'হার্ডওয়্যার ও ইলেকট্রনিক্স',
      shortBadgeBn: 'হার্ডওয়্যার',
      subtitleBn: 'ওয়ারেন্টি, ব্র্যান্ড/মডেল, ফিট/গজ ও পাইকারি-খুচরা হিসাব',
      highlightsBn: ['ওয়ারেন্টি ও মডেল ট্র্যাকিং', 'পাইকারি ও খুচরা রেট', 'কন্ট্রাক্টর বাকি খাতা'],
      defaultCreditLimit: 50000,
      customNotice: '',
      modules: { ...DEFAULT_MODULES },
      customOptions: [],
    },
    ngo_somity: {
      id: 'ngo_somity',
      isEnabled: true,
      allowSignup: true,
      labelBn: 'এনজিও ও সমিতি',
      shortBadgeBn: 'এনজিও ও সমিতি',
      subtitleBn: 'সদস্য খাতা, ঋণ/কিস্তি, সঞ্চয়, ডিপিএস, এফডিআর ও মাঠকর্মী কন্ট্রোল',
      highlightsBn: [
        'কিস্তি ও ঋণ ক্যালকুলেটর',
        'সঞ্চয়, ডিপিএস ও এফডিআর',
        'মাঠকর্মী লাইভ মনিটরিং',
      ],
      defaultCreditLimit: 50000,
      customNotice: '',
      modules: { ...DEFAULT_MODULES },
      customOptions: [],
    },
    dealer: {
      id: 'dealer',
      isEnabled: true,
      allowSignup: true,
      labelBn: 'ডিলার ও পাইকারি',
      shortBadgeBn: 'ডিলার ও পাইকারি',
      subtitleBn: 'পার্টি/দোকান খাতা, এসআর ভিত্তিক অর্ডার ও কার্টন-ডজন স্টক',
      highlightsBn: ['পার্টি ও ডিলার লেজার', 'এসআর (SR) ট্র্যাকিং', 'কার্টন/বস্তা/ডজন চালান'],
      defaultCreditLimit: 100000,
      customNotice: '',
      modules: { ...DEFAULT_MODULES },
      customOptions: [],
    },
    garments_worker: {
      id: 'garments_worker',
      isEnabled: true,
      allowSignup: true,
      labelBn: 'গার্মেন্টস শ্রমিক (My Overtime)',
      shortBadgeBn: 'My Overtime',
      subtitleBn: 'দৈনিক হাজিরা, ওভারটাইম (OT), নাইট/টিফিন বিল ও অটো বেতন শিট',
      highlightsBn: ['অটো ওভারটাইম ক্যালকুলেশন', 'মাসিক হাজিরা ক্যালেন্ডার', 'অটো বেতন স্লিপ (Pay Slip)'],
      defaultCreditLimit: 0,
      customNotice: '',
      modules: {
        ...DEFAULT_MODULES,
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
      labelBn: 'শপিং মল ও সুপারশপ',
      shortBadgeBn: 'শপিং মল POS',
      subtitleBn: 'মাল্টি-কাউন্টার POS, বারকোড প্রাইস-ট্যাগ, সাইজ/ব্র্যান্ড/র‍্যাক স্টক ও VAT বিলিং',
      highlightsBn: ['কাউন্টার POS ও বিল হোল্ড', 'বারকোড প্রাইস-ট্যাগ ও ভ্যাট', 'লয়ালটি পয়েন্ট ও রিটার্ন/এক্সচেঞ্জ'],
      defaultCreditLimit: 15000,
      customNotice: '',
      modules: { ...DEFAULT_MODULES },
      customOptions: [],
    },
  },
  updatedAt: Date.now(),
};

export function mergePlatformConfig(raw?: Partial<PlatformControlConfig> | null): PlatformControlConfig {
  const base = DEFAULT_PLATFORM_CONFIG;
  if (!raw || typeof raw !== 'object') {
    return base;
  }

  const mergedCategories = { ...base.categories };
  const rawCategories = raw.categories || ({} as any);
  (Object.keys(base.categories) as BusinessCategoryId[]).forEach((catId) => {
    const defCat = base.categories[catId];
    const over = rawCategories[catId];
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
          typeof over.subtitleBn === 'string' && over.subtitleBn.trim()
            ? over.subtitleBn.trim()
            : defCat.subtitleBn,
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
          ? over.customOptions
              .filter((o: any) => o && typeof o.title === 'string' && o.title.trim())
              .map((o: any, idx: number) => ({
                id: String(o.id || `opt_${catId}_${idx}`),
                title: String(o.title).trim(),
                description: String(o.description || '').trim(),
                badge: o.badge ? String(o.badge).trim() : '',
                actionType: o.actionType || 'info',
                actionUrl: o.actionUrl ? String(o.actionUrl).trim() : '',
                isEnabled: o.isEnabled !== false,
              }))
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
    updatedBy: raw.updatedBy || undefined,
  };
}

export async function getPlatformConfig(): Promise<PlatformControlConfig> {
  try {
    const stored = await getSystemConfig<Partial<PlatformControlConfig>>('system_platform_config');
    return mergePlatformConfig(stored);
  } catch {
    return DEFAULT_PLATFORM_CONFIG;
  }
}

export async function savePlatformConfig(
  incoming: Partial<PlatformControlConfig>,
  updatedBy?: string
): Promise<PlatformControlConfig> {
  const current = await getPlatformConfig();
  const merged = mergePlatformConfig({
    ...current,
    ...incoming,
    configVersion: (Number(incoming.configVersion || current.configVersion || 1) || 1) + 1,
    updatedAt: Date.now(),
    updatedBy: updatedBy || current.updatedBy,
  });
  await setSystemConfig('system_platform_config', merged, updatedBy || 'super_admin');
  return merged;
}
