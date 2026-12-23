import express, { Request, Response } from 'express';
import net from 'net';
import { COLLECTIONS, FieldValue, col, docToObject } from '../db';
import { loadDownloaderSettings } from './downloaderRoutes';

const router = express.Router();

export type AppPlatform = 'android' | 'windows' | 'mac' | 'linux' | 'web';

export const VALID_APP_PLATFORMS: AppPlatform[] = ['android', 'windows', 'mac', 'linux', 'web'];

export const VALID_LINK_SOURCES = [
  'Official Site',
  'Google Drive',
  'GitHub',
  'MediaFire',
  'Telegram',
  'Dropbox',
  'MEGA',
  'Other',
];

export const DEFAULT_APP_CATEGORIES: string[] = [
  'Tools & Utilities',
  'Video Editing',
  'Video & Media',
  'Social & Messaging',
  'Games',
  'Business & Office',
  'Productivity',
  'Education',
  'Photo & Design',
  'Browser & Internet',
  'Finance',
  'Music & Audio',
  'Security & VPN',
  'Shopping',
  'Health & Lifestyle',
  'News & Reading',
];

export function sanitizeAppCategories(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of list) {
    const label = String(item || '').trim().replace(/\s+/g, ' ').slice(0, 50);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(label);
    if (cleaned.length >= 40) break;
  }
  return cleaned.length > 0 ? cleaned : [...DEFAULT_APP_CATEGORIES];
}

function isPrivateOrRawIpHostname(hostname: string): boolean {
  const low = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (!low || low === 'localhost' || low === '127.0.0.1' || low === '::1' || low.endsWith('.local')) {
    return true;
  }
  // Block raw IPv4/IPv6 download hosts (common cause of browser Safe Browsing blocks)
  if (net.isIP(low) !== 0) {
    return true;
  }
  return false;
}

export function validateSafeExternalUrl(
  rawUrl: unknown,
  allowEmpty = false,
  options: { requireHttps?: boolean } = {}
): { valid: boolean; url: string; error?: string } {
  const { requireHttps = false } = options;
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return allowEmpty ? { valid: true, url: '' } : { valid: false, url: '', error: 'বৈধ ডাউনলোড লিংক (https://...) প্রদান করুন।' };
  }
  if (trimmed.length > 1200) {
    return { valid: false, url: '', error: 'লিংকটি অনেক বেশি বড় (সর্বোচ্চ ১২০০ অক্ষর)।' };
  }
  try {
    const parsed = new URL(trimmed);
    if (requireHttps) {
      if (parsed.protocol !== 'https:') {
        return { valid: false, url: '', error: 'ব্রাউজার ব্লক এড়াতে শুধুমাত্র সুরক্ষিত https:// লিংক ব্যবহার করুন।' };
      }
    } else if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, url: '', error: 'শুধুমাত্র https:// বা http:// লিংক গ্রহণযোগ্য।' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, url: '', error: 'ইউজারনেম/পাসওয়ার্ডযুক্ত লিংক অনুমোদিত নয়।' };
    }
    if (isPrivateOrRawIpHostname(parsed.hostname)) {
      return { valid: false, url: '', error: 'সরাসরি আইপি বা প্রাইভেট লোকালহোস্ট লিংক অনুমোদিত নয়।' };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, url: '', error: 'সঠিক লিংক দিন (যেমন: https://example.com/app.apk)।' };
  }
}

export function detectLinkSource(urlStr: string): string {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    if (host.includes('drive.google.com')) return 'Google Drive';
    if (host.includes('github.com') || host.includes('githubusercontent.com')) return 'GitHub';
    if (host.includes('mediafire.com')) return 'MediaFire';
    if (host.includes('t.me') || host.includes('telegram.')) return 'Telegram';
    if (host.includes('dropbox.com')) return 'Dropbox';
    if (host.includes('mega.nz') || host.includes('mega.co.nz')) return 'MEGA';
    return 'Official Site';
  } catch {
    return 'Other';
  }
}

export function normalizeImageUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    // Convert Google Drive file view links to direct image thumbnail URL
    if (parsed.hostname.toLowerCase() === 'drive.google.com') {
      const m = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
      if (m && m[1]) {
        return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w512`;
      }
    }
    return parsed.toString();
  } catch {
    return urlStr;
  }
}

const SAFE_RASTER_DATA_URL_RE = /^data:image\/(webp|png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i;

export function validateSafeImageUrl(
  rawUrl: unknown,
  options: { allowEmpty?: boolean; maxDataBytes?: number } = {}
): { valid: boolean; url: string; error?: string } {
  const { allowEmpty = true, maxDataBytes = 90 * 1024 } = options;
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return allowEmpty ? { valid: true, url: '' } : { valid: false, url: '', error: 'ছবির লিংক বা আপলোড প্রদান করুন।' };
  }
  if (trimmed.toLowerCase().startsWith('data:')) {
    const m = SAFE_RASTER_DATA_URL_RE.exec(trimmed);
    if (!m) {
      return { valid: false, url: '', error: 'শুধুমাত্র WebP, PNG বা JPG ছবি আপলোড করা যাবে (SVG নয়)।' };
    }
    const approxBytes = Math.ceil((m[2].length * 3) / 4);
    if (approxBytes > maxDataBytes) {
      return {
        valid: false,
        url: '',
        error: `ছবিটি অনেক বড় (সর্বোচ্চ ${Math.round(maxDataBytes / 1024)} KB)। অনুগ্রহ করে আপলোড বাটন ব্যবহার করে অটো-কমপ্রেস করুন।`,
      };
    }
    return { valid: true, url: `data:image/${m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase()};base64,${m[2]}` };
  }
  const extCheck = validateSafeExternalUrl(trimmed, allowEmpty);
  if (!extCheck.valid) return extCheck;
  return { valid: true, url: normalizeImageUrl(extCheck.url) };
}

export function normalizeDownloadUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    // Convert standard Google Drive file view links to direct download URL
    if (parsed.hostname.toLowerCase() === 'drive.google.com') {
      const m = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
      if (m && m[1]) {
        return `https://drive.google.com/uc?export=download&id=${m[1]}`;
      }
    }
    return parsed.toString();
  } catch {
    return urlStr;
  }
}

export function slugifyAppName(name: string): string {
  const base = String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  return base || `app-${Date.now().toString(36)}`;
}

// Per-IP download click counter rate limit (30 / minute)
const dlRateMap = new Map<string, number[]>();
const DL_WINDOW_MS = 60 * 1000;
const DL_MAX = 30;

setInterval(() => {
  const cutoff = Date.now() - DL_WINDOW_MS;
  for (const [k, list] of dlRateMap.entries()) {
    const fresh = list.filter((t) => t > cutoff);
    if (fresh.length === 0) dlRateMap.delete(k);
    else dlRateMap.set(k, fresh);
  }
}, 5 * 60 * 1000).unref?.();

function allowDownloadHit(req: Request): boolean {
  const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const cutoff = now - DL_WINDOW_MS;
  const fresh = (dlRateMap.get(ip) || []).filter((t) => t > cutoff);
  if (fresh.length >= DL_MAX) {
    dlRateMap.set(ip, fresh);
    return false;
  }
  fresh.push(now);
  dlRateMap.set(ip, fresh);
  return true;
}

export function toPublicAppDto(raw: Record<string, any>) {
  const safeDl = validateSafeExternalUrl(raw.downloadUrl, false, { requireHttps: true });
  const safeIcon = validateSafeImageUrl(raw.iconUrl, { allowEmpty: true, maxDataBytes: 120 * 1024 });
  const screenshots = Array.isArray(raw.screenshotUrls)
    ? raw.screenshotUrls
        .map((u) => validateSafeImageUrl(u, { allowEmpty: true, maxDataBytes: 220 * 1024 }))
        .filter((r) => r.valid && r.url)
        .map((r) => r.url)
        .slice(0, 6)
    : [];

  const versionHistory = Array.isArray(raw.versionHistory)
    ? raw.versionHistory
        .map((entry: any) => {
          if (!entry || typeof entry !== 'object') return null;
          const ver = String(entry.version || '').trim().slice(0, 35);
          const safeHistUrl = validateSafeExternalUrl(entry.downloadUrl, false, { requireHttps: true });
          if (!ver || !safeHistUrl.valid) return null;
          return {
            version: ver,
            downloadUrl: normalizeDownloadUrl(safeHistUrl.url),
            updatedAt: Number(entry.updatedAt || 0),
            ...(entry.releaseNotes
              ? { releaseNotes: String(entry.releaseNotes).trim().slice(0, 300) }
              : {}),
          };
        })
        .filter((e): e is NonNullable<typeof e> => Boolean(e))
        .slice(0, 8)
    : [];

  return {
    id: String(raw.id || ''),
    slug: String(raw.slug || raw.id || ''),
    name: String(raw.name || ''),
    developer: String(raw.developer || 'Verified Publisher'),
    platform: VALID_APP_PLATFORMS.includes(raw.platform) ? raw.platform : 'android',
    category: String(raw.category || 'Tools & Utilities'),
    version: String(raw.version || '1.0'),
    fileSize: String(raw.fileSize || ''),
    shortDescription: String(raw.shortDescription || ''),
    fullDescription: String(raw.fullDescription || ''),
    releaseNotes: String(raw.releaseNotes || '').trim().slice(0, 600),
    versionHistory,
    lastVersionCheckedAt: Number(raw.lastVersionCheckedAt || 0),
    iconUrl: safeIcon.valid ? safeIcon.url : '',
    screenshotUrls: screenshots,
    downloadUrl: safeDl.valid ? normalizeDownloadUrl(safeDl.url) : '',
    originalUrl: safeDl.valid ? safeDl.url : '',
    linkSource: String(raw.linkSource || detectLinkSource(raw.downloadUrl || '')),
    rating: Math.min(5, Math.max(1, Number(raw.rating) || 4.8)),
    downloadsCount: Math.max(0, Number(raw.downloadsCount) || 0),
    isFeatured: Boolean(raw.isFeatured),
    updatedAt: Number(raw.updatedAt || raw.createdAt || 0),
  };
}

// Small in-memory cache (5 min) for SSR SEO pages & dynamic sitemap so crawlers never spike Firestore reads
let seoAppsCache: { at: number; list: ReturnType<typeof toPublicAppDto>[] } | null = null;
const SEO_CACHE_TTL_MS = 5 * 60 * 1000;

export function invalidateStoreAppsSeoCache() {
  seoAppsCache = null;
}

export async function getCachedPublishedAppsForSeo(): Promise<ReturnType<typeof toPublicAppDto>[]> {
  if (seoAppsCache && Date.now() - seoAppsCache.at < SEO_CACHE_TTL_MS) {
    return seoAppsCache.list;
  }
  try {
    const snap = await col(COLLECTIONS.STORE_APPS).where('isPublished', '==', true).limit(200).get();
    const list = snap.docs
      .map((d) => docToObject<any>(d))
      .filter((a): a is Record<string, any> => Boolean(a))
      .map(toPublicAppDto)
      .filter((a) => Boolean(a.downloadUrl));
    seoAppsCache = { at: Date.now(), list };
    return list;
  } catch {
    return seoAppsCache?.list || [];
  }
}

export async function findPublishedAppBySlug(slugOrId: string) {
  const key = String(slugOrId || '').trim().toLowerCase();
  if (!key) return null;
  const list = await getCachedPublishedAppsForSeo();
  return list.find((a) => a.slug.toLowerCase() === key || a.id.toLowerCase() === key) || null;
}

/**
 * GET /api/apps
 * Lists ONLY published apps for ClipSave App & Software Store (Play Store UI)
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const platform = String(req.query.platform || 'all').toLowerCase().trim();
    const category = String(req.query.category || 'all').trim();
    const search = String(req.query.q || '').toLowerCase().trim().slice(0, 80);

    const [appsSnap, dlSettings] = await Promise.all([
      col(COLLECTIONS.STORE_APPS).where('isPublished', '==', true).limit(200).get(),
      loadDownloaderSettings(),
    ]);

    let apps = appsSnap.docs
      .map((d) => docToObject<any>(d))
      .filter((a): a is Record<string, any> => Boolean(a))
      .map(toPublicAppDto)
      .filter((a) => Boolean(a.downloadUrl));

    const configuredCategories = sanitizeAppCategories(dlSettings.appCategories);
    const activeSet = new Set<string>();
    apps.forEach((a) => {
      if (a.category) activeSet.add(a.category);
    });

    // Order active categories according to configured order first, then any extra app categories
    const orderedCategories: string[] = [];
    const pushedLower = new Set<string>();
    for (const c of configuredCategories) {
      const match = Array.from(activeSet).find((ac) => ac.toLowerCase() === c.toLowerCase());
      if (match && !pushedLower.has(match.toLowerCase())) {
        orderedCategories.push(match);
        pushedLower.add(match.toLowerCase());
      }
    }
    for (const ac of Array.from(activeSet).sort()) {
      if (!pushedLower.has(ac.toLowerCase())) {
        orderedCategories.push(ac);
        pushedLower.add(ac.toLowerCase());
      }
    }

    if (platform !== 'all' && VALID_APP_PLATFORMS.includes(platform as AppPlatform)) {
      apps = apps.filter((a) => a.platform === platform);
    }
    if (category && category !== 'all') {
      apps = apps.filter((a) => a.category.toLowerCase() === category.toLowerCase());
    }
    if (search) {
      apps = apps.filter((a) =>
        `${a.name} ${a.developer} ${a.category} ${a.shortDescription} ${a.platform}`.toLowerCase().includes(search)
      );
    }

    apps.sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      if (b.downloadsCount !== a.downloadsCount) return b.downloadsCount - a.downloadsCount;
      return b.updatedAt - a.updatedAt;
    });

    const countdownSec = Math.min(15, Math.max(5, Number(dlSettings.appDownloadCountdownSec) || 10));

    return res.json({
      apps,
      categories: orderedCategories,
      allCategories: configuredCategories,
      countdownSec,
    });
  } catch (err: any) {
    console.error('Public /api/apps error:', err);
    return res.status(500).json({ error: 'অ্যাপ তালিকা লোড করতে সমস্যা হয়েছে।' });
  }
});

/**
 * POST /api/apps/:id/download
 * Increments download count safely and returns the validated external download URL
 */
router.post('/:id/download', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id || id.length > 160 || id.includes('/')) {
      return res.status(400).json({ error: 'অবৈধ অ্যাপ আইডি।' });
    }

    const docRef = col(COLLECTIONS.STORE_APPS).doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      return res.status(404).json({ error: 'অ্যাপটি পাওয়া যায়নি।' });
    }
    const data = snap.data() || {};
    if (!data.isPublished) {
      return res.status(404).json({ error: 'অ্যাপটি বর্তমানে প্রকাশিত নয়।' });
    }

    const check = validateSafeExternalUrl(data.downloadUrl, false, { requireHttps: true });
    if (!check.valid) {
      return res.status(400).json({ error: 'ডাউনলোড লিংকটি বর্তমানে কার্যকর বা সুরক্ষিত (HTTPS) নয়।' });
    }

    if (allowDownloadHit(req)) {
      await docRef.set({ downloadsCount: FieldValue.increment(1) }, { merge: true }).catch(() => {});
    }

    return res.json({
      ok: true,
      downloadUrl: normalizeDownloadUrl(check.url),
      originalUrl: check.url,
    });
  } catch (err: any) {
    console.error('POST /api/apps/:id/download error:', err);
    return res.status(500).json({ error: 'ডাউনলোড শুরু করতে সমস্যা হয়েছে।' });
  }
});

/**
 * GET /api/apps/:slugOrId/icon
 * Serves a real cacheable HTTP image URL for Google Search / OpenGraph / JSON-LD structured data
 * without needing any extra Firestore document or storage bucket!
 */
router.get('/:slugOrId/icon', async (req: Request, res: Response) => {
  try {
    const slugOrId = String(req.params.slugOrId || '').trim();
    const app = await findPublishedAppBySlug(slugOrId);
    if (!app || !app.iconUrl) {
      return res.redirect(302, '/twingsave-icon-192.png');
    }
    const m = SAFE_RASTER_DATA_URL_RE.exec(app.iconUrl);
    if (m) {
      const mime = m[1].toLowerCase() === 'jpg' ? 'image/jpeg' : `image/${m[1].toLowerCase()}`;
      const buf = Buffer.from(m[2], 'base64');
      res.setHeader('Content-Type', mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Content-Length', buf.length);
      return res.status(200).send(buf);
    }
    if (app.iconUrl.startsWith('https://')) {
      return res.redirect(302, app.iconUrl);
    }
    return res.redirect(302, '/twingsave-icon-192.png');
  } catch {
    return res.redirect(302, '/twingsave-icon-192.png');
  }
});

export default router;
