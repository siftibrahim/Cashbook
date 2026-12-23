import express, { Request, Response } from 'express';
import { COLLECTIONS, FieldValue, col, docToObject } from '../db';
import { loadDownloaderSettings } from './downloaderRoutes';
import { validateSafeExternalUrl, validateSafeImageUrl } from './appsRoutes';
import {
  BrandCorner,
  brandNewsImageBuffer,
  fetchSafeImageBuffer,
  isPublicRemoteImageUrl,
} from '../utils/brandNewsImage';

const router = express.Router();

export const DEFAULT_NEWS_CATEGORIES: string[] = [
  'বাংলাদেশ',
  'আন্তর্জাতিক',
  'প্রযুক্তি',
  'ব্যবসা ও অর্থনীতি',
  'খেলা',
  'বিনোদন',
  'জীবনযাপন',
  'মতামত',
  'টিপস ও টিউটোরিয়াল',
  'চাকরি',
];

export function sanitizeNewsCategories(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of list) {
    const label = String(item || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(label);
    if (cleaned.length >= 30) break;
  }
  return cleaned.length > 0 ? cleaned : [...DEFAULT_NEWS_CATEGORIES];
}

export function slugifyNewsTitle(title: string, suffix = ''): string {
  const ascii = String(title || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const cleanSuffix = String(suffix || Date.now().toString(36)).toLowerCase().replace(/[^a-z0-9]/g, '').slice(-6);
  if (ascii.length >= 4) {
    return `${ascii}-${cleanSuffix}`;
  }
  return `news-${cleanSuffix}`;
}

export function sanitizeTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((t) => String(t || '').trim().replace(/^#+/, '').slice(0, 32))
      .filter(Boolean)
      .slice(0, 10);
  }
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((t) => t.trim().replace(/^#+/, '').slice(0, 32))
      .filter(Boolean)
      .slice(0, 10);
  }
  return [];
}

export interface PublicNewsDto {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  content: string;
  coverImageUrl: string;
  coverMediaId?: string;
  imageCaption: string;
  author: string;
  tags: string[];
  isFeatured: boolean;
  isBreaking: boolean;
  isAiGenerated?: boolean;
  sourceCitations?: Array<{ url: string; title: string }>;
  viewsCount: number;
  publishedAt: number;
  updatedAt: number;
}

const SAFE_RASTER_DATA_URL_RE = /^data:image\/(webp|png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/i;

export function validateNewsCoverImage(rawUrl: unknown): { valid: boolean; url: string; error?: string } {
  const s = String(rawUrl || '').trim();
  if (/^\/api\/news\/[A-Za-z0-9_%-]+\/image$/i.test(s)) {
    return { valid: true, url: s };
  }
  return validateSafeImageUrl(rawUrl, { allowEmpty: true, maxDataBytes: 220 * 1024 });
}

export function toPublicNewsDto(raw: Record<string, any>): PublicNewsDto {
  const safeImg = validateNewsCoverImage(raw.coverImageUrl);
  const coverMediaId = String(raw.coverMediaId || '').trim();
  const slug = String(raw.slug || raw.id || '');
  const resolvedCover = coverMediaId
    ? `/api/news/${encodeURIComponent(slug)}/image`
    : safeImg.valid
    ? safeImg.url
    : '';
  const ts = Number(raw.publishedAt || raw.createdAt || raw.updatedAt || Date.now());
  return {
    id: String(raw.id || ''),
    slug,
    title: String(raw.title || ''),
    category: String(raw.category || DEFAULT_NEWS_CATEGORIES[0]),
    excerpt: String(raw.excerpt || ''),
    content: String(raw.content || ''),
    coverImageUrl: resolvedCover,
    ...(coverMediaId ? { coverMediaId } : {}),
    imageCaption: String(raw.imageCaption || ''),
    author: String(raw.author || 'TwingHisabi ডেস্ক'),
    tags: sanitizeTags(raw.tags),
    isFeatured: Boolean(raw.isFeatured),
    isBreaking: Boolean(raw.isBreaking),
    ...(raw.isAiGenerated ? { isAiGenerated: true } : {}),
    ...(Array.isArray(raw.sourceCitations)
      ? {
          sourceCitations: raw.sourceCitations
            .filter((c: any) => c && typeof c.url === 'string' && /^https?:\/\//i.test(c.url))
            .slice(0, 6)
            .map((c: any) => ({ url: String(c.url), title: String(c.title || '').slice(0, 120) })),
        }
      : {}),
    viewsCount: Math.max(0, Number(raw.viewsCount) || 0),
    publishedAt: ts,
    updatedAt: Number(raw.updatedAt || ts),
  };
}

// Per-IP view counter rate limit (30 / minute)
const viewRateMap = new Map<string, number[]>();
const VIEW_WINDOW_MS = 60 * 1000;
const VIEW_MAX = 30;

setInterval(() => {
  const cutoff = Date.now() - VIEW_WINDOW_MS;
  for (const [k, list] of viewRateMap.entries()) {
    const fresh = list.filter((t) => t > cutoff);
    if (fresh.length === 0) viewRateMap.delete(k);
    else viewRateMap.set(k, fresh);
  }
}, 5 * 60 * 1000).unref?.();

function allowViewHit(req: Request): boolean {
  const ip = String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
    .split(',')[0]
    .trim();
  const now = Date.now();
  const cutoff = now - VIEW_WINDOW_MS;
  const fresh = (viewRateMap.get(ip) || []).filter((t) => t > cutoff);
  if (fresh.length >= VIEW_MAX) {
    viewRateMap.set(ip, fresh);
    return false;
  }
  fresh.push(now);
  viewRateMap.set(ip, fresh);
  return true;
}

// Small in-memory cache (5 min) for SSR SEO article pages & dynamic sitemap
let seoNewsCache: { at: number; list: PublicNewsDto[] } | null = null;
const SEO_CACHE_TTL_MS = 5 * 60 * 1000;

export function invalidateNewsSeoCache() {
  seoNewsCache = null;
}

export async function getCachedPublishedNewsForSeo(): Promise<PublicNewsDto[]> {
  if (seoNewsCache && Date.now() - seoNewsCache.at < SEO_CACHE_TTL_MS) {
    return seoNewsCache.list;
  }
  try {
    const snap = await col(COLLECTIONS.NEWS_POSTS).where('isPublished', '==', true).limit(200).get();
    const list = snap.docs
      .map((d) => docToObject<any>(d))
      .filter((a): a is Record<string, any> => Boolean(a))
      .map(toPublicNewsDto)
      .filter((a) => Boolean(a.title))
      .sort((a, b) => b.publishedAt - a.publishedAt);
    seoNewsCache = { at: Date.now(), list };
    return list;
  } catch {
    return seoNewsCache?.list || [];
  }
}

export async function findPublishedNewsBySlug(slugOrId: string): Promise<PublicNewsDto | null> {
  const key = String(slugOrId || '').trim().toLowerCase();
  if (!key) return null;
  const list = await getCachedPublishedNewsForSeo();
  return list.find((a) => a.slug.toLowerCase() === key || a.id.toLowerCase() === key) || null;
}

/**
 * GET /api/news
 * Lists published news articles for ClipSave News (Prothom Alo–style portal)
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const category = String(req.query.category || 'all').trim();
    const search = String(req.query.q || '').toLowerCase().trim().slice(0, 80);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 60));

    const [newsSnap, dlSettings] = await Promise.all([
      col(COLLECTIONS.NEWS_POSTS).where('isPublished', '==', true).limit(200).get(),
      loadDownloaderSettings(),
    ]);

    const allPosts = newsSnap.docs
      .map((d) => docToObject<any>(d))
      .filter((a): a is Record<string, any> => Boolean(a))
      .map(toPublicNewsDto)
      .filter((a) => Boolean(a.title))
      .sort((a, b) => b.publishedAt - a.publishedAt);

    const configuredCategories = sanitizeNewsCategories(dlSettings.newsCategories);
    const activeSet = new Set<string>();
    allPosts.forEach((p) => {
      if (p.category) activeSet.add(p.category);
    });

    const orderedCategories: string[] = [];
    const seenLow = new Set<string>();
    for (const c of configuredCategories) {
      if (activeSet.has(c) && !seenLow.has(c.toLowerCase())) {
        orderedCategories.push(c);
        seenLow.add(c.toLowerCase());
      }
    }
    for (const ac of activeSet) {
      if (!seenLow.has(ac.toLowerCase())) {
        orderedCategories.push(ac);
        seenLow.add(ac.toLowerCase());
      }
    }

    let posts = [...allPosts];
    if (category && category !== 'all') {
      posts = posts.filter((p) => p.category.toLowerCase() === category.toLowerCase());
    }
    if (search) {
      posts = posts.filter((p) =>
        `${p.title} ${p.excerpt} ${p.category} ${p.author} ${p.tags.join(' ')}`.toLowerCase().includes(search)
      );
    }

    const breakingPosts = allPosts.filter((p) => p.isBreaking).slice(0, 8);
    const trendingPosts = [...allPosts]
      .sort((a, b) => b.viewsCount - a.viewsCount || b.publishedAt - a.publishedAt)
      .slice(0, 6);

    return res.json({
      posts: posts.slice(0, limit),
      total: posts.length,
      breakingPosts,
      trendingPosts,
      categories: orderedCategories,
      allCategories: configuredCategories,
    });
  } catch (err: any) {
    console.error('Public /api/news error:', err);
    return res.status(500).json({ error: 'খবর লোড করতে সমস্যা হয়েছে।' });
  }
});

/**
 * GET /api/news/branded-image?url=<https-url>&pos=tl|bl|tr&download=1
 * Serves the real JPEG photo with the stylish skewed TWING NEWS broadcast emblem
 * permanently baked into the image pixels — so saving/downloading from Chrome or
 * sharing on WhatsApp/Facebook always keeps the TWING NEWS logo intact.
 */
router.get('/branded-image', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    const rawPos = String(req.query.pos || 'tl').toLowerCase();
    const pos: BrandCorner = rawPos === 'bl' ? 'bl' : rawPos === 'tr' ? 'tr' : 'tl';
    const wantDownload = req.query.download === '1';

    if (!rawUrl || !isPublicRemoteImageUrl(rawUrl)) {
      return res.status(400).json({ error: 'অবৈধ ছবির লিংক।' });
    }
    const safeCheck = validateSafeExternalUrl(rawUrl, false, { requireHttps: true });
    if (!safeCheck.valid) {
      return res.status(400).json({ error: 'অনুমোদিত নয় এমন ছবির লিংক।' });
    }

    const cacheKey = `${pos}:${safeCheck.url}`;
    const rawBuf = await fetchSafeImageBuffer(safeCheck.url);
    if (!rawBuf) {
      return res.redirect(302, safeCheck.url);
    }

    const brandedBuf = await brandNewsImageBuffer(rawBuf, pos, cacheKey);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'public, max-age=86400');
    if (wantDownload) {
      res.setHeader('Content-Disposition', 'attachment; filename="twing-news-photo.jpg"');
    }
    res.setHeader('Content-Length', brandedBuf.length);
    return res.status(200).send(brandedBuf);
  } catch (err: any) {
    console.warn('Branded image error:', err?.message || err);
    const fallback = String(req.query.url || '').trim();
    if (fallback && isPublicRemoteImageUrl(fallback)) {
      return res.redirect(302, fallback);
    }
    return res.redirect(302, '/twingsave-og.jpg');
  }
});

/**
 * GET /api/news/:slugOrId/image
 * Serves a real cacheable HTTP image URL with the TWING NEWS logo baked in
 * for Facebook/WhatsApp/Telegram/Google News OpenGraph previews.
 */
router.get('/:slugOrId/image', async (req: Request, res: Response) => {
  try {
    const slugOrId = String(req.params.slugOrId || '').trim();
    const post = await findPublishedNewsBySlug(slugOrId);
    if (!post) {
      return res.redirect(302, '/twingsave-og.jpg');
    }

    let sourceBuf: Buffer | null = null;
    if (post.coverMediaId) {
      const mediaSnap = await col(COLLECTIONS.MEDIA_STORAGE).doc(post.coverMediaId).get();
      if (mediaSnap.exists) {
        const media = mediaSnap.data() || {};
        const b64 = String(media.dataBase64 || '');
        const mime = String(media.mimeType || 'image/png');
        if (b64 && /^image\/(png|jpeg|jpg|webp)$/i.test(mime)) {
          sourceBuf = Buffer.from(b64, 'base64');
        }
      }
    }
    if (!sourceBuf && post.coverImageUrl) {
      const m = SAFE_RASTER_DATA_URL_RE.exec(post.coverImageUrl);
      if (m) {
        sourceBuf = Buffer.from(m[2], 'base64');
      } else {
        const ext = validateSafeExternalUrl(post.coverImageUrl, false, { requireHttps: true });
        if (ext.valid) {
          sourceBuf = await fetchSafeImageBuffer(ext.url);
        }
      }
    }

    if (sourceBuf) {
      const brandedBuf = await brandNewsImageBuffer(sourceBuf, 'bl', `og:${post.id || slugOrId}`);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Content-Length', brandedBuf.length);
      return res.status(200).send(brandedBuf);
    }

    if (post.coverImageUrl) {
      const ext = validateSafeExternalUrl(post.coverImageUrl, false, { requireHttps: true });
      if (ext.valid) return res.redirect(302, ext.url);
    }
    return res.redirect(302, '/twingsave-og.jpg');
  } catch {
    return res.redirect(302, '/twingsave-og.jpg');
  }
});

/**
 * GET /api/news/:slugOrId
 * Returns a single published news article plus related articles and safely increments views
 */
router.get('/:slugOrId', async (req: Request, res: Response) => {
  try {
    const slugOrId = String(req.params.slugOrId || '').trim();
    if (!slugOrId || slugOrId.length > 180 || slugOrId.includes('/')) {
      return res.status(400).json({ error: 'অবৈধ সংবাদ লিংক।' });
    }
    const allList = await getCachedPublishedNewsForSeo();
    const key = slugOrId.toLowerCase();
    const post = allList.find((a) => a.slug.toLowerCase() === key || a.id.toLowerCase() === key);
    if (!post) {
      return res.status(404).json({ error: 'খবরটি পাওয়া যায়নি অথবা বর্তমানে প্রকাশিত নয়।' });
    }

    if (allowViewHit(req) && post.id) {
      col(COLLECTIONS.NEWS_POSTS)
        .doc(post.id)
        .set({ viewsCount: FieldValue.increment(1) }, { merge: true })
        .catch(() => {});
    }

    const sameCat = allList.filter((p) => p.id !== post.id && p.category === post.category);
    const others = allList.filter((p) => p.id !== post.id && p.category !== post.category);
    const related = [...sameCat, ...others].slice(0, 6);

    return res.json({
      post: { ...post, viewsCount: post.viewsCount + 1 },
      related,
    });
  } catch (err: any) {
    console.error('Public GET /api/news/:slug error:', err);
    return res.status(500).json({ error: 'খবরটি লোড করতে সমস্যা হয়েছে।' });
  }
});

export default router;
