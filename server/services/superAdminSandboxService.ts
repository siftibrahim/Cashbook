import { FieldValue } from 'firebase-admin/firestore';
import { COLLECTIONS, col, docToObject, stripSensitiveUserFields } from '../db';

export type SandboxCategoryId =
  | 'grocery'
  | 'pharmacy'
  | 'hardware'
  | 'ngo_somity'
  | 'dealer'
  | 'garments_worker'
  | 'shopping_mall';

export interface CategorySandboxDefinition {
  categoryId: SandboxCategoryId;
  userId: string;
  labelBn: string;
  subtitleBn: string;
  shopName: string;
  address: string;
  accentColor: string;
}

export const CATEGORY_SANDBOX_DEFS: CategorySandboxDefinition[] = [
  {
    categoryId: 'grocery',
    userId: 'sa_cat_grocery',
    labelBn: 'সাধারণ ও মুদি দোকান',
    subtitleBn: 'বাকি খাতা, কাস্টমার ও দ্রুত বিক্রি',
    shopName: 'ডেভ টেস্ট — মুদি ও সাধারণ দোকান',
    address: 'সুপার অ্যাডমিন ইন্টারনাল ল্যাব',
    accentColor: 'emerald',
  },
  {
    categoryId: 'pharmacy',
    userId: 'sa_cat_pharmacy',
    labelBn: 'ফার্মেসি ও মেডিকেল',
    subtitleBn: 'ব্যাচ, মেয়াদোত্তীর্ণ ও পাতা/বক্স হিসাব',
    shopName: 'ডেভ টেস্ট — ফার্মেসি ও মেডিকেল',
    address: 'সুপার অ্যাডমিন ইন্টারনাল ল্যাব',
    accentColor: 'cyan',
  },
  {
    categoryId: 'hardware',
    userId: 'sa_cat_hardware',
    labelBn: 'হার্ডওয়্যার, মোবাইল ও সার্ভিসিং',
    subtitleBn: 'ওয়ারেন্টি, IMEI ও সার্ভিসিং মেমো',
    shopName: 'ডেভ টেস্ট — হার্ডওয়্যার ও সার্ভিসিং',
    address: 'সুপার অ্যাডমিন ইন্টারনাল ল্যাব',
    accentColor: 'amber',
  },
  {
    categoryId: 'ngo_somity',
    userId: 'sa_cat_ngo_somity',
    labelBn: 'সমিতি, এনজিও ও ক্ষুদ্রঋণ',
    subtitleBn: 'কিস্তি, সঞ্চয়, DPS, FDR ও মাঠকর্মী',
    shopName: 'ডেভ টেস্ট — সমিতি ও ক্ষুদ্রঋণ',
    address: 'সুপার অ্যাডমিন ইন্টারনাল ল্যাব',
    accentColor: 'indigo',
  },
  {
    categoryId: 'dealer',
    userId: 'sa_cat_dealer',
    labelBn: 'ডিলার, হোলসেল ও পরিবেশক',
    subtitleBn: 'পাইকারি পার্টি লেজার, এসআর ও কার্টন হিসাব',
    shopName: 'ডেভ টেস্ট — ডিলার ও হোলসেল',
    address: 'সুপার অ্যাডমিন ইন্টারনাল ল্যাব',
    accentColor: 'violet',
  },
  {
    categoryId: 'garments_worker',
    userId: 'sa_cat_garments_worker',
    labelBn: 'গার্মেন্টস কর্মী ও ওভারটাইম হিসাব',
    subtitleBn: 'হাজিরা, ওভারটাইম, বেতন ও ক্যালেন্ডার',
    shopName: 'ডেভ টেস্ট — গার্মেন্টস ও ওভারটাইম',
    address: 'সুপার অ্যাডমিন ইন্টারনাল ল্যাব',
    accentColor: 'teal',
  },
  {
    categoryId: 'shopping_mall',
    userId: 'sa_cat_shopping_mall',
    labelBn: 'শপিং মল ও সুপারশপ',
    subtitleBn: 'মাল্টি-কাউন্টার POS, বারকোড ট্যাগ ও VAT',
    shopName: 'ডেভ টেস্ট — শপিং মল ও সুপারশপ',
    address: 'সুপার অ্যাডমিন ইন্টারনাল ল্যাব',
    accentColor: 'rose',
  },
];

export const VALID_SANDBOX_CATEGORY_IDS = new Set<string>(
  CATEGORY_SANDBOX_DEFS.map((d) => d.categoryId)
);

export const SANDBOX_USER_ID_PREFIX = 'sa_cat_';

export function isSandboxAccountId(userId?: unknown): boolean {
  const id = String(userId || '').trim();
  return id.startsWith(SANDBOX_USER_ID_PREFIX);
}

export function isSandboxAccountRecord(user?: Record<string, any> | null): boolean {
  if (!user) return false;
  return (
    user.isSuperAdminSandbox === true ||
    user.accountType === 'super_admin_sandbox' ||
    isSandboxAccountId(user.id || user.userId)
  );
}

export function getSandboxDefinition(categoryId: string): CategorySandboxDefinition | null {
  return CATEGORY_SANDBOX_DEFS.find((d) => d.categoryId === categoryId) || null;
}

/**
 * Idempotently provisions passwordless, username-less Super Admin sandbox accounts
 * for all 7 business categories (or a specific one). Never assigns any password,
 * PIN, phone, or email so public/OTP/staff auth can never sign in to them.
 */
export async function ensureCategorySandboxAccounts(
  onlyCategoryId?: SandboxCategoryId
): Promise<Array<{ def: CategorySandboxDefinition; user: Record<string, any>; store: Record<string, any> }>> {
  const targets = onlyCategoryId
    ? CATEGORY_SANDBOX_DEFS.filter((d) => d.categoryId === onlyCategoryId)
    : CATEGORY_SANDBOX_DEFS;

  const now = Date.now();
  const neverExpiresAt = now + 36500 * 86400000;

  const results = await Promise.all(
    targets.map(async (def) => {
      const userRef = col(COLLECTIONS.USERS).doc(def.userId);
      const storeRef = col(COLLECTIONS.STORE_PROFILES).doc(def.userId);

      const [uSnap, sSnap] = await Promise.all([userRef.get(), storeRef.get()]);
      const existingUser = uSnap.exists ? docToObject<Record<string, any>>(uSnap) : null;
      const existingStore = sSnap.exists ? docToObject<Record<string, any>>(sSnap) : null;

      const userPayload: Record<string, any> = {
        id: def.userId,
        name: existingUser?.name || 'সুপার অ্যাডমিন (ডেভ)',
        phone: '',
        email: '',
        shopName: existingUser?.shopName || def.shopName,
        businessType: def.categoryId,
        address: existingUser?.address || def.address,
        role: 'user',
        status: 'active',
        accountType: 'super_admin_sandbox',
        isSuperAdminSandbox: true,
        noCredentials: true,
        subscriptionPlan: 'সুপার অ্যাডমিন ইন্টারনাল',
        subscriptionStatus: 'active',
        subscriptionExpiresAt: Number(existingUser?.subscriptionExpiresAt) || neverExpiresAt,
        smsBalance: typeof existingUser?.smsBalance === 'number' ? existingUser.smsBalance : 9999,
        registeredAt: Number(existingUser?.registeredAt) || now,
        lastActiveAt: Number(existingUser?.lastActiveAt) || now,
        notes: `সুপার অ্যাডমিন ইন্টারনাল টেস্ট ও ডেভেলপমেন্ট অ্যাকাউন্ট (${def.labelBn})`,
        passwordHash: FieldValue.delete(),
        password_hash: FieldValue.delete(),
        password: FieldValue.delete(),
        pin: FieldValue.delete(),
      };

      const storePayload: Record<string, any> = {
        id: def.userId,
        userId: def.userId,
        name: existingStore?.name || def.shopName,
        owner: existingStore?.owner || 'সুপার অ্যাডমিন (ডেভ)',
        phone: '',
        address: existingStore?.address || def.address,
        businessType: def.categoryId,
        currencySymbol: existingStore?.currencySymbol || '৳',
        themeColor: existingStore?.themeColor || 'teal',
        isSuperAdminSandbox: true,
        updatedAt: Number(existingStore?.updatedAt) || now,
      };

      // Only write if missing or if category/security markers drifted or credentials ever appeared
      const needsUserWrite =
        !existingUser ||
        existingUser.isSuperAdminSandbox !== true ||
        existingUser.noCredentials !== true ||
        existingUser.businessType !== def.categoryId ||
        existingUser.phone !== '' ||
        existingUser.email !== '' ||
        Boolean(existingUser.passwordHash || existingUser.password_hash || existingUser.password || existingUser.pin);

      const needsStoreWrite =
        !existingStore ||
        existingStore.businessType !== def.categoryId ||
        existingStore.isSuperAdminSandbox !== true ||
        existingStore.phone !== '';

      await Promise.all([
        needsUserWrite ? userRef.set(userPayload, { merge: true }) : Promise.resolve(),
        needsStoreWrite ? storeRef.set(storePayload, { merge: true }) : Promise.resolve(),
      ]);

      const mergedUser = stripSensitiveUserFields({
        ...(existingUser || {}),
        ...userPayload,
        passwordHash: undefined,
        password_hash: undefined,
        password: undefined,
        pin: undefined,
      })!;

      const mergedStore = {
        ...(existingStore || {}),
        ...storePayload,
      };

      return {
        def,
        user: mergedUser,
        store: mergedStore,
      };
    })
  );

  return results;
}
