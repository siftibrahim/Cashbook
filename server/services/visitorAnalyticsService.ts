import crypto from 'crypto';
import net from 'net';
import { Request } from 'express';
import { COLLECTIONS, FieldValue, col, firestore, docToObject } from '../db';
import { getCleanHost } from '../middleware/subdomainMiddleware';
import { isSaveDownloaderRequestHost } from '../utils/saveSubdomainHtml';

export type TrackedAppId = 'twinghisabi' | 'twingsave';
export type DeviceType = 'mobile' | 'desktop' | 'tablet';

const DHAKA_TZ = 'Asia/Dhaka';
const RETAINED_MONTHS_COUNT = 3;
const GEO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const GEO_CACHE_MAX_SIZE = 5000;
const SEEN_CACHE_MAX_SIZE = 20000;

const BOT_UA_REGEX =
  /bot|crawler|spider|slurp|googlebot|bingbot|duckduckbot|baiduspider|yandex|facebookexternalhit|whatsapp|telegrambot|twitterbot|slackbot|discordbot|linkedinbot|pinterest|uptimerobot|pingdom|headlesschrome|phantomjs|puppeteer|playwright|lighthouse|curl\/|wget\/|python-requests|go-http-client|node-fetch|axios\/|postmanruntime|insomnia|check_http|monitor/i;

const COUNTRY_NAME_BN: Record<string, string> = {
  BD: 'বাংলাদেশ',
  IN: 'ভারত',
  PK: 'পাকিস্তান',
  US: 'যুক্তরাষ্ট্র',
  GB: 'যুক্তরাজ্য',
  CA: 'কানাডা',
  AU: 'অস্ট্রেলিয়া',
  SA: 'সৌদি আরব',
  AE: 'সংযুক্ত আরব আমিরাত',
  QA: 'কাতার',
  KW: 'কুয়েত',
  OM: 'ওমান',
  BH: 'বাহরাইন',
  MY: 'মালয়েশিয়া',
  SG: 'সিঙ্গাপুর',
  ID: 'ইন্দোনেশিয়া',
  TH: 'থাইল্যান্ড',
  IT: 'ইতালি',
  DE: 'জার্মানি',
  FR: 'ফ্রান্স',
  ES: 'স্পেন',
  PT: 'পর্তুগাল',
  NL: 'নেদারল্যান্ডস',
  JP: 'জাপান',
  KR: 'দক্ষিণ কোরিয়া',
  CN: 'চীন',
  TR: 'তুরস্ক',
  EG: 'মিশর',
  ZA: 'দক্ষিণ আফ্রিকা',
  BR: 'ব্রাজিল',
  RU: 'রাশিয়া',
  NP: 'নেপাল',
  LK: 'শ্রীলঙ্কা',
  MM: 'মিয়ানমার',
  PH: 'ফিলিপাইন',
  VN: 'ভিয়েতনাম',
  XX: 'অজানা',
  LC: 'লোকাল',
};

const PAGE_LABELS_BN: Record<string, string> = {
  home: 'হোম পেজ',
  fb_downloader: 'Facebook ডাউনলোডার',
  tiktok_downloader: 'TikTok ডাউনলোডার',
  ig_downloader: 'Instagram ডাউনলোডার',
  save_tool: 'TwingSave টুল',
  dashboard: 'ড্যাশবোর্ড',
  store: 'অনলাইন স্টোর',
  login: 'লগইন / রেজিস্ট্রেশন',
  other: 'অন্যান্য পেজ',
};

let displayNamesEn: Intl.DisplayNames | null = null;
try {
  displayNamesEn = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  displayNamesEn = null;
}

const geoCache = new Map<string, { countryCode: string; countryName: string; expiresAt: number }>();
const seenVisitorCache = new Set<string>();
let seenVisitorCacheDay = '';
let lastAutoCleanupDay = '';
let lastCleanupAt = 0;

export function getDhakaDateParts(timestampMs = Date.now()): { dateKey: string; monthKey: string; year: number; month: number; day: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(new Date(timestampMs));
  const year = Number(parts.find((p) => p.type === 'year')?.value || new Date(timestampMs).getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || new Date(timestampMs).getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || new Date(timestampMs).getUTCDate());
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`;
  return { dateKey, monthKey, year, month, day };
}

function shiftMonthKey(year: number, month: number, deltaMonths: number): string {
  const total = year * 12 + (month - 1) + deltaMonths;
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
}

export function getRetainedMonthKeys(timestampMs = Date.now()): {
  currentMonth: string;
  oldestKeptMonth: string;
  keptMonths: string[];
} {
  const { year, month, monthKey } = getDhakaDateParts(timestampMs);
  const keptMonths: string[] = [];
  for (let i = RETAINED_MONTHS_COUNT - 1; i >= 0; i--) {
    keptMonths.push(shiftMonthKey(year, month, -i));
  }
  return {
    currentMonth: monthKey,
    oldestKeptMonth: keptMonths[0],
    keptMonths,
  };
}

function getDateKeysBack(days: number, timestampMs = Date.now()): string[] {
  const out: string[] = [];
  const stepMs = 24 * 60 * 60 * 1000;
  const seen = new Set<string>();
  for (let i = days - 1; i >= 0; i--) {
    const dk = getDhakaDateParts(timestampMs - i * stepMs).dateKey;
    if (!seen.has(dk)) {
      seen.add(dk);
      out.push(dk);
    }
  }
  return out;
}

export function getCountryName(countryCode: string, fallbackName?: string): string {
  const code = String(countryCode || 'XX').toUpperCase().trim();
  if (COUNTRY_NAME_BN[code]) return COUNTRY_NAME_BN[code];
  if (fallbackName && fallbackName.trim() && fallbackName.trim().toLowerCase() !== 'unknown') {
    return fallbackName.trim().slice(0, 60);
  }
  if (displayNamesEn && /^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'LC') {
    try {
      return displayNamesEn.of(code) || code;
    } catch {
      return code;
    }
  }
  return 'অজানা';
}

export function extractVisitorIp(req: Request): string {
  const candidates = [
    req.headers['cf-connecting-ip'],
    req.headers['x-real-ip'],
    String(req.headers['x-forwarded-for'] || '').split(',')[0],
    req.socket?.remoteAddress,
  ];
  for (const raw of candidates) {
    let ip = String(raw || '').trim();
    if (!ip) continue;
    if (ip.startsWith('::ffff:')) {
      ip = ip.slice(7);
    }
    if (ip.includes('%')) {
      ip = ip.split('%')[0];
    }
    if (net.isIP(ip) !== 0) {
      return ip.slice(0, 64);
    }
  }
  return '0.0.0.0';
}

function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 0) return true;
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  const low = ip.toLowerCase();
  if (low === '::1' || low === '::' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80:')) {
    return true;
  }
  return false;
}

async function resolveCountry(req: Request, ip: string): Promise<{ countryCode: string; countryName: string }> {
  // 1. Trust CDN / proxy country header first (zero latency, Cloudflare/Render sets cf-ipcountry)
  const headerCandidates = [
    req.headers['cf-ipcountry'],
    req.headers['x-vercel-ip-country'],
    req.headers['x-country-code'],
    req.headers['x-appengine-country'],
  ];
  for (const h of headerCandidates) {
    const code = String(h || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1' && code !== 'ZZ') {
      return { countryCode: code, countryName: getCountryName(code) };
    }
  }

  // 2. Skip external lookup for loopback / private / invalid IPs
  if (isPrivateOrReservedIp(ip)) {
    return { countryCode: 'LC', countryName: getCountryName('LC') };
  }

  // 3. Cached Geo-IP lookup via HTTPS GeoJS (no key required)
  const now = Date.now();
  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > now) {
    return { countryCode: cached.countryCode, countryName: cached.countryName };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    const resp = await fetch(`https://get.geojs.io/v1/ip/country/${encodeURIComponent(ip)}.json`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    }).finally(() => clearTimeout(timeout));

    if (resp.ok) {
      const data = (await resp.json()) as { country?: string; name?: string };
      const code = String(data?.country || '').trim().toUpperCase();
      if (/^[A-Z]{2}$/.test(code) && code !== 'XX' && code !== 'T1') {
        const result = {
          countryCode: code,
          countryName: getCountryName(code, data?.name),
        };
        if (geoCache.size >= GEO_CACHE_MAX_SIZE) {
          const firstKey = geoCache.keys().next().value;
          if (firstKey) geoCache.delete(firstKey);
        }
        geoCache.set(ip, { ...result, expiresAt: now + GEO_CACHE_TTL_MS });
        return result;
      }
    }
  } catch {
    // Graceful fallback when Geo-IP lookup times out or is unavailable
  }

  const fallback = { countryCode: 'XX', countryName: getCountryName('XX') };
  geoCache.set(ip, { ...fallback, expiresAt: now + 30 * 60 * 1000 });
  return fallback;
}

export function isBotUserAgent(userAgent: string): boolean {
  if (!userAgent || userAgent.trim().length < 8) return true;
  return BOT_UA_REGEX.test(userAgent);
}

function parseUserAgent(ua: string): { deviceType: DeviceType; browser: string; os: string } {
  const s = String(ua || '');
  let deviceType: DeviceType = 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(s)) {
    deviceType = 'tablet';
  } else if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile|wpdesktop/i.test(s)) {
    deviceType = 'mobile';
  }

  let browser = 'অন্যান্য';
  if (/edg\//i.test(s)) browser = 'Edge';
  else if (/opr\/|opera/i.test(s)) browser = 'Opera';
  else if (/samsungbrowser/i.test(s)) browser = 'Samsung';
  else if (/firefox|fxios/i.test(s)) browser = 'Firefox';
  else if (/fbav|fban|instagram|wv\)/i.test(s)) browser = 'In-App';
  else if (/crios|chrome/i.test(s)) browser = 'Chrome';
  else if (/safari/i.test(s)) browser = 'Safari';

  let os = 'অন্যান্য';
  if (/android/i.test(s)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(s)) os = 'iOS';
  else if (/windows/i.test(s)) os = 'Windows';
  else if (/macintosh|mac os x/i.test(s)) os = 'macOS';
  else if (/linux/i.test(s)) os = 'Linux';

  return { deviceType, browser, os };
}

function sanitizePath(rawPath: unknown): string {
  const str = String(rawPath || '/').split('?')[0].split('#')[0].trim();
  if (!str) return '/';
  const cleaned = str.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 120);
  if (!cleaned) return '/';
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

function mapPathToBucketKey(app: TrackedAppId, cleanPath: string): string {
  const p = cleanPath.toLowerCase();
  if (app === 'twingsave') {
    if (p.includes('facebook-video-downloader')) return 'fb_downloader';
    if (p.includes('tiktok-video-downloader')) return 'tiktok_downloader';
    if (p.includes('instagram-video-downloader')) return 'ig_downloader';
    if (p === '/' || p === '') return 'home';
    if (p.startsWith('/save')) return 'save_tool';
    return 'other';
  }
  if (p === '/' || p === '') return 'home';
  if (p.includes('dashboard') || p.includes('khata') || p.includes('app')) return 'dashboard';
  if (p.includes('store') || p.includes('shop')) return 'store';
  if (p.includes('login') || p.includes('auth') || p.includes('register')) return 'login';
  return 'other';
}

function buildVisitorHash(ip: string, ua: string, visitorId?: string): string {
  const cleanVid = String(visitorId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  const seed = cleanVid ? `vid:${cleanVid}` : `ipua:${ip}|${ua.slice(0, 120)}`;
  return crypto.createHash('sha256').update(seed).digest('hex').slice(0, 14);
}

export async function cleanupOldVisitorData(): Promise<{
  oldestKeptMonth: string;
  keptMonths: string[];
  deletedStatsCount: number;
  deletedLogsCount: number;
  cleanedAt: number;
}> {
  const { oldestKeptMonth, keptMonths } = getRetainedMonthKeys();

  const deleteCollectionBeforeMonth = async (collectionName: string): Promise<number> => {
    let totalDeleted = 0;
    for (let round = 0; round < 20; round++) {
      const snap = await col(collectionName)
        .where('monthKey', '<', oldestKeptMonth)
        .limit(400)
        .get();
      if (snap.empty) break;

      const batch = firestore.batch();
      snap.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
      totalDeleted += snap.size;
      if (snap.size < 400) break;
    }
    return totalDeleted;
  };

  const [deletedStatsCount, deletedLogsCount] = await Promise.all([
    deleteCollectionBeforeMonth(COLLECTIONS.VISITOR_DAILY_STATS),
    deleteCollectionBeforeMonth(COLLECTIONS.VISITOR_LOGS),
  ]);

  lastCleanupAt = Date.now();
  return {
    oldestKeptMonth,
    keptMonths,
    deletedStatsCount,
    deletedLogsCount,
    cleanedAt: lastCleanupAt,
  };
}

export async function recordPageVisit(
  req: Request,
  body: { app?: unknown; path?: unknown; visitorId?: unknown }
): Promise<{ tracked: boolean; reason?: string }> {
  const ua = String(req.headers['user-agent'] || '');
  if (isBotUserAgent(ua)) {
    return { tracked: false, reason: 'bot' };
  }

  const cleanHost = getCleanHost(req);
  const requestedApp = String(body?.app || '').trim().toLowerCase();
  const app: TrackedAppId =
    isSaveDownloaderRequestHost(cleanHost) || requestedApp === 'twingsave'
      ? 'twingsave'
      : 'twinghisabi';

  const cleanPath = sanitizePath(body?.path);
  if (cleanPath.startsWith('/api/') || cleanPath === '/favicon.ico' || cleanPath === '/robots.txt' || cleanPath === '/sitemap.xml') {
    return { tracked: false, reason: 'ignored_path' };
  }

  const now = Date.now();
  const { dateKey, monthKey } = getDhakaDateParts(now);

  // Trigger non-blocking daily rolling 3-month cleanup once per Dhaka day
  if (lastAutoCleanupDay !== dateKey) {
    lastAutoCleanupDay = dateKey;
    cleanupOldVisitorData().catch((err) => {
      console.warn('⚠️ Visitor rolling cleanup warning:', err?.message || err);
    });
  }

  // Clear in-memory dedup cache when day flips
  if (seenVisitorCacheDay !== dateKey) {
    seenVisitorCacheDay = dateKey;
    seenVisitorCache.clear();
  }

  const ip = extractVisitorIp(req);
  const { countryCode, countryName } = await resolveCountry(req, ip);
  const { deviceType, browser, os } = parseUserAgent(ua);
  const visitorHash = buildVisitorHash(ip, ua, typeof body?.visitorId === 'string' ? body.visitorId : '');
  const pathBucket = mapPathToBucketKey(app, cleanPath);

  const dailyStatId = `${dateKey}_${app}`;
  const visitorLogId = `${dateKey}_${app}_${visitorHash}`;
  const cacheKey = `${dateKey}|${app}|${visitorHash}`;

  const logRef = col(COLLECTIONS.VISITOR_LOGS).doc(visitorLogId);
  const statRef = col(COLLECTIONS.VISITOR_DAILY_STATS).doc(dailyStatId);

  let isNewToday = false;
  if (!seenVisitorCache.has(cacheKey)) {
    const existingLog = await logRef.get();
    isNewToday = !existingLog.exists;
    if (seenVisitorCache.size >= SEEN_CACHE_MAX_SIZE) {
      seenVisitorCache.clear();
    }
    seenVisitorCache.add(cacheKey);
  }

  const batch = firestore.batch();

  if (isNewToday) {
    batch.set(logRef, {
      id: visitorLogId,
      dateKey,
      monthKey,
      app,
      ip,
      countryCode,
      countryName,
      deviceType,
      browser,
      os,
      lastPath: cleanPath,
      visitCount: 1,
      firstVisitAt: now,
      lastVisitAt: now,
    });
  } else {
    batch.set(
      logRef,
      {
        id: visitorLogId,
        dateKey,
        monthKey,
        app,
        ip,
        countryCode,
        countryName,
        deviceType,
        browser,
        os,
        lastPath: cleanPath,
        visitCount: FieldValue.increment(1),
        lastVisitAt: now,
      },
      { merge: true }
    );
  }

  const statPatch: Record<string, any> = {
    id: dailyStatId,
    dateKey,
    monthKey,
    app,
    totalVisits: FieldValue.increment(1),
    updatedAt: now,
    countryVisits: {
      [countryCode]: FieldValue.increment(1),
    },
    pages: {
      [pathBucket]: FieldValue.increment(1),
    },
  };

  if (isNewToday) {
    statPatch.uniqueVisitors = FieldValue.increment(1);
    statPatch.countries = {
      [countryCode]: FieldValue.increment(1),
    };
    statPatch.devices = {
      [deviceType]: FieldValue.increment(1),
    };
  }

  batch.set(statRef, statPatch, { merge: true });
  await batch.commit();

  return { tracked: true };
}

export interface VisitorAnalyticsQueryOptions {
  app?: 'all' | TrackedAppId;
  range?: 'today' | '7d' | '30d' | '3m';
  search?: string;
  limit?: number;
}

export async function getVisitorAnalyticsReport(opts: VisitorAnalyticsQueryOptions) {
  const appFilter = opts.app === 'twinghisabi' || opts.app === 'twingsave' ? opts.app : 'all';
  const range = opts.range === 'today' || opts.range === '7d' || opts.range === '30d' || opts.range === '3m' ? opts.range : '7d';
  const searchTerm = String(opts.search || '').trim().toLowerCase();
  const maxRows = Math.min(Math.max(Number(opts.limit) || 120, 10), 250);

  const now = Date.now();
  const { dateKey: todayKey } = getDhakaDateParts(now);
  const { currentMonth, oldestKeptMonth, keptMonths } = getRetainedMonthKeys(now);

  // Pull all daily stats within the retained 3-month window (max ~186 tiny docs)
  const statsSnap = await col(COLLECTIONS.VISITOR_DAILY_STATS)
    .where('monthKey', '>=', oldestKeptMonth)
    .get();

  const allStats = statsSnap.docs
    .map((d) => docToObject<any>(d))
    .filter((s): s is Record<string, any> => Boolean(s));

  const cutoffDateKey =
    range === 'today'
      ? todayKey
      : range === '7d'
        ? getDateKeysBack(7, now)[0]
        : range === '30d'
          ? getDateKeysBack(30, now)[0]
          : `${oldestKeptMonth}-01`;

  // Compute today totals (always unfiltered by app so cards show both apps clearly)
  let todayTwingHisabiVisits = 0;
  let todayTwingHisabiUnique = 0;
  let todayTwingSaveVisits = 0;
  let todayTwingSaveUnique = 0;

  // Month totals across retained 3 months
  const monthTotalsMap = new Map<
    string,
    {
      monthKey: string;
      twinghisabiVisits: number;
      twinghisabiUnique: number;
      twingsaveVisits: number;
      twingsaveUnique: number;
      totalVisits: number;
      totalUnique: number;
    }
  >();
  keptMonths.forEach((mk) => {
    monthTotalsMap.set(mk, {
      monthKey: mk,
      twinghisabiVisits: 0,
      twinghisabiUnique: 0,
      twingsaveVisits: 0,
      twingsaveUnique: 0,
      totalVisits: 0,
      totalUnique: 0,
    });
  });

  // Daily series map for active range
  const dailyMap = new Map<
    string,
    {
      dateKey: string;
      twinghisabiVisits: number;
      twinghisabiUnique: number;
      twingsaveVisits: number;
      twingsaveUnique: number;
      totalVisits: number;
      totalUnique: number;
    }
  >();

  if (range === 'today') {
    dailyMap.set(todayKey, {
      dateKey: todayKey,
      twinghisabiVisits: 0,
      twinghisabiUnique: 0,
      twingsaveVisits: 0,
      twingsaveUnique: 0,
      totalVisits: 0,
      totalUnique: 0,
    });
  } else if (range === '7d' || range === '30d') {
    getDateKeysBack(range === '7d' ? 7 : 30, now).forEach((dk) => {
      dailyMap.set(dk, {
        dateKey: dk,
        twinghisabiVisits: 0,
        twinghisabiUnique: 0,
        twingsaveVisits: 0,
        twingsaveUnique: 0,
        totalVisits: 0,
        totalUnique: 0,
      });
    });
  }

  let rangeVisits = 0;
  let rangeUnique = 0;
  let rangeTwingHisabiVisits = 0;
  let rangeTwingHisabiUnique = 0;
  let rangeTwingSaveVisits = 0;
  let rangeTwingSaveUnique = 0;

  const countryMap = new Map<string, { countryCode: string; countryName: string; unique: number; visits: number }>();
  const devices = { mobile: 0, desktop: 0, tablet: 0 };
  const pageMap = new Map<string, number>();

  for (const s of allStats) {
    const dk = String(s.dateKey || '');
    const mk = String(s.monthKey || '');
    const app = s.app === 'twingsave' ? 'twingsave' : 'twinghisabi';
    const visits = Number(s.totalVisits || 0);
    const uniques = Number(s.uniqueVisitors || 0);

    if (dk === todayKey) {
      if (app === 'twinghisabi') {
        todayTwingHisabiVisits += visits;
        todayTwingHisabiUnique += uniques;
      } else {
        todayTwingSaveVisits += visits;
        todayTwingSaveUnique += uniques;
      }
    }

    const mEntry = monthTotalsMap.get(mk);
    if (mEntry) {
      if (app === 'twinghisabi') {
        mEntry.twinghisabiVisits += visits;
        mEntry.twinghisabiUnique += uniques;
      } else {
        mEntry.twingsaveVisits += visits;
        mEntry.twingsaveUnique += uniques;
      }
      mEntry.totalVisits += visits;
      mEntry.totalUnique += uniques;
    }

    if (dk >= cutoffDateKey) {
      if (app === 'twinghisabi') {
        rangeTwingHisabiVisits += visits;
        rangeTwingHisabiUnique += uniques;
      } else {
        rangeTwingSaveVisits += visits;
        rangeTwingSaveUnique += uniques;
      }

      const dEntry = dailyMap.get(dk) || {
        dateKey: dk,
        twinghisabiVisits: 0,
        twinghisabiUnique: 0,
        twingsaveVisits: 0,
        twingsaveUnique: 0,
        totalVisits: 0,
        totalUnique: 0,
      };
      if (app === 'twinghisabi') {
        dEntry.twinghisabiVisits += visits;
        dEntry.twinghisabiUnique += uniques;
      } else {
        dEntry.twingsaveVisits += visits;
        dEntry.twingsaveUnique += uniques;
      }
      dEntry.totalVisits += visits;
      dEntry.totalUnique += uniques;
      dailyMap.set(dk, dEntry);

      if (appFilter === 'all' || appFilter === app) {
        rangeVisits += visits;
        rangeUnique += uniques;

        const cUnique = s.countries && typeof s.countries === 'object' ? s.countries : {};
        const cVisits = s.countryVisits && typeof s.countryVisits === 'object' ? s.countryVisits : {};
        const allCodes = new Set([...Object.keys(cUnique), ...Object.keys(cVisits)]);
        allCodes.forEach((rawCode) => {
          const code = String(rawCode || 'XX').toUpperCase();
          const prev = countryMap.get(code) || {
            countryCode: code,
            countryName: getCountryName(code),
            unique: 0,
            visits: 0,
          };
          prev.unique += Number(cUnique[rawCode] || 0);
          prev.visits += Number(cVisits[rawCode] || 0);
          countryMap.set(code, prev);
        });

        const devObj = s.devices && typeof s.devices === 'object' ? s.devices : {};
        devices.mobile += Number(devObj.mobile || 0);
        devices.desktop += Number(devObj.desktop || 0);
        devices.tablet += Number(devObj.tablet || 0);

        const pObj = s.pages && typeof s.pages === 'object' ? s.pages : {};
        Object.entries(pObj).forEach(([k, v]) => {
          pageMap.set(k, (pageMap.get(k) || 0) + Number(v || 0));
        });
      }
    }
  }

  // Query recent visitor IP logs within the active range (bounded read to stay quota-friendly)
  const logQuerySnap = await col(COLLECTIONS.VISITOR_LOGS)
    .where('monthKey', '>=', oldestKeptMonth)
    .limit(450)
    .get();

  const recentVisitors = logQuerySnap.docs
    .map((d) => docToObject<any>(d))
    .filter((v): v is Record<string, any> => Boolean(v))
    .filter((v) => String(v.dateKey || '') >= cutoffDateKey)
    .filter((v) => appFilter === 'all' || v.app === appFilter)
    .filter((v) => {
      if (!searchTerm) return true;
      const hay = `${v.ip || ''} ${v.countryCode || ''} ${v.countryName || ''} ${v.app || ''} ${v.lastPath || ''} ${v.deviceType || ''} ${v.browser || ''} ${v.os || ''}`.toLowerCase();
      return hay.includes(searchTerm);
    })
    .sort((a, b) => Number(b.lastVisitAt || 0) - Number(a.lastVisitAt || 0))
    .slice(0, maxRows)
    .map((v) => ({
      id: String(v.id || ''),
      dateKey: String(v.dateKey || ''),
      monthKey: String(v.monthKey || ''),
      app: (v.app === 'twingsave' ? 'twingsave' : 'twinghisabi') as TrackedAppId,
      ip: String(v.ip || ''),
      countryCode: String(v.countryCode || 'XX'),
      countryName: String(v.countryName || getCountryName(v.countryCode)),
      deviceType: (v.deviceType === 'tablet' || v.deviceType === 'desktop' ? v.deviceType : 'mobile') as DeviceType,
      browser: String(v.browser || 'অন্যান্য'),
      os: String(v.os || 'অন্যান্য'),
      lastPath: String(v.lastPath || '/'),
      visitCount: Number(v.visitCount || 1),
      firstVisitAt: Number(v.firstVisitAt || 0),
      lastVisitAt: Number(v.lastVisitAt || 0),
    }));

  const dailySeries = Array.from(dailyMap.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const countries = Array.from(countryMap.values()).sort((a, b) => b.visits - a.visits || b.unique - a.unique);
  const topPaths = Array.from(pageMap.entries())
    .map(([pathKey, count]) => ({
      pathKey,
      label: PAGE_LABELS_BN[pathKey] || pathKey,
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const monthTotals = keptMonths.map((mk) => monthTotalsMap.get(mk)!);

  return {
    retention: {
      currentMonth,
      oldestKeptMonth,
      keptMonths,
      retainedMonthsCount: RETAINED_MONTHS_COUNT,
      lastCleanupAt,
    },
    summary: {
      todayKey,
      todayVisits: todayTwingHisabiVisits + todayTwingSaveVisits,
      todayUnique: todayTwingHisabiUnique + todayTwingSaveUnique,
      todayTwingHisabiVisits,
      todayTwingHisabiUnique,
      todayTwingSaveVisits,
      todayTwingSaveUnique,
      rangeVisits,
      rangeUnique,
      rangeTwingHisabiVisits,
      rangeTwingHisabiUnique,
      rangeTwingSaveVisits,
      rangeTwingSaveUnique,
      countryCount: countries.filter((c) => c.countryCode !== 'XX' && c.countryCode !== 'LC').length,
      totalCountriesIncludingUnknown: countries.length,
    },
    monthTotals,
    dailySeries,
    countries,
    devices,
    topPaths,
    recentVisitors,
  };
}
