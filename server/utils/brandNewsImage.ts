import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

export type BrandCorner = 'tl' | 'bl' | 'tr';
export type BrandSize = 'thumb' | 'full';

const MAX_CACHE_ENTRIES = 160;
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CONCURRENT_JOBS = 4;

const brandedCache = new Map<string, { buf: Buffer; at: number }>();
const rawBgCache = new Map<string, Buffer>();
const inFlightMap = new Map<string, Promise<Buffer | null>>();

let activeJobs = 0;
const waitQueue: Array<() => void> = [];

function acquireJobSlot(): Promise<void> {
  if (activeJobs < MAX_CONCURRENT_JOBS) {
    activeJobs++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeJobs++;
      resolve();
    });
  });
}

function releaseJobSlot(): void {
  activeJobs = Math.max(0, activeJobs - 1);
  const next = waitQueue.shift();
  if (next) next();
}

export function getCachedBrandedImage(key: string): Buffer | null {
  const hit = brandedCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    brandedCache.delete(key);
    return null;
  }
  brandedCache.delete(key);
  brandedCache.set(key, hit);
  return hit.buf;
}

function cacheSet(key: string, buf: Buffer): void {
  if (brandedCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = brandedCache.keys().next().value;
    if (oldestKey) brandedCache.delete(oldestKey);
  }
  brandedCache.set(key, { buf, at: Date.now() });
}

/**
 * Given a newspaper og:image URL (e.g. Dhaka Post's pre-branded share card),
 * returns an ordered list of candidate URLs: clean unwatermarked original FIRST,
 * then original URL marked for aggressive bottom-banner cropping.
 */
export function getNewsPhotoCandidates(rawUrl?: string): Array<{ url: string; needsBannerStrip: boolean }> {
  const s = String(rawUrl || '').trim();
  if (!s || !/^https:\/\//i.test(s)) return [];
  const candidates: Array<{ url: string; needsBannerStrip: boolean }> = [];

  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();

    // Dhaka Post hosts clean 1280x720 originals when "/og-image/" and "?cid=..." are stripped!
    if (host.includes('dhakapost.com') && u.pathname.includes('/og-image/')) {
      const cleanPath = u.pathname.replace('/og-image/', '/');
      candidates.push({ url: `https://${host}${cleanPath}`, needsBannerStrip: false });
      candidates.push({ url: s, needsBannerStrip: true });
      return candidates;
    }

    const isLikelyBrandedOg =
      u.pathname.toLowerCase().includes('/og-image/') ||
      u.pathname.toLowerCase().includes('/og_image/') ||
      u.pathname.toLowerCase().includes('/social-card/') ||
      host.includes('dhakapost.com') ||
      host.includes('jagonews24.com') ||
      host.includes('ittefaq.com.bd') ||
      host.includes('kalbela.com') ||
      host.includes('somoynews.tv') ||
      host.includes('jugantor.com') ||
      host.includes('samakal.com') ||
      host.includes('kalerkantho.com') ||
      host.includes('prothomalo.com');

    candidates.push({ url: s, needsBannerStrip: isLikelyBrandedOg });
  } catch {
    return [];
  }

  return candidates;
}

export function cleanPublisherOgImageUrl(rawUrl?: string): string {
  const list = getNewsPhotoCandidates(rawUrl);
  return list.length > 0 ? list[0].url : String(rawUrl || '').trim();
}

export function getCategoryBgKey(category?: string): string {
  const c = String(category || '').toLowerCase();
  if (c.includes('বাংলাদেশ') || c.includes('জাতীয়') || c.includes('রাজনীতি') || c.includes('bangladesh')) return 'bangladesh';
  if (c.includes('আন্তর্জাতিক') || c.includes('বিশ্ব') || c.includes('world') || c.includes('international')) return 'world';
  if (c.includes('প্রযুক্তি') || c.includes('বিজ্ঞান') || c.includes('tech')) return 'tech';
  if (c.includes('ব্যবসা') || c.includes('অর্থনীতি') || c.includes('বাণিজ্য') || c.includes('business') || c.includes('economy')) return 'business';
  if (c.includes('খেলা') || c.includes('ক্রিকেট') || c.includes('ফুটবল') || c.includes('sport')) return 'sports';
  if (c.includes('বিনোদন') || c.includes('সিনেমা') || c.includes('নাটক') || c.includes('entertainment')) return 'entertainment';
  if (c.includes('জীবনযাপন') || c.includes('স্বাস্থ্য') || c.includes('ভ্রমণ') || c.includes('lifestyle')) return 'lifestyle';
  if (c.includes('মতামত') || c.includes('সম্পাদকীয়') || c.includes('opinion')) return 'opinion';
  if (c.includes('টিপস') || c.includes('টিউটোরিয়াল') || c.includes('tips') || c.includes('tutorial')) return 'tips';
  if (c.includes('চাকরি') || c.includes('ক্যারিয়ার') || c.includes('job') || c.includes('career')) return 'jobs';
  return 'bangladesh';
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function loadCategoryBackgroundBuffer(key: string): Buffer | null {
  const cached = rawBgCache.get(key);
  if (cached) return cached;
  const candidates = [
    path.join(process.cwd(), 'public', 'assets', 'news-bg', `${key}.jpg`),
    path.join(process.cwd(), 'dist', 'assets', 'news-bg', `${key}.jpg`),
    path.join(process.cwd(), 'public', 'assets', 'news-bg', 'bangladesh.jpg'),
  ];
  for (const fp of candidates) {
    try {
      if (fs.existsSync(fp)) {
        const buf = fs.readFileSync(fp);
        rawBgCache.set(key, buf);
        return buf;
      }
    } catch {
      // continue
    }
  }
  return null;
}

function buildTwingNewsBadgeSvg(badgeW: number): { svg: Buffer; width: number; height: number } {
  const baseW = 224;
  const baseH = 42;
  const width = Math.max(128, Math.min(340, Math.round(badgeW)));
  const height = Math.round((width / baseW) * baseH);

  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${baseW} ${baseH}">
  <defs>
    <linearGradient id="twBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1e293b" stop-opacity="1"/>
      <stop offset="55%" stop-color="#0f172a" stop-opacity="1"/>
      <stop offset="100%" stop-color="#020617" stop-opacity="1"/>
    </linearGradient>
    <linearGradient id="newsBg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#e11d48"/>
      <stop offset="50%" stop-color="#cc0000"/>
      <stop offset="100%" stop-color="#991b1b"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <filter id="shadow" x="-10%" y="-20%" width="125%" height="150%">
      <feDropShadow dx="0" dy="2" stdDeviation="2.6" flood-color="#000000" flood-opacity="0.78"/>
    </filter>
    <clipPath id="badgeClip">
      <polygon points="10,4 218,4 210,38 2,38"/>
    </clipPath>
  </defs>

  <g filter="url(#shadow)">
    <g clip-path="url(#badgeClip)">
      <rect x="0" y="0" width="130" height="42" fill="url(#twBg)"/>
      <polygon points="124,0 224,0 224,42 116,42" fill="url(#newsBg)"/>
      <line x1="124" y1="0" x2="116" y2="42" stroke="#facc15" stroke-width="1.8" stroke-opacity="0.9"/>
      <rect x="12" y="4" width="198" height="2" fill="url(#shine)"/>
    </g>
    <polygon points="10,4 218,4 210,38 2,38" fill="none" stroke="#facc15" stroke-width="1.7" stroke-opacity="0.92"/>
    <circle cx="24" cy="21" r="4.3" fill="#facc15"/>
    <circle cx="24" cy="21" r="6.8" fill="#facc15" fill-opacity="0.28"/>
    <text x="37" y="26.8" font-family="DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif" font-size="17.5" font-weight="900" letter-spacing="2.1" fill="#ffffff">TWING</text>
    <text x="130" y="26.8" font-family="DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif" font-size="17.5" font-weight="900" letter-spacing="1.7" fill="#fef08a">NEWS</text>
  </g>
</svg>`;

  return { svg: Buffer.from(svgStr), width, height };
}

function buildSubtleBroadcastOverlaySvg(w: number, h: number): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="vignette" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#020617" stop-opacity="0.22"/>
      <stop offset="50%" stop-color="#020617" stop-opacity="0"/>
      <stop offset="100%" stop-color="#020617" stop-opacity="0.34"/>
    </linearGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#vignette)"/>
  <line x1="0" y1="${h - 3}" x2="${w}" y2="${h - 3}" stroke="#facc15" stroke-width="3" stroke-opacity="0.78"/>
</svg>`;
  return Buffer.from(svg);
}

/**
 * Fallback 100% original TWING NEWS 3:2 studio category artwork (used ONLY when remote story photo is blocked/403).
 */
export async function generateOriginalTwingNewsImage(options: {
  category?: string;
  seed?: string;
  pos?: BrandCorner;
  size?: BrandSize;
}): Promise<Buffer> {
  const key = getCategoryBgKey(options.category);
  const pos: BrandCorner = options.pos === 'bl' ? 'bl' : options.pos === 'tr' ? 'tr' : 'tl';
  const size: BrandSize = options.size === 'full' ? 'full' : 'thumb';
  const seedNum = hashSeed(`${key}:${options.seed || key}`);
  const variantBucket = seedNum % 6;
  const cacheKey = `orig:${key}:${variantBucket}:${pos}:${size}`;

  const cached = getCachedBrandedImage(cacheKey);
  if (cached) return cached;

  const targetW = size === 'full' ? 1080 : 600;
  const targetH = Math.round((targetW * 2) / 3);

  await acquireJobSlot();
  try {
    const bgBuf = loadCategoryBackgroundBuffer(key);
    let baseImg: ReturnType<typeof sharp>;

    if (bgBuf) {
      const meta = await sharp(bgBuf).metadata();
      const mw = meta.width || 1200;
      const mh = meta.height || 675;
      const cropW = Math.round(mw * 0.88);
      const cropH = Math.round(Math.min(mh, (cropW * 2) / 3));
      const maxLeft = Math.max(0, mw - cropW);
      const maxTop = Math.max(0, mh - cropH);
      const left = Math.round(maxLeft * ((variantBucket % 3) / 2));
      const top = Math.round(maxTop * Math.floor(variantBucket / 3));

      let pipe = sharp(bgBuf).extract({ left, top, width: cropW, height: cropH });
      if (variantBucket % 2 === 1) pipe = pipe.flop();
      baseImg = pipe
        .modulate({ brightness: 0.96 + (variantBucket % 3) * 0.04, saturation: 1.05 })
        .resize(targetW, targetH, { fit: 'cover' });
    } else {
      baseImg = sharp({
        create: { width: targetW, height: targetH, channels: 3, background: { r: 20, g: 24, b: 38 } },
      });
    }

    const overlaySvg = buildSubtleBroadcastOverlaySvg(targetW, targetH);
    const badgeTargetW = Math.round(targetW * (size === 'thumb' ? 0.31 : 0.25));
    const { svg: badgeSvg, width: bW, height: bH } = buildTwingNewsBadgeSvg(badgeTargetW);
    const pad = Math.round(targetW * 0.032);

    const bLeft = pos === 'tr' ? Math.max(pad, targetW - bW - pad) : pad;
    const bTop = pos === 'bl' ? Math.max(pad, targetH - bH - pad - 4) : pad;

    const out = await baseImg
      .composite([
        { input: overlaySvg, left: 0, top: 0 },
        { input: badgeSvg, left: bLeft, top: bTop },
      ])
      .jpeg({ quality: size === 'full' ? 84 : 78, mozjpeg: false })
      .toBuffer();

    cacheSet(cacheKey, out);
    return out;
  } catch {
    return sharp({
      create: { width: targetW, height: targetH, channels: 3, background: { r: 15, g: 23, b: 42 } },
    })
      .jpeg({ quality: 75 })
      .toBuffer();
  } finally {
    releaseJobSlot();
  }
}

export function isPublicRemoteImageUrl(raw: string): boolean {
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

function isSupportedRasterBuffer(buf: Buffer): boolean {
  if (!buf || buf.length < 12) return false;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return true;
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return true;
  if (buf.toString('ascii', 4, 8) === 'ftyp') return true;
  return false;
}

export async function fetchSafeImageBuffer(rawUrl: string): Promise<Buffer | null> {
  let current = rawUrl;
  for (let hop = 0; hop < 3; hop++) {
    if (!isPublicRemoteImageUrl(current)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/webp,image/png,image/jpeg,image/*;q=0.8',
        },
        signal: controller.signal,
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return null;
        current = new URL(loc, current).toString();
        continue;
      }
      if (!res.ok) return null;
      const ctype = String(res.headers.get('content-type') || '').toLowerCase();
      if (!ctype.startsWith('image/') || ctype.includes('svg')) return null;
      const len = Number(res.headers.get('content-length') || 0);
      if (len > 8 * 1024 * 1024) return null;
      const arr = await res.arrayBuffer();
      if (!arr || arr.byteLength < 64 || arr.byteLength > 8 * 1024 * 1024) return null;
      const buf = Buffer.from(arr);
      if (!isSupportedRasterBuffer(buf)) return null;
      return buf;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Formats any story photo into an EXACT 3:2 TWING NEWS broadcast card:
 * - When `needsBannerStrip` is true (pre-branded newspaper og-image fallback), trims bottom 18%
 *   plus 2.5% outer edges to completely eliminate newspaper footer bars like "DHAKA POST".
 * - Applies crisp broadcast color grade + thin gold bottom accent line.
 * - Permanently stamps the skewed metallic/crimson TWING NEWS emblem inside the JPEG pixels.
 */
export async function brandNewsImageBuffer(
  input: Buffer,
  pos: BrandCorner = 'tl',
  cacheKey?: string,
  size: BrandSize = 'full',
  needsBannerStrip = false
): Promise<Buffer | null> {
  if (!isSupportedRasterBuffer(input)) return null;
  if (cacheKey) {
    const cached = getCachedBrandedImage(cacheKey);
    if (cached) return cached;
  }

  await acquireJobSlot();
  try {
    const targetW = size === 'thumb' ? 600 : 1080;
    const targetH = Math.round((targetW * 2) / 3); // Exact 3:2 matching NewsPhotoCard — zero side cropping!

    const base = sharp(input, { failOn: 'none' }).rotate();
    const meta = await base.metadata();
    if (!meta.width || !meta.height) return null;
    const origW = meta.width;
    const origH = meta.height;

    let pipe = base;
    if (needsBannerStrip && origW >= 320 && origH >= 200) {
      // Remove bottom 18% (wipes out full-width footer bars like Dhaka Post / Prothom Alo) + 2.5% side/top trim
      const left = Math.round(origW * 0.025);
      const top = Math.round(origH * 0.025);
      const width = Math.max(180, Math.round(origW * 0.95));
      const height = Math.max(120, Math.round(origH * 0.795));
      if (left + width <= origW && top + height <= origH) {
        pipe = pipe.extract({ left, top, width, height });
      }
    }

    const resized = await pipe
      .resize(targetW, targetH, { fit: 'cover', position: 'attention' })
      .modulate({ saturation: 1.06, brightness: 0.99 })
      .toBuffer();

    const overlaySvg = buildSubtleBroadcastOverlaySvg(targetW, targetH);
    const badgeTargetW = Math.round(targetW * (size === 'thumb' ? 0.31 : 0.25));
    const { svg: badgeSvg, width: bW, height: bH } = buildTwingNewsBadgeSvg(badgeTargetW);
    const pad = Math.round(targetW * 0.032);

    const bLeft = pos === 'tr' ? Math.max(pad, targetW - bW - pad) : pad;
    const bTop = pos === 'bl' ? Math.max(pad, targetH - bH - pad - 4) : pad;

    const out = await sharp(resized)
      .composite([
        { input: overlaySvg, left: 0, top: 0 },
        { input: badgeSvg, left: bLeft, top: bTop },
      ])
      .jpeg({ quality: size === 'thumb' ? 80 : 86, mozjpeg: false })
      .toBuffer();

    if (cacheKey) cacheSet(cacheKey, out);
    return out;
  } catch {
    return null;
  } finally {
    releaseJobSlot();
  }
}

/**
 * Fetches the REAL story photo cleanly (stripping Dhaka Post "/og-image/" first to get the
 * pristine 1280x720 photo with ZERO banner; falling back to aggressive 18% bottom-strip crop
 * if only the branded og-image responds). Falls back to studio category artwork ONLY on 403/404.
 */
export async function fetchAndBrandRemoteNewsImage(
  remoteUrl: string,
  pos: BrandCorner = 'tl',
  size: BrandSize = 'thumb',
  category?: string,
  seed?: string
): Promise<Buffer> {
  const cacheKey = `smart:${pos}:${size}:${remoteUrl}`;
  const cached = getCachedBrandedImage(cacheKey);
  if (cached) return cached;

  const existing = inFlightMap.get(cacheKey);
  if (existing) {
    const res = await existing;
    if (res) return res;
  }

  const job = (async (): Promise<Buffer | null> => {
    const candidates = getNewsPhotoCandidates(remoteUrl);
    for (const c of candidates) {
      const rawBuf = await fetchSafeImageBuffer(c.url);
      if (!rawBuf) continue;
      const branded = await brandNewsImageBuffer(rawBuf, pos, cacheKey, size, c.needsBannerStrip);
      if (branded) return branded;
    }
    return null;
  })();

  inFlightMap.set(cacheKey, job);
  try {
    const finalBuf = await job;
    if (finalBuf) return finalBuf;
  } finally {
    inFlightMap.delete(cacheKey);
  }

  return generateOriginalTwingNewsImage({ category, seed: seed || remoteUrl, pos, size });
}
