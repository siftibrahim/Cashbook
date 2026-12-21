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

function isPrivateHostname(hostname: string): boolean {
  const low = hostname.toLowerCase().trim();
  if (!low || low === 'localhost' || low === '127.0.0.1' || low === '::1' || low.endsWith('.local')) {
    return true;
  }
  if (net.isIP(low) === 4) {
    const [a, b] = low.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function validateSafeExternalUrl(rawUrl: unknown, allowEmpty = false): { valid: boolean; url: string; error?: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return allowEmpty ? { valid: true, url: '' } : { valid: false, url: '', error: 'বৈধ ডাউনলোড লিংক (https://...) প্রদান করুন।' };
  }
  if (trimmed.length > 1200) {
    return { valid: false, url: '', error: 'লিংকটি অনেক বেশি বড় (সর্বোচ্চ ১২০০ অক্ষর)।' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, url: '', error: 'শুধুমাত্র https:// বা http:// লিংক গ্রহণযোগ্য।' };
    }
    if (isPrivateHostname(parsed.hostname)) {
      return { valid: false, url: '', error: 'প্রাইভেট বা লোকালহোস্ট লিংক অনুমোদিত নয়।' };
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

function toPublicAppDto(raw: Record<string, any>) {
  const safeDl = validateSafeExternalUrl(raw.downloadUrl);
  const safeIcon = validateSafeExternalUrl(raw.iconUrl, true);
  const screenshots = Array.isArray(raw.screenshotUrls)
    ? raw.screenshotUrls
        .map((u) => validateSafeExternalUrl(u, true))
        .filter((r) => r.valid && r.url)
        .map((r) => r.url)
        .slice(0, 6)
    : [];

  return {
    id: String(raw.id || ''),
    slug: String(raw.slug || raw.id || ''),
    name: String(raw.name || ''),
    developer: String(raw.developer || 'Verified Publisher'),
    platform: VALID_APP_PLATFORMS.includes(raw.platform) ? raw.platform : 'android',
    category: String(raw.category || 'Tools'),
    version: String(raw.version || '1.0'),
    fileSize: String(raw.fileSize || ''),
    shortDescription: String(raw.shortDescription || ''),
    fullDescription: String(raw.fullDescription || ''),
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

    const check = validateSafeExternalUrl(data.downloadUrl);
    if (!check.valid) {
      return res.status(400).json({ error: 'ডাউনলোড লিংকটি বর্তমানে কার্যকর নয়।' });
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

export default router;
