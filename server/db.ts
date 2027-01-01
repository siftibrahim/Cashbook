import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { initializeApp, getApps, getApp, App } from 'firebase-admin/app';
import {
  getFirestore,
  Firestore,
  FieldValue,
  DocumentSnapshot,
  Query,
  CollectionReference,
} from 'firebase-admin/firestore';

dotenv.config();

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const raw = fs.readFileSync(configPath, 'utf-8');
      return JSON.parse(raw) as FirebaseAppletConfig;
    }
  } catch (err) {
    console.warn('⚠️ Could not read firebase-applet-config.json:', err);
  }
  return {};
}

const appletConfig = loadFirebaseAppletConfig();

export const firebaseProjectId: string =
  process.env.FIREBASE_PROJECT_ID?.trim() ||
  appletConfig.projectId ||
  'twinghisabi2';

export const firestoreDatabaseId: string =
  process.env.FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
  appletConfig.firestoreDatabaseId ||
  '(default)';

export const firebaseApp: App = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseProjectId });

export const firestore: Firestore =
  firestoreDatabaseId && firestoreDatabaseId !== '(default)'
    ? getFirestore(firebaseApp, firestoreDatabaseId)
    : getFirestore(firebaseApp);

try {
  firestore.settings({ ignoreUndefinedProperties: true });
} catch {
  // settings() may throw if Firestore was already initialized in hot-reload contexts
}

export { FieldValue };

export const COLLECTIONS = {
  USERS: 'users',
  STORE_PROFILES: 'store_profiles',
  CUSTOMERS: 'customers',
  TRANSACTIONS: 'transactions',
  EXPENSES: 'expenses',
  PRODUCTS: 'products',
  PAYMENTS: 'payments',
  SMS_LOGS: 'sms_logs',
  SMS_PURCHASES: 'sms_purchases',
  NOTIFICATIONS: 'notifications',
  USER_NOTIFICATION_READS: 'user_notification_reads',
  USER_NOTIFICATION_DISMISSED: 'user_notification_dismissed',
  ANNOUNCEMENTS: 'announcements',
  STAFF: 'staff',
  SUPPORT_MESSAGES: 'support_messages',
  SYSTEM_CONFIG: 'system_config',
  ADMIN_ACTIVITY_LOGS: 'admin_activity_logs',
  PASSWORD_RESET_OTPS: 'password_reset_otps',
  TRUSTED_DEVICES: 'trusted_devices',
  MEDIA_STORAGE: 'media_storage',
  FIELD_OFFICERS: 'field_officers',
  VISITOR_DAILY_STATS: 'visitor_daily_stats',
  VISITOR_LOGS: 'visitor_logs',
} as const;

export const ALL_COLLECTION_NAMES: string[] = Object.values(COLLECTIONS);

export function col(name: string): CollectionReference {
  return firestore.collection(name);
}

export function docToObject<T = Record<string, any>>(docSnap: DocumentSnapshot): (T & { id: string }) | null {
  if (!docSnap || !docSnap.exists) return null;
  const data = docSnap.data() || {};
  return {
    ...(data as T),
    id: (data as any).id || docSnap.id,
  };
}

export function sanitizeAutoEmail(email: unknown): string {
  if (!email) return '';
  const clean = String(email).trim().toLowerCase();
  if (/^(\d{10,13}|usr_[a-z0-9_]+)@twing\.com$/i.test(clean)) {
    return '';
  }
  return clean;
}

export function stripSensitiveUserFields<T extends Record<string, any>>(user: T | null | undefined): Omit<T, 'passwordHash' | 'password_hash' | 'password' | 'pin'> | null {
  if (!user) return null;
  const {
    passwordHash: _ph,
    password_hash: _phSnake,
    password: _pw,
    pin: _pin,
    ...safe
  } = user;
  return safe;
}

const SYSTEM_CONFIG_CACHE_TTL_MS = 15 * 60 * 1000;
const QUOTA_BACKOFF_MS = 10 * 60 * 1000;
const systemConfigCache = new Map<string, { at: number; value: any }>();
const inFlightConfigRequests = new Map<string, Promise<any>>();
let firestoreQuotaBackoffUntil = 0;
let lastQuotaLogAt = 0;

export function isQuotaExhaustedError(err: any): boolean {
  if (!err) return false;
  if (err.code === 8 || err.code === 'resource-exhausted' || err.code === 'RESOURCE_EXHAUSTED') {
    return true;
  }
  const msg = String(err.message || err || '');
  return /RESOURCE_EXHAUSTED|Quota exceeded|quota_exceeded/i.test(msg);
}

export function isFirestoreQuotaBackoffActive(): boolean {
  return Date.now() < firestoreQuotaBackoffUntil;
}

function noteFirestoreQuotaError(context: string, err: any): void {
  const now = Date.now();
  firestoreQuotaBackoffUntil = now + QUOTA_BACKOFF_MS;
  if (now - lastQuotaLogAt >= QUOTA_BACKOFF_MS) {
    lastQuotaLogAt = now;
    console.warn(
      `⚠️ Firestore daily quota exhausted during ${context} — backing off config reads for 10 minutes and serving cached/default values. (${err?.message || err})`
    );
  }
}

export async function getSystemConfig<T = any>(configId: string, fallback: T | null = null): Promise<T | null> {
  const now = Date.now();
  const cached = systemConfigCache.get(configId);
  if (cached && now - cached.at < SYSTEM_CONFIG_CACHE_TTL_MS) {
    return (cached.value ?? fallback) as T | null;
  }
  if (now < firestoreQuotaBackoffUntil) {
    return (cached?.value ?? fallback) as T | null;
  }

  const existingFlight = inFlightConfigRequests.get(configId);
  if (existingFlight) {
    const resolved = await existingFlight;
    return (resolved ?? cached?.value ?? fallback) as T | null;
  }

  const fetchPromise = (async () => {
    try {
      const snap = await col(COLLECTIONS.SYSTEM_CONFIG).doc(configId).get();
      if (!snap.exists) {
        systemConfigCache.set(configId, { at: Date.now(), value: null });
        return null;
      }
      const raw = snap.data();
      if (!raw) return null;
      const resolved = raw.data !== undefined ? raw.data : raw;
      systemConfigCache.set(configId, { at: Date.now(), value: resolved });
      return resolved;
    } catch (err: any) {
      if (isQuotaExhaustedError(err)) {
        noteFirestoreQuotaError(`getSystemConfig(${configId})`, err);
        return cached?.value ?? null;
      }
      if (cached) return cached.value ?? null;
      console.warn(`⚠️ Firestore getSystemConfig(${configId}) failed:`, err?.message || err);
      return null;
    } finally {
      inFlightConfigRequests.delete(configId);
    }
  })();

  inFlightConfigRequests.set(configId, fetchPromise);
  const result = await fetchPromise;
  return (result ?? cached?.value ?? fallback) as T | null;
}

export async function setSystemConfig(configId: string, data: any, updatedBy = 'system'): Promise<void> {
  systemConfigCache.set(configId, { at: Date.now(), value: data });
  await col(COLLECTIONS.SYSTEM_CONFIG).doc(configId).set(
    {
      id: configId,
      data,
      updatedAt: Date.now(),
      updatedBy,
    },
    { merge: true }
  );
  firestoreQuotaBackoffUntil = 0;
}

export async function ensureUserDoc(userId: string, defaults?: Partial<Record<string, any>>): Promise<Record<string, any>> {
  const ref = col(COLLECTIONS.USERS).doc(userId);
  const snap = await ref.get();
  if (snap.exists) {
    return docToObject(snap)!;
  }
  const now = Date.now();
  const cleanEmail = sanitizeAutoEmail(defaults?.email);
  const payload = {
    id: userId,
    name: defaults?.name || 'দোকান মালিক',
    phone: defaults?.phone || '',
    shopName: defaults?.shopName || 'আমার দোকান',
    businessType: defaults?.businessType || 'জেনারেল স্টোর',
    address: defaults?.address || 'বাংলাদেশ',
    role: defaults?.role || 'user',
    status: defaults?.status || 'active',
    smsBalance: typeof defaults?.smsBalance === 'number' ? defaults.smsBalance : 0,
    subscriptionPlan: 'ফ্রি আনলিমিটেড',
    subscriptionStatus: 'active',
    subscriptionExpiresAt: now + 36500 * 86400000,
    registeredAt: now,
    lastActiveAt: now,
    ...defaults,
    email: cleanEmail,
  };
  await ref.set(payload, { merge: true });
  return payload;
}

export async function recordAdminAuditLog(entry: {
  id?: string;
  adminEmail?: string;
  action: string;
  targetEntity?: string;
  targetId?: string;
  targetName?: string;
  details: string;
  timestamp?: number;
}): Promise<Record<string, any>> {
  const now = entry.timestamp || Date.now();
  const logId = entry.id || `act_${now}_${Math.random().toString(36).substring(2, 6)}`;
  const record = {
    id: logId,
    adminEmail: entry.adminEmail || 'super_admin',
    action: entry.action,
    targetEntity: entry.targetEntity || 'System',
    targetId: entry.targetId || '',
    targetName: entry.targetName || '',
    details: entry.details,
    timestamp: now,
  };

  try {
    await col(COLLECTIONS.ADMIN_ACTIVITY_LOGS).doc(logId).set(record);
  } catch (err) {
    console.warn('⚠️ Failed to write admin activity log to Firestore:', (err as any)?.message || err);
  }
  return record;
}

export interface BatchWriteOperation {
  type: 'set' | 'delete';
  ref: FirebaseFirestore.DocumentReference;
  data?: Record<string, any>;
  merge?: boolean;
}

export async function commitChunkedOperations(ops: BatchWriteOperation[], chunkSize = 450): Promise<void> {
  if (!ops.length) return;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const slice = ops.slice(i, i + chunkSize);
    const batch = firestore.batch();
    for (const op of slice) {
      if (op.type === 'delete') {
        batch.delete(op.ref);
      } else {
        batch.set(op.ref, op.data || {}, op.merge ? { merge: true } : {});
      }
    }
    await batch.commit();
  }
}

export async function deleteDocsByQuery(queryOrRef: Query | CollectionReference): Promise<number> {
  const snap = await queryOrRef.get();
  if (snap.empty) return 0;
  const ops: BatchWriteOperation[] = snap.docs.map((d) => ({
    type: 'delete',
    ref: d.ref,
  }));
  await commitChunkedOperations(ops);
  return snap.size;
}

export async function checkFirestoreHealth(): Promise<{
  connected: boolean;
  latencyMs: number;
  projectId: string;
  databaseId: string;
  error?: string;
}> {
  const startedAt = Date.now();
  if (startedAt < firestoreQuotaBackoffUntil) {
    return {
      connected: false,
      latencyMs: 0,
      projectId: firebaseProjectId,
      databaseId: firestoreDatabaseId,
      error: '8 RESOURCE_EXHAUSTED: Quota exceeded. (backoff active)',
    };
  }
  try {
    await col(COLLECTIONS.SYSTEM_CONFIG).limit(1).get();
    return {
      connected: true,
      latencyMs: Date.now() - startedAt,
      projectId: firebaseProjectId,
      databaseId: firestoreDatabaseId,
    };
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      noteFirestoreQuotaError('checkFirestoreHealth', err);
    }
    return {
      connected: false,
      latencyMs: Date.now() - startedAt,
      projectId: firebaseProjectId,
      databaseId: firestoreDatabaseId,
      error: err?.message || 'Firestore connection failed',
    };
  }
}

export async function initializeFirebaseDatabase(): Promise<void> {
  try {
    const now = Date.now();

    // 1. Ensure Super Admin record exists and has NO password (OTP-only authentication)
    const superAdminRef = col(COLLECTIONS.USERS).doc('usr_super_admin');
    const superAdminSnap = await superAdminRef.get();
    if (!superAdminSnap.exists) {
      const configuredAdminEmail = (process.env.ADMIN_EMAIL || 'siftraihan@gmail.com').trim().toLowerCase();
      await superAdminRef.set({
        id: 'usr_super_admin',
        name: 'সুপার অ্যাডমিন',
        phone: '01306908115',
        email: configuredAdminEmail,
        passwordHash: '',
        shopName: 'সুপার অ্যাডমিন ড্যাশবোর্ড',
        businessType: 'জেনারেল স্টোর',
        address: 'বাংলাদেশ',
        role: 'super_admin',
        status: 'active',
        smsBalance: 99999,
        subscriptionPlan: 'আজীবন আনলিমিটেড (সুপার অ্যাডমিন)',
        subscriptionStatus: 'active',
        subscriptionExpiresAt: 9999999999999,
        registeredAt: now,
        lastActiveAt: now,
      });
    } else {
      await superAdminRef.set(
        {
          passwordHash: '',
          password: FieldValue.delete(),
          pin: FieldValue.delete(),
          password_hash: FieldValue.delete(),
        },
        { merge: true }
      );
    }

    const secCfgRef = col(COLLECTIONS.SYSTEM_CONFIG).doc('super_admin_security');
    const secCfgSnap = await secCfgRef.get();
    if (secCfgSnap.exists) {
      const secRaw = secCfgSnap.data() || {};
      const secData = secRaw.data && typeof secRaw.data === 'object' ? { ...secRaw.data } : null;
      if (secData && ('passwordHash' in secData || 'password_hash' in secData || 'password' in secData)) {
        delete secData.passwordHash;
        delete secData.password_hash;
        delete secData.password;
        await secCfgRef.set({ data: secData, updatedAt: now }, { merge: true });
      }
    }

    // 2. Seed baseline system_config docs if absent
    const defaultConfigs: Array<{ id: string; data: any }> = [
      {
        id: 'system_ad_settings',
        data: {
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
          migratedAdsense20261214: true,
          migratedAdsenseSlots20261214: true,
          updatedAt: now,
        },
      },
      {
        id: 'app_update_config',
        data: {
          latestVersion: '3.5.0',
          minRequiredVersion: '1.0.0',
          forceUpdate: false,
          updateTitle: 'নতুন আপডেট উপলব্ধ!',
          updateMessage: 'টুইং হিসাবি অ্যাপের আরও দ্রুত ও উন্নত সংস্করণ এখন ব্যবহার করুন।',
          releaseNotes: ['ফায়ারবেজ ফায়ারস্টোর ক্লাউড সিঙ্ক যুক্ত করা হয়েছে'],
          updatedAt: now,
        },
      },
      {
        id: 'system_sms_gateway',
        data: {
          provider: 'bulksmsbd',
          apiKey: process.env.BULKSMSBD_API_KEY || process.env.SMS_API_KEY || 'NOhILJCtx0DZJWCRBODB',
          senderId: process.env.SMS_SENDER_ID || '8809648910696',
          username: process.env.SMS_USERNAME || '',
          customUrl: process.env.SMS_GATEWAY_URL || '',
          isEnabled: true,
          migratedBulksms20261206: true,
        },
      },
    ];

    for (const cfg of defaultConfigs) {
      const cfgRef = col(COLLECTIONS.SYSTEM_CONFIG).doc(cfg.id);
      const cfgSnap = await cfgRef.get();
      if (!cfgSnap.exists) {
        await cfgRef.set({
          id: cfg.id,
          data: cfg.data,
          updatedAt: now,
          updatedBy: 'system',
        });
      } else if (cfg.id === 'system_sms_gateway') {
        const existingDoc = cfgSnap.data();
        const existingData = existingDoc?.data || {};
        if (!existingData.migratedBulksms20261206) {
          await cfgRef.set(
            {
              id: cfg.id,
              data: {
                ...existingData,
                provider: 'bulksmsbd',
                apiKey: process.env.BULKSMSBD_API_KEY || process.env.SMS_API_KEY || 'NOhILJCtx0DZJWCRBODB',
                senderId: process.env.SMS_SENDER_ID || '8809648910696',
                isEnabled: true,
                migratedBulksms20261206: true,
              },
              updatedAt: now,
              updatedBy: 'system',
            },
            { merge: true }
          );
        }
      } else if (cfg.id === 'system_ad_settings') {
        const existingDoc = cfgSnap.data();
        const existingData = existingDoc?.data || {};
        const hasDeprecatedPubId =
          String(existingData.adsensePublisherId || '').includes('1640120163217778') ||
          String(existingData.admobAppId || '').includes('1640120163217778') ||
          String(existingData.admobBannerUnitId || '').includes('1640120163217778') ||
          String(existingData.admobFooterBannerUnitId || '').includes('1640120163217778');

        if (!existingData.migratedAdsenseSlots20261214 || hasDeprecatedPubId) {
          const cleanAdmobApp = String(existingData.admobAppId || '').includes('1640120163217778')
            ? ''
            : String(existingData.admobAppId || '').trim();
          const cleanAdmobBanner = String(existingData.admobBannerUnitId || '').includes('1640120163217778')
            ? ''
            : String(existingData.admobBannerUnitId || '').trim();
          const cleanAdmobFooter = String(existingData.admobFooterBannerUnitId || '').includes('1640120163217778')
            ? ''
            : String(existingData.admobFooterBannerUnitId || '').trim();

          await cfgRef.set(
            {
              id: cfg.id,
              data: {
                ...existingData,
                isAdsEnabled: existingData.isAdsEnabled !== false,
                adProvider: existingData.adProvider || 'hybrid',
                adsensePublisherId: 'ca-pub-1307182840858217',
                cardAdSlotId: '4378626379',
                footerAdSlotId: '6701537382',
                adFormat: 'horizontal',
                enableAutoAds: true,
                admobEnabled: existingData.admobEnabled !== false,
                admobAppId: cleanAdmobApp,
                admobBannerUnitId: cleanAdmobBanner,
                admobFooterBannerUnitId: cleanAdmobFooter,
                admobTestMode: Boolean(existingData.admobTestMode),
                dashboardCardAdEnabled: existingData.dashboardCardAdEnabled !== false,
                footerBannerAdEnabled: existingData.footerBannerAdEnabled !== false,
                migratedAdsense20261214: true,
                migratedAdsenseSlots20261214: true,
                updatedAt: now,
              },
              updatedAt: now,
              updatedBy: 'system',
            },
            { merge: true }
          );
        }
      }
    }

    console.log(`🔥 Firebase Firestore initialized (Project: ${firebaseProjectId}, Database: ${firestoreDatabaseId})`);
  } catch (err: any) {
    if (isQuotaExhaustedError(err)) {
      noteFirestoreQuotaError('initializeFirebaseDatabase', err);
      return;
    }
    console.warn(
      `⚠️ Firestore startup initialization skipped (${err?.code || err?.message || err}). Ensure IAM role roles/datastore.user is granted for project ${firebaseProjectId}.`
    );
  }
}
