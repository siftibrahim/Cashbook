import crypto from 'crypto';
import { COLLECTIONS, col, docToObject } from '../db';
import { getGeminiClient, isGeminiApiConfigured } from '../utils/geminiClient';
import {
  AppPlatform,
  DEFAULT_APP_CATEGORIES,
  VALID_APP_PLATFORMS,
  detectLinkSource,
  invalidateStoreAppsSeoCache,
  sanitizeAppCategories,
  slugifyAppName,
  validateSafeExternalUrl,
} from '../routes/appsRoutes';
import { PUBLIC_MAIN_HOST } from '../utils/saveSubdomainHtml';

const CONFIG_DOC_ID = 'ai_apps_autopilot';

export interface AiAppsConfig {
  enabled: boolean;
  dailyCount: number;
  autoPublish: boolean;
  fetchIcons: boolean;
  platforms: AppPlatform[];
  categories: string[];
  scheduleMode: 'spread' | 'batch';
  lastRunAt: number;
  lastRunDateBd: string;
  todayGeneratedCount: number;
  todayByPlatform: Record<string, number>;
  lastVersionCheckAt: number;
  totalVersionUpdates: number;
  lastStatus: 'idle' | 'ok' | 'partial' | 'error' | 'missing_api_key';
  lastMessage: string;
  recentLogs: Array<{
    at: number;
    generated: number;
    iconsFound: number;
    status: 'ok' | 'partial' | 'error' | 'missing_api_key';
    message: string;
    names: string[];
  }>;
}

export const DEFAULT_AI_APPS_CONFIG: AiAppsConfig = {
  enabled: false,
  dailyCount: 5,
  autoPublish: true,
  fetchIcons: true,
  platforms: ['android', 'windows', 'mac', 'linux', 'web'],
  categories: [...DEFAULT_APP_CATEGORIES],
  scheduleMode: 'spread',
  lastRunAt: 0,
  lastRunDateBd: '',
  todayGeneratedCount: 0,
  todayByPlatform: {},
  lastVersionCheckAt: 0,
  totalVersionUpdates: 0,
  lastStatus: 'idle',
  lastMessage: 'AI অটো-অ্যাপ পাবলিশার প্রস্তুত আছে। চালু করুন অথবা "এখনই খুঁজুন ও যোগ করুন" বাটনে ক্লিক করুন।',
  recentLogs: [],
};

function getBdNowParts(ts = Date.now()): { dateKey: string; hour: number; displayDate: string } {
  const bdMs = ts + 6 * 60 * 60 * 1000;
  const d = new Date(bdMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hour = d.getUTCHours();
  return {
    dateKey: `${yyyy}-${mm}-${dd}`,
    hour,
    displayDate: `${dd}/${mm}/${yyyy}`,
  };
}

function sanitizePlatforms(raw: unknown): AppPlatform[] {
  if (!Array.isArray(raw)) return [...VALID_APP_PLATFORMS];
  const valid = raw
    .map((p) => String(p || '').toLowerCase().trim())
    .filter((p): p is AppPlatform => VALID_APP_PLATFORMS.includes(p as AppPlatform));
  const unique = Array.from(new Set(valid));
  return unique.length > 0 ? unique : [...VALID_APP_PLATFORMS];
}

async function loadConfiguredAppCategories(): Promise<string[]> {
  try {
    const snap = await col(COLLECTIONS.SYSTEM_CONFIG).doc('system_downloader_settings').get();
    const rawCats = snap.exists ? snap.data()?.appCategories : null;
    if (Array.isArray(rawCats) && rawCats.length > 0) {
      return sanitizeAppCategories(rawCats);
    }
  } catch {
    // ignore
  }
  return [...DEFAULT_APP_CATEGORIES];
}

export async function loadAiAppsConfig(): Promise<AiAppsConfig> {
  try {
    const [snap, configuredCategories] = await Promise.all([
      col(COLLECTIONS.SYSTEM_CONFIG).doc(CONFIG_DOC_ID).get(),
      loadConfiguredAppCategories(),
    ]);
    if (!snap.exists) {
      return {
        ...DEFAULT_AI_APPS_CONFIG,
        categories: configuredCategories,
      };
    }
    const raw = snap.data() || {};
    const { dateKey } = getBdNowParts();
    const isSameDay = raw.lastRunDateBd === dateKey;
    const rawByPlat =
      isSameDay && raw.todayByPlatform && typeof raw.todayByPlatform === 'object'
        ? (raw.todayByPlatform as Record<string, any>)
        : {};
    const todayByPlatform: Record<string, number> = {};
    for (const p of VALID_APP_PLATFORMS) {
      const n = Number(rawByPlat[p]);
      if (Number.isFinite(n) && n > 0) todayByPlatform[p] = Math.round(n);
    }
    const dailyRaw = Math.round(Number(raw.dailyCount));
    const dailyCount = Number.isFinite(dailyRaw) ? Math.min(12, Math.max(1, dailyRaw)) : 5;
    const savedCats = Array.isArray(raw.categories) && raw.categories.length > 0
      ? sanitizeAppCategories(raw.categories)
      : configuredCategories;

    return {
      enabled: Boolean(raw.enabled),
      dailyCount,
      autoPublish: raw.autoPublish !== undefined ? Boolean(raw.autoPublish) : true,
      fetchIcons: raw.fetchIcons !== undefined ? Boolean(raw.fetchIcons) : true,
      platforms: sanitizePlatforms(raw.platforms),
      categories: savedCats,
      scheduleMode: raw.scheduleMode === 'batch' ? 'batch' : 'spread',
      lastRunAt: Number(raw.lastRunAt) || 0,
      lastRunDateBd: String(raw.lastRunDateBd || ''),
      todayGeneratedCount: isSameDay ? Math.max(0, Number(raw.todayGeneratedCount) || 0) : 0,
      todayByPlatform,
      lastVersionCheckAt: Number(raw.lastVersionCheckAt) || 0,
      totalVersionUpdates: Math.max(0, Number(raw.totalVersionUpdates) || 0),
      lastStatus: (raw.lastStatus || 'idle') as AiAppsConfig['lastStatus'],
      lastMessage: String(raw.lastMessage || DEFAULT_AI_APPS_CONFIG.lastMessage),
      recentLogs: Array.isArray(raw.recentLogs) ? raw.recentLogs.slice(0, 12) : [],
    };
  } catch {
    return { ...DEFAULT_AI_APPS_CONFIG };
  }
}

export async function saveAiAppsConfig(patch: Partial<AiAppsConfig>): Promise<AiAppsConfig> {
  const current = await loadAiAppsConfig();
  const nextDailyRaw = patch.dailyCount !== undefined ? Math.round(Number(patch.dailyCount)) : current.dailyCount;
  const next: AiAppsConfig = {
    ...current,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    dailyCount: Number.isFinite(nextDailyRaw) ? Math.min(12, Math.max(1, nextDailyRaw)) : current.dailyCount,
    autoPublish: patch.autoPublish !== undefined ? Boolean(patch.autoPublish) : current.autoPublish,
    fetchIcons: patch.fetchIcons !== undefined ? Boolean(patch.fetchIcons) : current.fetchIcons,
    platforms: patch.platforms !== undefined ? sanitizePlatforms(patch.platforms) : current.platforms,
    categories:
      patch.categories !== undefined ? sanitizeAppCategories(patch.categories) : current.categories,
    ...(patch.scheduleMode !== undefined
      ? { scheduleMode: patch.scheduleMode === 'batch' ? 'batch' : 'spread' }
      : {}),
    ...(patch.lastRunAt !== undefined ? { lastRunAt: patch.lastRunAt } : {}),
    ...(patch.lastRunDateBd !== undefined ? { lastRunDateBd: patch.lastRunDateBd } : {}),
    ...(patch.todayGeneratedCount !== undefined ? { todayGeneratedCount: patch.todayGeneratedCount } : {}),
    ...(patch.todayByPlatform !== undefined ? { todayByPlatform: patch.todayByPlatform } : {}),
    ...(patch.lastVersionCheckAt !== undefined ? { lastVersionCheckAt: patch.lastVersionCheckAt } : {}),
    ...(patch.totalVersionUpdates !== undefined ? { totalVersionUpdates: patch.totalVersionUpdates } : {}),
    ...(patch.lastStatus !== undefined ? { lastStatus: patch.lastStatus } : {}),
    ...(patch.lastMessage !== undefined ? { lastMessage: patch.lastMessage } : {}),
    ...(patch.recentLogs !== undefined ? { recentLogs: patch.recentLogs.slice(0, 12) } : {}),
  };
  await col(COLLECTIONS.SYSTEM_CONFIG).doc(CONFIG_DOC_ID).set(next, { merge: true });
  return next;
}

interface DiscoveredAppDraft {
  name: string;
  developer: string;
  platform: AppPlatform;
  category: string;
  version: string;
  fileSize: string;
  downloadUrl: string;
  shortDescription: string;
  fullDescription: string;
  releaseNotes: string;
  rating: number;
  isFeatured: boolean;
}

const MAX_VERSION_HISTORY = 8;

function cleanVersionLabel(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^v(?=\d)/i, '')
    .slice(0, 35);
}

/**
 * Compares two version strings (e.g. "3.0.21" vs "3.0.22", "2.1" vs "2.1.4").
 * Returns 1 if candidate is newer, -1 if older, 0 if equal/uncomparable.
 */
function compareVersions(candidateRaw: string, currentRaw: string): number {
  const c = cleanVersionLabel(candidateRaw);
  const cur = cleanVersionLabel(currentRaw);
  if (!c) return 0;
  if (!cur || /^latest$/i.test(cur)) return /^latest$/i.test(c) ? 0 : 1;
  if (c.toLowerCase() === cur.toLowerCase()) return 0;
  if (/^latest$/i.test(c)) return 0;

  const aParts = c.split(/[^0-9]+/).filter(Boolean).map(Number);
  const bParts = cur.split(/[^0-9]+/).filter(Boolean).map(Number);
  if (aParts.length === 0 || bParts.length === 0) return 0;

  const len = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < len; i++) {
    const aNum = aParts[i] || 0;
    const bNum = bParts[i] || 0;
    if (aNum > bNum) return 1;
    if (aNum < bNum) return -1;
  }
  return 0;
}

function parseGitHubRepo(urlStr: string): { owner: string; repo: string } | null {
  try {
    const u = new URL(urlStr);
    if (u.hostname.toLowerCase() !== 'github.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    if (!/^[a-zA-Z0-9_.-]+$/.test(owner) || !/^[a-zA-Z0-9_.-]+$/.test(repo)) return null;
    return { owner, repo };
  } catch {
    return null;
  }
}

async function fetchGitHubLatestRelease(
  owner: string,
  repo: string
): Promise<{ version: string; downloadUrl: string; releaseNotes: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, {
      method: 'GET',
      headers: {
        'User-Agent': 'TwingHisabiAppsBot/1.0',
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as any;
    if (!data || data.draft || data.prerelease) return null;
    const tag = cleanVersionLabel(String(data.tag_name || data.name || ''));
    const htmlUrl = String(data.html_url || '').trim();
    if (!tag || !htmlUrl) return null;
    const safeUrl = validateSafeExternalUrl(htmlUrl, false, { requireHttps: true });
    if (!safeUrl.valid) return null;
    const rawBody = String(data.body || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#>*_`]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 320);
    return {
      version: tag,
      downloadUrl: safeUrl.url,
      releaseNotes: rawBody || `Updated to latest official release v${tag}.`,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function applyAppVersionUpdate(
  existing: Record<string, any>,
  next: {
    version: string;
    downloadUrl: string;
    fileSize?: string;
    releaseNotes?: string;
    iconUrl?: string;
  }
): Promise<{ oldVersion: string; newVersion: string }> {
  const now = Date.now();
  const oldVersion = cleanVersionLabel(String(existing.version || '1.0')) || '1.0';
  const newVersion = cleanVersionLabel(next.version);
  const existingHistory: Array<Record<string, any>> = Array.isArray(existing.versionHistory)
    ? existing.versionHistory
    : [];

  const prevEntry = {
    version: oldVersion,
    downloadUrl: String(existing.downloadUrl || next.downloadUrl),
    updatedAt: Number(existing.updatedAt || existing.createdAt || now),
    ...(existing.releaseNotes
      ? { releaseNotes: String(existing.releaseNotes).trim().slice(0, 300) }
      : {}),
  };

  const mergedHistory = [
    prevEntry,
    ...existingHistory.filter(
      (h) =>
        h &&
        typeof h === 'object' &&
        cleanVersionLabel(String(h.version || '')).toLowerCase() !== oldVersion.toLowerCase() &&
        cleanVersionLabel(String(h.version || '')).toLowerCase() !== newVersion.toLowerCase()
    ),
  ].slice(0, MAX_VERSION_HISTORY);

  const patch: Record<string, any> = {
    version: newVersion,
    downloadUrl: next.downloadUrl,
    linkSource: detectLinkSource(next.downloadUrl),
    releaseNotes: String(next.releaseNotes || `Updated to official release v${newVersion}.`)
      .trim()
      .slice(0, 600),
    versionHistory: mergedHistory,
    updatedAt: now,
    lastVersionCheckedAt: now,
  };
  if (next.fileSize && next.fileSize.trim()) {
    patch.fileSize = next.fileSize.trim().slice(0, 35);
  }
  if (!existing.iconUrl && next.iconUrl) {
    patch.iconUrl = next.iconUrl;
  }

  await col(COLLECTIONS.STORE_APPS).doc(String(existing.id)).set(patch, { merge: true });
  return { oldVersion, newVersion };
}

const BANNED_SPAM_RE = /\b(mod\s*apk|cracked|crack|keygen|nulled|pirat|warez|hack\s*tool|cheat\s*engine|torrent|activator|patcher|pro\s*unlocked|premium\s*unlocked|ad-?free\s*mod)\b/i;

function isPublicHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h.endsWith('.local') ||
      h.endsWith('.internal') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) ||
      h.startsWith('[::') ||
      h.startsWith('fc') ||
      h.startsWith('fd')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isBlockedSpamDomain(urlStr: string): boolean {
  try {
    const h = new URL(urlStr).hostname.toLowerCase();
    return /(apkmody|moddroid|an1\.com|happymod|getintopc|filecr|crackstreams|piratebay|1337x|softonic|cnet|download\.cnet|softpedia)/i.test(h);
  } catch {
    return true;
  }
}

/**
 * SSRF-safe HTTP(S) check with manual redirect validation (up to 3 hops).
 * Returns final resolved URL + extracted icon URL if HTML was fetched.
 */
async function verifyUrlAndExtractIcon(
  rawUrl: string,
  wantIcon: boolean
): Promise<{ ok: boolean; finalUrl: string; iconUrl: string }> {
  let current = rawUrl;
  for (let hop = 0; hop < 3; hop++) {
    if (!isPublicHttpsUrl(current) || isBlockedSpamDomain(current)) {
      return { ok: false, finalUrl: '', iconUrl: '' };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TwingHisabiAppsBot/1.0)',
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        },
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return { ok: false, finalUrl: '', iconUrl: '' };
        current = new URL(loc, current).toString();
        continue;
      }

      // Reject clearly broken / missing URLs
      if (res.status === 404 || res.status === 410 || res.status >= 500) {
        return { ok: false, finalUrl: '', iconUrl: '' };
      }

      let iconUrl = '';
      const ctype = String(res.headers.get('content-type') || '').toLowerCase();
      if (wantIcon && res.ok && ctype.includes('text/html')) {
        const html = (await res.text()).slice(0, 120000);
        const candidates: string[] = [];
        const ogMatch =
          html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
          html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
        const appleMatch =
          html.match(/<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]+href=["']([^"']+)["']/i) ||
          html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*apple-touch-icon[^"']*["']/i);
        const iconMatch =
          html.match(/<link[^>]+rel=["'](?:shortcut )?icon["'][^>]+href=["']([^"']+)["']/i) ||
          html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'](?:shortcut )?icon["']/i);
        const twMatch =
          html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);

        // Prefer crisp square app icons (apple-touch-icon / og:image) first
        if (appleMatch?.[1]) candidates.push(appleMatch[1]);
        if (ogMatch?.[1]) candidates.push(ogMatch[1]);
        if (twMatch?.[1]) candidates.push(twMatch[1]);
        if (iconMatch?.[1]) candidates.push(iconMatch[1]);

        for (const rawCand of candidates) {
          let img = rawCand.trim().replace(/&amp;/g, '&');
          if (img.startsWith('//')) img = `https:${img}`;
          else if (img.startsWith('/')) img = new URL(img, current).toString();
          else if (!/^https?:\/\//i.test(img)) img = new URL(img, current).toString();
          if (!isPublicHttpsUrl(img)) continue;
          if (/\.svg(\?|$)/i.test(img)) continue;
          if (/\.ico(\?|$)/i.test(img) && candidates.length > 1) continue;
          iconUrl = img;
          break;
        }
      }
      return { ok: true, finalUrl: current, iconUrl };
    } catch {
      // Allow DNS/timeout failure to reject unknown dead links
      return { ok: false, finalUrl: '', iconUrl: '' };
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, finalUrl: '', iconUrl: '' };
}

function parseAppsJson(rawText: string, allowedCategories: string[], allowedPlatforms: AppPlatform[]): DiscoveredAppDraft[] {
  const text = String(rawText || '').trim();
  if (!text) return [];
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;

  const tryParse = (s: string): any => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(candidate);
  if (!parsed) {
    const startIdx = candidate.indexOf('[');
    const endIdx = candidate.lastIndexOf(']');
    if (startIdx >= 0 && endIdx > startIdx) {
      parsed = tryParse(candidate.slice(startIdx, endIdx + 1));
    }
  }
  if (!parsed) {
    const startIdx = candidate.indexOf('{');
    const endIdx = candidate.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      parsed = tryParse(candidate.slice(startIdx, endIdx + 1));
    }
  }

  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.apps)
    ? parsed.apps
    : parsed && typeof parsed === 'object' && parsed.name && parsed.downloadUrl
    ? [parsed]
    : [];

  return list
    .map((item: any): DiscoveredAppDraft | null => {
      const name = String(item?.name || '').trim().slice(0, 110);
      const downloadUrl = String(item?.downloadUrl || item?.url || '').trim().slice(0, 900);
      if (!name || !downloadUrl) return null;
      if (BANNED_SPAM_RE.test(`${name} ${downloadUrl} ${item?.shortDescription || ''}`)) return null;

      const safeDl = validateSafeExternalUrl(downloadUrl, false, { requireHttps: true });
      if (!safeDl.valid || isBlockedSpamDomain(safeDl.url)) return null;

      const rawPlat = String(item?.platform || '').toLowerCase().trim() as AppPlatform;
      const platform: AppPlatform = allowedPlatforms.includes(rawPlat)
        ? rawPlat
        : allowedPlatforms[0] || 'android';

      const rawCat = String(item?.category || '').trim();
      const matchedCat =
        allowedCategories.find((c) => c.toLowerCase() === rawCat.toLowerCase()) ||
        allowedCategories[0] ||
        'Tools & Utilities';

      const shortDescription = String(item?.shortDescription || '').trim().slice(0, 220);
      const fullDescription = String(item?.fullDescription || shortDescription).trim().slice(0, 3500);
      const releaseNotes = String(item?.releaseNotes || '').trim().slice(0, 600);
      if (shortDescription.length < 12) return null;

      return {
        name,
        developer: String(item?.developer || 'Official Publisher').trim().slice(0, 90),
        platform,
        category: matchedCat,
        version: cleanVersionLabel(String(item?.version || 'Latest')) || 'Latest',
        fileSize: String(item?.fileSize || '').trim().slice(0, 35),
        downloadUrl: safeDl.url,
        shortDescription,
        fullDescription,
        releaseNotes,
        rating: Math.min(5, Math.max(4.0, Number(item?.rating) || 4.6)),
        isFeatured: Boolean(item?.isFeatured),
      };
    })
    .filter((a): a is DiscoveredAppDraft => Boolean(a));
}

function extractCitationUrls(interaction: any): Array<{ url: string; title: string }> {
  const seen = new Set<string>();
  const out: Array<{ url: string; title: string }> = [];
  for (const step of interaction?.steps ?? []) {
    if (step?.type === 'model_output') {
      for (const block of step?.content ?? []) {
        if (block?.type === 'text') {
          for (const ann of block?.annotations ?? []) {
            if (ann?.type === 'url_citation' && ann?.url && !seen.has(ann.url)) {
              seen.add(ann.url);
              out.push({ url: String(ann.url), title: String(ann.title || '').slice(0, 120) });
            }
          }
        }
      }
    }
  }
  return out.slice(0, 10);
}

function classifyGeminiError(err: any): { messageBn: string } {
  const raw = String(err?.message || err || '');
  const status = Number(err?.status || err?.code || 0);
  if (status === 401 || /API_KEY_INVALID|invalid api key/i.test(raw)) {
    return { messageBn: 'GEMINI_API_KEY সঠিক নয়। Render Environment-এ সঠিক ফ্রি কী দিন।' };
  }
  if (status === 403 || /PERMISSION_DENIED|billing|paid/i.test(raw)) {
    return { messageBn: 'API কী-তে অ্যাক্সেস সমস্যা হয়েছে। অনুগ্রহ করে ফ্রি Gemini API কী যাচাই করুন।' };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(raw)) {
    return { messageBn: 'API কোটা বা রেট লিমিট শেষ হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।' };
  }
  return { messageBn: `AI অ্যাপ খোঁজার সময় সাময়িক সমস্যা হয়েছে: ${raw.slice(0, 140)}` };
}

let isAppJobRunning = false;

export interface AiAppsGenerateResult {
  ok: boolean;
  status: 'ok' | 'partial' | 'error' | 'missing_api_key';
  message: string;
  generatedCount: number;
  iconsFound: number;
  skippedCount: number;
  sources: Array<{ url: string; title: string }>;
  apps: Array<{
    id: string;
    slug: string;
    name: string;
    platform: AppPlatform;
    category: string;
    downloadUrl: string;
    linkSource: string;
    hasIcon: boolean;
    storeUrl: string;
  }>;
}

/**
 * Discovers genuinely free, clean, watermark-free, legitimate apps & software
 * (Android, Windows, macOS, Linux, Web) using FREE-tier Gemini Search grounding (gemini-helium),
 * verifies every HTTPS download link live (rejects 404/broken/spam/mod URLs),
 * extracts official icons, deduplicates against Firestore, and publishes to TwingHisabi Apps Store.
 */
export async function discoverAndPublishFreeApps(options?: {
  count?: number;
  platform?: AppPlatform | 'all';
  category?: string;
  topicHint?: string;
  autoPublish?: boolean;
  fetchIcons?: boolean;
  isScheduled?: boolean;
}): Promise<AiAppsGenerateResult> {
  if (isAppJobRunning) {
    return {
      ok: false,
      status: 'error',
      message: 'এই মুহূর্তে আরেকটি AI অ্যাপ খোঁজা চলছে। কয়েক সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।',
      generatedCount: 0,
      iconsFound: 0,
      skippedCount: 0,
      sources: [],
      apps: [],
    };
  }

  if (!isGeminiApiConfigured()) {
    const msg = 'GEMINI_API_KEY সেট করা নেই। Render Environment Variables-এ ফ্রি GEMINI_API_KEY যুক্ত করুন।';
    await saveAiAppsConfig({
      lastRunAt: Date.now(),
      lastStatus: 'missing_api_key',
      lastMessage: msg,
    }).catch(() => {});
    return {
      ok: false,
      status: 'missing_api_key',
      message: msg,
      generatedCount: 0,
      iconsFound: 0,
      skippedCount: 0,
      sources: [],
      apps: [],
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      status: 'missing_api_key',
      message: 'GEMINI_API_KEY পাওয়া যায়নি।',
      generatedCount: 0,
      iconsFound: 0,
      skippedCount: 0,
      sources: [],
      apps: [],
    };
  }

  isAppJobRunning = true;
  try {
    const [cfg, configuredCategories, existingSnap] = await Promise.all([
      loadAiAppsConfig(),
      loadConfiguredAppCategories(),
      col(COLLECTIONS.STORE_APPS).limit(250).get(),
    ]);

    const count = Math.min(5, Math.max(1, Math.round(Number(options?.count) || 2)));
    const shouldPublish = options?.autoPublish !== undefined ? Boolean(options.autoPublish) : cfg.autoPublish;
    const shouldFetchIcons = options?.fetchIcons !== undefined ? Boolean(options.fetchIcons) : cfg.fetchIcons;

    const allowedPlatforms =
      options?.platform && options.platform !== 'all' && VALID_APP_PLATFORMS.includes(options.platform)
        ? [options.platform]
        : cfg.platforms.length > 0
        ? cfg.platforms
        : [...VALID_APP_PLATFORMS];

    const allowedCategories =
      options?.category && options.category !== 'all'
        ? [options.category]
        : configuredCategories;

    const existingNames = new Set<string>();
    const existingByName = new Map<string, Record<string, any>>();
    const existingUrls = new Set<string>();
    for (const d of existingSnap.docs) {
      const a = docToObject<any>(d);
      if (!a) continue;
      if (a.name) {
        const key = String(a.name).toLowerCase().trim();
        existingNames.add(key);
        existingByName.set(key, a);
      }
      if (a.downloadUrl) {
        try {
          const u = new URL(String(a.downloadUrl));
          existingUrls.add(`${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`);
        } catch {
          existingUrls.add(String(a.downloadUrl).toLowerCase().trim());
        }
      }
    }

    const avoidNames = Array.from(existingNames).slice(0, 60);
    const { dateKey, displayDate } = getBdNowParts();

    const topicFocus = options?.topicHint?.trim()
      ? `Editor specifically requested free apps/software related to: "${options.topicHint.trim()}".`
      : `Find trending, newly released or widely loved 100% FREE, clean, open-source or official freemium-with-no-watermark apps & software across platforms: ${allowedPlatforms.join(', ')}.`;

    const prompt = `Today's date is ${displayDate} (${dateKey}).
Search Google for ${count + 2} real, legitimate, widely trusted, 100% FREE (no watermark, no forced paid lock, no cracked/mod APKs) apps or software tools for: ${allowedPlatforms.join(', ')}.
${topicFocus}

LANGUAGE RULE (CRITICAL):
- Write EVERY single text field ("name", "developer", "shortDescription", "fullDescription", "releaseNotes") strictly in clear, natural ENGLISH only. Never use Bengali or any non-English script.

STRICT LINK RULES:
- Every "downloadUrl" MUST be a real, currently working HTTPS official website download page, GitHub Releases page, F-Droid page, Google Play Store page, Microsoft Store page, Flathub page, or SourceForge official project page found directly in Google Search.
- NEVER invent, guess, or shorten URLs.
- NEVER include cracked, mod, pirated, warez, keygen, or watermark-spam websites (no apkmody, moddroid, happymod, softonic, getintopc, filecr, etc.).
${avoidNames.length > 0 ? `\nDo NOT repeat any of these apps already listed on TwingHisabi unless you found a strictly newer official version:\n${avoidNames.join(', ')}\n` : ''}

Return ONLY a valid JSON object matching this exact schema (no commentary outside JSON):
{
  "apps": [
    {
      "name": "Official App Name (short, clean, English)",
      "developer": "Official Publisher / Developer Name",
      "platform": "${allowedPlatforms[0]}",
      "category": "${allowedCategories[0]}",
      "version": "e.g. 3.0.21 (exact latest release version without leading v)",
      "fileSize": "e.g. 42 MB or Web",
      "downloadUrl": "https://official-download-page-verified-by-search",
      "shortDescription": "1 crisp English sentence explaining what this free app does (highlight free & no watermark).",
      "fullDescription": "3 short paragraphs in clear, easy English explaining: (1) core features and benefits, (2) why it is safe, official, and 100% free (no watermark), and (3) how to download and install safely from the official link.",
      "releaseNotes": "1 short English sentence describing the highlights of this latest version.",
      "rating": 4.7,
      "isFeatured": false
    }
  ]
}

Important:
- Allowed "platform" values ONLY: ${allowedPlatforms.join(', ')}.
- Allowed "category" values ONLY: ${allowedCategories.join(', ')}.
- Return at least ${count} distinct apps.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      tools: [{ type: 'google_search' }],
      system_instruction:
        'You are a careful software librarian for TwingHisabi App Store. Only recommend legitimate, 100% free, clean, official, watermark-free software from trusted official sources verified with Google Search. All output text must be strictly in English only. Strictly output valid JSON only.',
      generation_config: { thinking_level: 'medium' },
      store: false,
    });

    const rawOutput = interaction.output_text || '';
    const sources = extractCitationUrls(interaction);
    const candidates = parseAppsJson(rawOutput, allowedCategories, allowedPlatforms);

    if (candidates.length === 0) {
      const msg = 'AI থেকে কোনো বৈধ ফ্রি অ্যাপ লিংক পাওয়া যায়নি। আবার চেষ্টা করুন।';
      await saveAiAppsConfig({
        lastRunAt: Date.now(),
        lastStatus: 'error',
        lastMessage: msg,
        recentLogs: [
          { at: Date.now(), generated: 0, iconsFound: 0, status: 'error', message: msg, names: [] },
          ...cfg.recentLogs,
        ],
      });
      return {
        ok: false,
        status: 'error',
        message: msg,
        generatedCount: 0,
        iconsFound: 0,
        skippedCount: 0,
        sources,
        apps: [],
      };
    }

    const createdApps: AiAppsGenerateResult['apps'] = [];
    let updatedExistingCount = 0;
    let iconsFound = 0;
    let skippedCount = 0;

    for (const draft of candidates) {
      if (createdApps.length >= count) break;

      const nameKey = draft.name.toLowerCase().trim();
      let urlKey = draft.downloadUrl.toLowerCase().trim();
      try {
        const u = new URL(draft.downloadUrl);
        urlKey = `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
      } catch {
        // ignore
      }

      // If the same app already exists AND a genuinely newer version was discovered, auto-update it with history!
      const existingMatch = existingByName.get(nameKey);
      if (existingMatch && compareVersions(draft.version, String(existingMatch.version || '')) > 0) {
        const updCheck = await verifyUrlAndExtractIcon(draft.downloadUrl, shouldFetchIcons && !existingMatch.iconUrl);
        if (updCheck.ok && updCheck.finalUrl) {
          const finalUpdSafe = validateSafeExternalUrl(updCheck.finalUrl, false, { requireHttps: true });
          if (finalUpdSafe.valid && !isBlockedSpamDomain(finalUpdSafe.url)) {
            await applyAppVersionUpdate(existingMatch, {
              version: draft.version,
              downloadUrl: finalUpdSafe.url,
              fileSize: draft.fileSize,
              releaseNotes: draft.releaseNotes,
              iconUrl: updCheck.iconUrl || undefined,
            });
            updatedExistingCount += 1;
            continue;
          }
        }
      }

      if (existingNames.has(nameKey) || existingUrls.has(urlKey)) {
        skippedCount += 1;
        continue;
      }

      // Live SSRF-safe URL verification + optional official icon extraction
      const check = await verifyUrlAndExtractIcon(draft.downloadUrl, shouldFetchIcons);
      if (!check.ok || !check.finalUrl) {
        skippedCount += 1;
        continue;
      }

      const finalSafe = validateSafeExternalUrl(check.finalUrl, false, { requireHttps: true });
      if (!finalSafe.valid || isBlockedSpamDomain(finalSafe.url)) {
        skippedCount += 1;
        continue;
      }

      const now = Date.now() + createdApps.length;
      const id = `app_ai_${now}_${crypto.randomBytes(2).toString('hex')}`;
      const slug = `${slugifyAppName(draft.name)}-${id.slice(-4)}`;
      const linkSource = detectLinkSource(finalSafe.url);

      if (check.iconUrl) iconsFound += 1;

      const docData = {
        id,
        slug,
        name: draft.name,
        developer: draft.developer,
        platform: draft.platform,
        category: draft.category,
        version: draft.version,
        fileSize: draft.fileSize,
        shortDescription: draft.shortDescription,
        fullDescription: draft.fullDescription,
        releaseNotes: draft.releaseNotes || `Latest official release v${draft.version}.`,
        versionHistory: [],
        lastVersionCheckedAt: now,
        iconUrl: check.iconUrl || '',
        screenshotUrls: [],
        downloadUrl: finalSafe.url,
        linkSource,
        rating: draft.rating,
        downloadsCount: 0,
        isFeatured: Boolean(draft.isFeatured),
        isPublished: shouldPublish,
        isAiCurated: true,
        isFreeVerified: true,
        createdAt: now,
        updatedAt: now,
      };

      await col(COLLECTIONS.STORE_APPS).doc(id).set(docData);
      existingNames.add(nameKey);
      existingByName.set(nameKey, docData);
      existingUrls.add(urlKey);

      createdApps.push({
        id,
        slug,
        name: draft.name,
        platform: draft.platform,
        category: draft.category,
        downloadUrl: finalSafe.url,
        linkSource,
        hasIcon: Boolean(check.iconUrl),
        storeUrl: `https://${PUBLIC_MAIN_HOST}/apps/${slug}`,
      });
    }

    if (createdApps.length === 0) {
      if (updatedExistingCount > 0) {
        invalidateStoreAppsSeoCache();
        const updMsg = `✅ কোনো নতুন অ্যাপ ছিল না, তবে আগে যুক্ত থাকা ${updatedExistingCount}টি অ্যাপের নতুন ভার্সন স্বয়ংক্রিয়ভাবে আপডেট হয়েছে!`;
        await saveAiAppsConfig({
          lastRunAt: Date.now(),
          lastVersionCheckAt: Date.now(),
          totalVersionUpdates: (cfg.totalVersionUpdates || 0) + updatedExistingCount,
          lastStatus: 'ok',
          lastMessage: updMsg,
        });
        return {
          ok: true,
          status: 'ok',
          message: updMsg,
          generatedCount: 0,
          iconsFound: 0,
          skippedCount,
          sources,
          apps: [],
        };
      }
      const msg =
        skippedCount > 0
          ? `পাওয়া অ্যাপগুলো (${skippedCount}টি) আগেই যুক্ত ছিল অথবা লিংক কাজ করছিল না। আবার চেষ্টা করুন।`
          : 'কোনো নতুন বৈধ ফ্রি অ্যাপ যুক্ত করা যায়নি।';
      await saveAiAppsConfig({
        lastRunAt: Date.now(),
        lastStatus: 'partial',
        lastMessage: msg,
        recentLogs: [
          { at: Date.now(), generated: 0, iconsFound: 0, status: 'partial', message: msg, names: [] },
          ...cfg.recentLogs,
        ],
      });
      return {
        ok: false,
        status: 'partial',
        message: msg,
        generatedCount: 0,
        iconsFound: 0,
        skippedCount,
        sources,
        apps: [],
      };
    }

    invalidateStoreAppsSeoCache();

    const updatedByPlatform: Record<string, number> = { ...cfg.todayByPlatform };
    for (const a of createdApps) {
      updatedByPlatform[a.platform] = (updatedByPlatform[a.platform] || 0) + 1;
    }
    const updatedToday = cfg.todayGeneratedCount + createdApps.length;
    const updSuffix = updatedExistingCount > 0 ? ` ও ${updatedExistingCount}টি পুরনো অ্যাপ আপডেট` : '';
    const msg = `✅ ${createdApps.length}টি ফ্রি ও অফিসিয়াল অ্যাপ (${iconsFound}টি আইকনসহ${updSuffix}) স্বয়ংক্রিয়ভাবে ${
      shouldPublish ? 'স্টোরে প্রকাশ' : 'খসড়া সংরক্ষণ'
    } হয়েছে!`;

    await saveAiAppsConfig({
      lastRunAt: Date.now(),
      lastRunDateBd: dateKey,
      todayGeneratedCount: updatedToday,
      todayByPlatform: updatedByPlatform,
      ...(updatedExistingCount > 0
        ? {
            lastVersionCheckAt: Date.now(),
            totalVersionUpdates: (cfg.totalVersionUpdates || 0) + updatedExistingCount,
          }
        : {}),
      lastStatus: 'ok',
      lastMessage: msg,
      recentLogs: [
        {
          at: Date.now(),
          generated: createdApps.length,
          iconsFound,
          status: 'ok',
          message: msg,
          names: createdApps.map((a) => `${a.name} (${a.platform})`),
        },
        ...cfg.recentLogs,
      ],
    });

    return {
      ok: true,
      status: 'ok',
      message: msg,
      generatedCount: createdApps.length,
      iconsFound,
      skippedCount,
      sources,
      apps: createdApps,
    };
  } catch (err: any) {
    const classified = classifyGeminiError(err);
    const cfg = await loadAiAppsConfig().catch(() => DEFAULT_AI_APPS_CONFIG);
    await saveAiAppsConfig({
      lastRunAt: Date.now(),
      lastStatus: 'error',
      lastMessage: classified.messageBn,
      recentLogs: [
        {
          at: Date.now(),
          generated: 0,
          iconsFound: 0,
          status: 'error',
          message: classified.messageBn,
          names: [],
        },
        ...cfg.recentLogs,
      ],
    }).catch(() => {});
    return {
      ok: false,
      status: 'error',
      message: classified.messageBn,
      generatedCount: 0,
      iconsFound: 0,
      skippedCount: 0,
      sources: [],
      apps: [],
    };
  } finally {
    isAppJobRunning = false;
  }
}

export interface AppVersionUpdateResult {
  ok: boolean;
  checkedCount: number;
  updatedCount: number;
  message: string;
  updates: Array<{
    id: string;
    name: string;
    platform: AppPlatform;
    oldVersion: string;
    newVersion: string;
    downloadUrl: string;
    source: 'github' | 'ai_search';
  }>;
}

/**
 * Checks oldest-checked published apps for newer official releases:
 * - GitHub-hosted apps use the GitHub Releases API directly (zero AI quota!).
 * - Non-GitHub apps are batched into one free-tier Gemini Search grounding call (English release notes).
 * Archives replaced releases into `versionHistory` (max 8) and preserves downloadsCount, slug, rating, and iconUrl.
 */
export async function checkAndUpdateAppVersions(options?: {
  limit?: number;
  appId?: string;
}): Promise<AppVersionUpdateResult> {
  if (isAppJobRunning) {
    return {
      ok: false,
      checkedCount: 0,
      updatedCount: 0,
      message: 'এই মুহূর্তে আরেকটি AI অ্যাপ কাজ চলছে। কয়েক সেকেন্ড পর আবার চেষ্টা করুন।',
      updates: [],
    };
  }

  isAppJobRunning = true;
  try {
    const cfg = await loadAiAppsConfig();
    const limit = Math.min(8, Math.max(1, Math.round(Number(options?.limit) || 4)));

    let targets: Record<string, any>[] = [];
    if (options?.appId) {
      const snap = await col(COLLECTIONS.STORE_APPS).doc(options.appId).get();
      if (snap.exists) {
        const obj = docToObject<any>(snap);
        if (obj) targets = [obj];
      }
    } else {
      const snap = await col(COLLECTIONS.STORE_APPS).where('isPublished', '==', true).limit(60).get();
      targets = snap.docs
        .map((d) => docToObject<any>(d))
        .filter((a): a is Record<string, any> => Boolean(a && a.name && a.downloadUrl))
        .sort((a, b) => Number(a.lastVersionCheckedAt || 0) - Number(b.lastVersionCheckedAt || 0))
        .slice(0, limit);
    }

    if (targets.length === 0) {
      return {
        ok: true,
        checkedCount: 0,
        updatedCount: 0,
        message: 'চেক করার মতো কোনো প্রকাশিত অ্যাপ পাওয়া যায়নি।',
        updates: [],
      };
    }

    const updates: AppVersionUpdateResult['updates'] = [];
    const aiBatch: Record<string, any>[] = [];
    const now = Date.now();

    // 1. Direct GitHub Releases check (zero Gemini tokens!)
    for (const app of targets) {
      const gh = parseGitHubRepo(String(app.downloadUrl || ''));
      if (!gh) {
        aiBatch.push(app);
        continue;
      }

      const rel = await fetchGitHubLatestRelease(gh.owner, gh.repo);
      if (rel && compareVersions(rel.version, String(app.version || '')) > 0) {
        const safe = validateSafeExternalUrl(rel.downloadUrl, false, { requireHttps: true });
        if (safe.valid && !isBlockedSpamDomain(safe.url)) {
          const { oldVersion, newVersion } = await applyAppVersionUpdate(app, {
            version: rel.version,
            downloadUrl: safe.url,
            releaseNotes: rel.releaseNotes,
          });
          updates.push({
            id: String(app.id),
            name: String(app.name),
            platform: (VALID_APP_PLATFORMS.includes(app.platform) ? app.platform : 'android') as AppPlatform,
            oldVersion,
            newVersion,
            downloadUrl: safe.url,
            source: 'github',
          });
          continue;
        }
      }
      await col(COLLECTIONS.STORE_APPS).doc(String(app.id)).set({ lastVersionCheckedAt: now }, { merge: true }).catch(() => {});
    }

    // 2. Non-GitHub apps batched into ONE free-tier Gemini Search grounding call (strict English)
    if (aiBatch.length > 0 && isGeminiApiConfigured()) {
      const ai = getGeminiClient();
      if (ai) {
        const listing = aiBatch
          .map(
            (a) =>
              `- id: "${a.id}", name: "${a.name}", developer: "${a.developer || ''}", platform: "${a.platform}", currentVersion: "${a.version || '1.0'}", currentUrl: "${a.downloadUrl}"`
          )
          .join('\n');

        const prompt = `Check Google Search for the latest official stable release versions of these free apps/software:
${listing}

RULES:
- Only report an app in "updates" if you find a genuinely NEWER official stable version than its currentVersion.
- Every "downloadUrl" MUST be a real, official HTTPS download page (official website, GitHub Releases, F-Droid, Play Store, Microsoft Store, Flathub, SourceForge). Never use cracked/mod/spam sites.
- Write "releaseNotes" strictly in clear ENGLISH (1 short sentence). Never use Bengali.

Return ONLY valid JSON:
{
  "updates": [
    {
      "id": "exact id from list above",
      "latestVersion": "e.g. 3.0.22 (no leading v)",
      "downloadUrl": "https://official-download-page",
      "fileSize": "optional e.g. 44 MB",
      "releaseNotes": "1 short English sentence summarizing what changed."
    }
  ]
}`;

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          tools: [{ type: 'google_search' }],
          system_instruction:
            'You are an accurate software version checker. Verify official stable release versions via Google Search only. Write releaseNotes strictly in English. Output valid JSON only.',
          generation_config: { thinking_level: 'low' },
          store: false,
        });

        const rawText = String(interaction.output_text || '').trim();
        const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
        const jsonCandidate = fenced ? fenced[1].trim() : rawText;
        let parsed: any = null;
        try {
          parsed = JSON.parse(jsonCandidate);
        } catch {
          const s = jsonCandidate.indexOf('{');
          const e = jsonCandidate.lastIndexOf('}');
          if (s >= 0 && e > s) {
            try {
              parsed = JSON.parse(jsonCandidate.slice(s, e + 1));
            } catch {
              parsed = null;
            }
          }
        }

        const items = Array.isArray(parsed?.updates) ? parsed.updates : [];
        const byId = new Map(aiBatch.map((a) => [String(a.id), a]));
        const touchedIds = new Set<string>();

        for (const item of items) {
          const target = byId.get(String(item?.id || '').trim());
          if (!target) continue;
          const latestVersion = cleanVersionLabel(String(item?.latestVersion || ''));
          if (!latestVersion || compareVersions(latestVersion, String(target.version || '')) <= 0) continue;

          const candidateUrl = String(item?.downloadUrl || target.downloadUrl || '').trim();
          const safe = validateSafeExternalUrl(candidateUrl, false, { requireHttps: true });
          if (!safe.valid || isBlockedSpamDomain(safe.url)) continue;

          const live = await verifyUrlAndExtractIcon(safe.url, !target.iconUrl);
          if (!live.ok || !live.finalUrl) continue;
          const finalSafe = validateSafeExternalUrl(live.finalUrl, false, { requireHttps: true });
          if (!finalSafe.valid || isBlockedSpamDomain(finalSafe.url)) continue;

          const { oldVersion, newVersion } = await applyAppVersionUpdate(target, {
            version: latestVersion,
            downloadUrl: finalSafe.url,
            fileSize: typeof item?.fileSize === 'string' ? item.fileSize : undefined,
            releaseNotes:
              typeof item?.releaseNotes === 'string' && item.releaseNotes.trim()
                ? item.releaseNotes.trim()
                : `Updated to official release v${latestVersion}.`,
            iconUrl: live.iconUrl || undefined,
          });
          touchedIds.add(String(target.id));
          updates.push({
            id: String(target.id),
            name: String(target.name),
            platform: (VALID_APP_PLATFORMS.includes(target.platform) ? target.platform : 'android') as AppPlatform,
            oldVersion,
            newVersion,
            downloadUrl: finalSafe.url,
            source: 'ai_search',
          });
        }

        for (const app of aiBatch) {
          if (!touchedIds.has(String(app.id))) {
            await col(COLLECTIONS.STORE_APPS)
              .doc(String(app.id))
              .set({ lastVersionCheckedAt: now }, { merge: true })
              .catch(() => {});
          }
        }
      }
    }

    if (updates.length > 0) {
      invalidateStoreAppsSeoCache();
    }

    const msg =
      updates.length > 0
        ? `✅ ${targets.length}টি অ্যাপ চেক করে ${updates.length}টির নতুন ভার্সন আপডেট হয়েছে!`
        : `ℹ️ ${targets.length}টি অ্যাপ চেক করা হয়েছে — সবগুলোই সর্বশেষ ভার্সনে আছে।`;

    await saveAiAppsConfig({
      lastVersionCheckAt: now,
      totalVersionUpdates: (cfg.totalVersionUpdates || 0) + updates.length,
      ...(updates.length > 0
        ? {
            lastMessage: msg,
            recentLogs: [
              {
                at: now,
                generated: 0,
                iconsFound: 0,
                status: 'ok',
                message: msg,
                names: updates.map((u) => `${u.name}: v${u.oldVersion} → v${u.newVersion}`),
              },
              ...cfg.recentLogs,
            ],
          }
        : {}),
    }).catch(() => {});

    return {
      ok: true,
      checkedCount: targets.length,
      updatedCount: updates.length,
      message: msg,
      updates,
    };
  } catch (err: any) {
    const classified = classifyGeminiError(err);
    return {
      ok: false,
      checkedCount: 0,
      updatedCount: 0,
      message: classified.messageBn,
      updates: [],
    };
  } finally {
    isAppJobRunning = false;
  }
}

function pickNextPlatform(cfg: AiAppsConfig): AppPlatform {
  const list = cfg.platforms.length > 0 ? cfg.platforms : [...VALID_APP_PLATFORMS];
  const sorted = [...list].sort(
    (a, b) => (cfg.todayByPlatform?.[a] || 0) - (cfg.todayByPlatform?.[b] || 0)
  );
  return sorted[0] || 'android';
}

let appsSchedulerStarted = false;

/**
 * Automatic background scheduler for AI App Store curation & version release tracking.
 * Runs every 15 minutes (gentle on free-tier Gemini limits):
 * - Discovers new free, official, English-only apps up to daily quota.
 * - Automatically checks oldest-checked apps for newer official releases & archives previous versions.
 */
export function startAiAppsScheduler(): void {
  if (appsSchedulerStarted) return;
  appsSchedulerStarted = true;

  const tick = async () => {
    try {
      const cfg = await loadAiAppsConfig();
      if (!cfg.enabled) return;

      const { hour } = getBdNowParts();
      if (hour < 9) return;

      const remaining = cfg.dailyCount - cfg.todayGeneratedCount;
      const versionGapMs = 60 * 60 * 1000;
      const needsVersionCheck = !cfg.lastVersionCheckAt || Date.now() - cfg.lastVersionCheckAt >= versionGapMs;

      // If daily discovery quota is full (or AI key isn't set, GitHub check still works!), run version check
      if (remaining <= 0 || !isGeminiApiConfigured()) {
        if (needsVersionCheck) {
          await checkAndUpdateAppVersions({ limit: 4 });
        }
        return;
      }

      // Periodically check versions once today's first new app has been published (every 2 hours)
      const periodicVersionDue =
        cfg.todayGeneratedCount > 0 &&
        (!cfg.lastVersionCheckAt || Date.now() - cfg.lastVersionCheckAt >= 2 * 60 * 60 * 1000);
      if (periodicVersionDue) {
        await checkAndUpdateAppVersions({ limit: 4 });
        return;
      }

      // Keep at least 25 minutes between automatic app discovery runs (45 min in spread mode)
      const minGapMs = cfg.scheduleMode === 'batch' ? 20 * 60 * 1000 : 45 * 60 * 1000;
      if (cfg.lastRunAt && Date.now() - cfg.lastRunAt < minGapMs) return;

      const nextPlatform = pickNextPlatform(cfg);
      const batchSize = cfg.scheduleMode === 'batch' ? Math.min(2, remaining) : 1;

      await discoverAndPublishFreeApps({
        count: batchSize,
        platform: nextPlatform,
        autoPublish: cfg.autoPublish,
        fetchIcons: cfg.fetchIcons,
        isScheduled: true,
      });
    } catch (err: any) {
      console.warn('⚠️ AI Apps scheduler tick warning:', err?.message || err);
    }
  };

  setTimeout(() => {
    tick().catch(() => {});
  }, 90 * 1000).unref?.();
  setInterval(() => {
    tick().catch(() => {});
  }, 15 * 60 * 1000).unref?.();
}
