import express, { Request, Response } from 'express';
import { COLLECTIONS, FieldValue, col, docToObject } from '../db';
import { loadDownloaderSettings } from './downloaderRoutes';
import { validateSafeExternalUrl, validateSafeImageUrl } from './appsRoutes';
import {
  BrandCorner,
  BrandSize,
  brandNewsImageBuffer,
  cleanPublisherOgImageUrl,
  fetchAndBrandRemoteNewsImage,
  generateOriginalTwingNewsImage,
  getCachedBrandedImage,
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
  cleanImageUrl?: string;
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
  // Always serve via our own /api/news/:slug/image endpoint so browsers & downloads
  // ALWAYS receive the clean, banner-free 3:2 image stamped with TWING NEWS.
  const resolvedCover =
    !coverMediaId && safeImg.valid && safeImg.url.startsWith('/api/news/')
      ? safeImg.url
      : `/api/news/${encodeURIComponent(slug)}/image`;
  const rawClean =
    !coverMediaId && safeImg.valid && /^https:\/\//i.test(safeImg.url)
      ? cleanPublisherOgImageUrl(safeImg.url)
      : '';
  const cleanImageUrl = rawClean && !rawClean.toLowerCase().includes('/og-image/') ? rawClean : '';
  const ts = Number(raw.publishedAt || raw.createdAt || raw.updatedAt || Date.now());
  const rawTitle = String(raw.title || '')
    .replace(/\s*[-–|—:]\s*(প্রথম আলো|Prothom Alo|ঢাকা পোস্ট|Dhaka Post|বিবিসি বাংলা|BBC Bangla|ইত্তেফাক|দৈনিক ইত্তেফাক|কালের কণ্ঠ|সমকাল|যুগান্তর|জাগো নিউজ|Jago News|বাংলা ট্রিবিউন|Bangla Tribune|সময় নিউজ|Somoy News|ডেইলি স্টার|Daily Star|কালবেলা|দেশ রূপান্তর|আজকের পত্রিকা|bdnews24|বিডিনিউজ২৪)\s*$/gi, '')
    .replace(/,?\s*জানাল\s*(বিবিসি বাংলা|প্রথম আলো|ঢাকা পোস্ট|ইত্তেফাক|সমকাল|যুগান্তর|কালের কণ্ঠ|জাগো নিউজ|ডেইলি স্টার|বাংলা ট্রিবিউন)\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    id: String(raw.id || ''),
    slug,
    title: rawTitle || String(raw.title || ''),
    category: String(raw.category || DEFAULT_NEWS_CATEGORIES[0]),
    excerpt: String(raw.excerpt || ''),
    content: String(raw.content || ''),
    coverImageUrl: resolvedCover,
    ...(cleanImageUrl ? { cleanImageUrl } : {}),
    ...(coverMediaId ? { coverMediaId } : {}),
    imageCaption: String(raw.imageCaption || ''),
    author: String(raw.author || 'TwingHisabi ডেস্ক'),
    tags: sanitizeTags(raw.tags),
    isFeatured: Boolean(raw.isFeatured) && Date.now() - ts <= 8 * 60 * 60 * 1000,
    isBreaking: Boolean(raw.isBreaking) && Date.now() - ts <= 6 * 60 * 60 * 1000,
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

// In-memory cache (15 min) for public news feed, SSR SEO pages & sitemap to protect free Firestore quota
let seoNewsCache: { at: number; list: PublicNewsDto[] } | null = null;
const rawCoverUrlMap = new Map<string, string>();
const SEO_CACHE_TTL_MS = 15 * 60 * 1000;

export function invalidateNewsSeoCache() {
  seoNewsCache = null;
  rawCoverUrlMap.clear();
}

export async function getCachedPublishedNewsForSeo(): Promise<PublicNewsDto[]> {
  if (seoNewsCache && Date.now() - seoNewsCache.at < SEO_CACHE_TTL_MS) {
    return seoNewsCache.list;
  }
  try {
    const snap = await col(COLLECTIONS.NEWS_POSTS).where('isPublished', '==', true).limit(200).get();
    const nextRawMap = new Map<string, string>();
    const list = snap.docs
      .map((d) => docToObject<any>(d))
      .filter((a): a is Record<string, any> => Boolean(a))
      .map((raw) => {
        const rawUrl = String(raw.coverImageUrl || '').trim();
        if (raw.id && rawUrl) nextRawMap.set(String(raw.id), rawUrl);
        return toPublicNewsDto(raw);
      })
      .filter((a) => Boolean(a.title))
      .sort((a, b) => b.publishedAt - a.publishedAt);
    if (list.length > 0 || !seoNewsCache) {
      rawCoverUrlMap.clear();
      for (const [k, v] of nextRawMap.entries()) rawCoverUrlMap.set(k, v);
      seoNewsCache = { at: Date.now(), list };
    }
    return seoNewsCache.list;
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

    const [allPosts, dlSettings] = await Promise.all([
      getCachedPublishedNewsForSeo(),
      loadDownloaderSettings(),
    ]);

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

    const BREAKING_WINDOW_MS = 6 * 60 * 60 * 1000;
    const FEATURED_WINDOW_MS = 8 * 60 * 60 * 1000;
    const nowTs = Date.now();

    // Dynamically expire stale breaking/featured flags even on cached items (zero Firestore writes!)
    const freshPosts = posts.map((p) => ({
      ...p,
      isBreaking: Boolean(p.isBreaking) && nowTs - p.publishedAt <= BREAKING_WINDOW_MS,
      isFeatured: Boolean(p.isFeatured) && nowTs - p.publishedAt <= FEATURED_WINDOW_MS,
    }));

    // Auto-promote the newest published story if none are currently featured
    if (freshPosts.length > 0 && !freshPosts.some((p) => p.isFeatured)) {
      freshPosts[0] = { ...freshPosts[0], isFeatured: true };
    }

    const explicitBreaking = allPosts.filter(
      (p) => p.isBreaking && nowTs - p.publishedAt <= BREAKING_WINDOW_MS
    );
    const seenBreak = new Set(explicitBreaking.map((p) => p.id));
    const breakingPosts = [...explicitBreaking];
    // Keep breaking ticker fresh by automatically rotating in the newest stories
    for (const latest of allPosts) {
      if (breakingPosts.length >= 6) break;
      if (seenBreak.has(latest.id)) continue;
      if (nowTs - latest.publishedAt <= 24 * 60 * 60 * 1000 || breakingPosts.length < 3) {
        breakingPosts.push({ ...latest, isBreaking: nowTs - latest.publishedAt <= BREAKING_WINDOW_MS });
        seenBreak.add(latest.id);
      }
    }

    const trendingPosts = [...allPosts]
      .sort((a, b) => b.viewsCount - a.viewsCount || b.publishedAt - a.publishedAt)
      .slice(0, 6);

    posts = freshPosts;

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
    const rawCat = String(req.query.cat || 'বাংলাদেশ').trim();
    const rawSeed = String(req.query.seed || rawUrl || rawCat).trim();
    const rawPos = String(req.query.pos || 'tl').toLowerCase();
    const pos: BrandCorner = rawPos === 'bl' ? 'bl' : rawPos === 'tr' ? 'tr' : 'tl';
    const rawSize = String(req.query.size || 'thumb').toLowerCase();
    const size: BrandSize = rawSize === 'full' ? 'full' : 'thumb';
    const wantDownload = req.query.download === '1';

    let brandedBuf: Buffer;
    let isFallback = false;
    if (!rawUrl || !isPublicRemoteImageUrl(rawUrl)) {
      isFallback = true;
      brandedBuf = await generateOriginalTwingNewsImage({
        category: rawCat,
        seed: rawSeed,
        pos,
        size: wantDownload ? 'full' : size,
      });
    } else {
      const safeCheck = validateSafeExternalUrl(rawUrl, false, { requireHttps: true });
      if (safeCheck.valid) {
        brandedBuf = await fetchAndBrandRemoteNewsImage(safeCheck.url, pos, wantDownload ? 'full' : size, rawCat, rawSeed);
      } else {
        isFallback = true;
        brandedBuf = await generateOriginalTwingNewsImage({ category: rawCat, seed: rawSeed, pos, size: wantDownload ? 'full' : size });
      }
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Twing-Image-Source', isFallback ? 'fallback' : 'story');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    if (wantDownload) {
      res.setHeader('Content-Disposition', 'attachment; filename="twing-news-photo.jpg"');
    }
    res.setHeader('Content-Length', brandedBuf.length);
    return res.status(200).send(brandedBuf);
  } catch {
    const fallbackBuf = await generateOriginalTwingNewsImage({ category: 'বাংলাদেশ', seed: 'fallback', pos: 'tl', size: 'thumb' });
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(fallbackBuf);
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
    const rawPos = String(req.query.pos || 'tl').toLowerCase();
    const pos: BrandCorner = rawPos === 'bl' ? 'bl' : rawPos === 'tr' ? 'tr' : 'tl';
    const rawSize = String(req.query.size || 'thumb').toLowerCase();
    const size: BrandSize = rawSize === 'full' ? 'full' : 'thumb';
    const wantDownload = req.query.download === '1';
    const effectiveSize: BrandSize = wantDownload ? 'full' : size;

    const post = await findPublishedNewsBySlug(slugOrId);
    if (!post) {
      const buf = await generateOriginalTwingNewsImage({ category: 'বাংলাদেশ', seed: slugOrId, pos, size: effectiveSize });
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).send(buf);
    }

    const ogCacheKey = `post:${post.id || slugOrId}:${pos}:${effectiveSize}`;
    const cachedOg = getCachedBrandedImage(ogCacheKey);
    if (cachedOg) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'");
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      if (wantDownload) {
        res.setHeader('Content-Disposition', 'attachment; filename="twing-news-photo.jpg"');
      }
      res.setHeader('Content-Length', cachedOg.length);
      return res.status(200).send(cachedOg);
    }

    let outBuf: Buffer | null = null;
    if (post.coverMediaId) {
      const mediaSnap = await col(COLLECTIONS.MEDIA_STORAGE).doc(post.coverMediaId).get();
      if (mediaSnap.exists) {
        const media = mediaSnap.data() || {};
        const b64 = String(media.dataBase64 || '');
        const mime = String(media.mimeType || 'image/png');
        if (b64 && /^image\/(png|jpeg|jpg|webp)$/i.test(mime)) {
          outBuf = await brandNewsImageBuffer(Buffer.from(b64, 'base64'), pos, ogCacheKey, effectiveSize, false);
        }
      }
    }

    // Fetch clean story photo URL from in-memory map (zero extra Firestore read!)
    if (!outBuf) {
      const rawDocUrl = rawCoverUrlMap.get(post.id) || '';
      const candidateUrl = rawDocUrl && !rawDocUrl.startsWith('/api/news/') ? rawDocUrl : post.coverImageUrl;

      if (candidateUrl && candidateUrl.startsWith('data:image/')) {
        const m = SAFE_RASTER_DATA_URL_RE.exec(candidateUrl);
        if (m) {
          outBuf = await brandNewsImageBuffer(Buffer.from(m[2], 'base64'), pos, ogCacheKey, effectiveSize, false);
        }
      } else if (candidateUrl && isPublicRemoteImageUrl(candidateUrl)) {
        const ext = validateSafeExternalUrl(candidateUrl, false, { requireHttps: true });
        if (ext.valid) {
          outBuf = await fetchAndBrandRemoteNewsImage(ext.url, pos, effectiveSize, post.category, post.slug || post.id);
        }
      }
    }

    if (!outBuf) {
      outBuf = await generateOriginalTwingNewsImage({
        category: post.category,
        seed: post.slug || post.id,
        pos,
        size: effectiveSize,
      });
    }

    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    if (wantDownload) {
      res.setHeader('Content-Disposition', 'attachment; filename="twing-news-photo.jpg"');
    }
    res.setHeader('Content-Length', outBuf.length);
    return res.status(200).send(outBuf);
  } catch {
    const fallbackBuf = await generateOriginalTwingNewsImage({ category: 'বাংলাদেশ', seed: 'fallback', pos: 'tl', size: 'thumb' });
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(fallbackBuf);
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
