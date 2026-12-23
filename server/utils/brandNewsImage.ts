import sharp from 'sharp';

export type BrandCorner = 'tl' | 'bl' | 'tr';

const MAX_CACHE_ENTRIES = 40;
const brandedCache = new Map<string, { buf: Buffer; at: number }>();

function cacheGet(key: string): Buffer | null {
  const hit = brandedCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > 6 * 60 * 60 * 1000) {
    brandedCache.delete(key);
    return null;
  }
  return hit.buf;
}

function cacheSet(key: string, buf: Buffer): void {
  if (brandedCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = brandedCache.keys().next().value;
    if (oldestKey) brandedCache.delete(oldestKey);
  }
  brandedCache.set(key, { buf, at: Date.now() });
}

function buildTwingNewsBadgeSvg(badgeW: number): { svg: Buffer; width: number; height: number } {
  // Base design proportions: 220 x 40
  const baseW = 220;
  const baseH = 40;
  const width = Math.max(120, Math.min(340, Math.round(badgeW)));
  const height = Math.round((width / baseW) * baseH);

  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${baseW} ${baseH}">
  <defs>
    <linearGradient id="twBg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1f2937" stop-opacity="0.96"/>
      <stop offset="55%" stop-color="#0f172a" stop-opacity="0.96"/>
      <stop offset="100%" stop-color="#020617" stop-opacity="0.98"/>
    </linearGradient>
    <linearGradient id="newsBg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#e11d48"/>
      <stop offset="50%" stop-color="#cc0000"/>
      <stop offset="100%" stop-color="#991b1b"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="50%" stop-color="#ffffff" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <filter id="shadow" x="-10%" y="-20%" width="125%" height="150%">
      <feDropShadow dx="0" dy="2" stdDeviation="2.4" flood-color="#000000" flood-opacity="0.65"/>
    </filter>
    <clipPath id="badgeClip">
      <polygon points="10,4 214,4 206,36 2,36"/>
    </clipPath>
  </defs>

  <g filter="url(#shadow)">
    <!-- Clipped skewed metallic + crimson plates -->
    <g clip-path="url(#badgeClip)">
      <rect x="0" y="0" width="128" height="40" fill="url(#twBg)"/>
      <polygon points="122,0 220,0 220,40 114,40" fill="url(#newsBg)"/>
      <!-- Vertical gold separator -->
      <line x1="122" y1="0" x2="114" y2="40" stroke="#facc15" stroke-width="1.6" stroke-opacity="0.72"/>
      <!-- Top glass specular shine -->
      <rect x="12" y="4" width="194" height="2" fill="url(#shine)"/>
    </g>

    <!-- Outer skewed gold border -->
    <polygon points="10,4 214,4 206,36 2,36" fill="none" stroke="#facc15" stroke-width="1.5" stroke-opacity="0.75"/>

    <!-- Glowing yellow broadcast dot -->
    <circle cx="24" cy="20" r="4.2" fill="#facc15"/>
    <circle cx="24" cy="20" r="6.5" fill="#facc15" fill-opacity="0.22"/>

    <!-- TWING text -->
    <text x="36" y="25.5"
      font-family="DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif"
      font-size="17"
      font-weight="900"
      letter-spacing="2.2"
      fill="#ffffff">TWING</text>

    <!-- NEWS text -->
    <text x="128" y="25.5"
      font-family="DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif"
      font-size="17"
      font-weight="900"
      letter-spacing="1.8"
      fill="#fef08a">NEWS</text>
  </g>
</svg>`;

  return { svg: Buffer.from(svgStr), width, height };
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

export async function fetchSafeImageBuffer(rawUrl: string): Promise<Buffer | null> {
  let current = rawUrl;
  for (let hop = 0; hop < 3; hop++) {
    if (!isPublicRemoteImageUrl(current)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const res = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TwingNewsImageBot/1.0)',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8',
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
      return Buffer.from(arr);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function brandNewsImageBuffer(
  input: Buffer,
  pos: BrandCorner = 'tl',
  cacheKey?: string
): Promise<Buffer> {
  if (cacheKey) {
    const cached = cacheGet(cacheKey);
    if (cached) return cached;
  }

  // Normalize image size gently for sharp watermark & crisp downloads (max width 1280px)
  const base = sharp(input, { failOn: 'none' }).rotate();
  const meta = await base.metadata();
  const origW = meta.width || 800;
  const targetW = origW > 1280 ? 1280 : origW < 400 ? 640 : origW;

  const resizedBuf = await base
    .resize({ width: targetW, withoutEnlargement: origW >= 400 })
    .toBuffer();
  const rMeta = await sharp(resizedBuf).metadata();
  const imgW = rMeta.width || targetW;
  const imgH = rMeta.height || Math.round(targetW * 0.5625);

  const badgeTargetW = Math.round(imgW * (imgW < 520 ? 0.34 : 0.25));
  const { svg, width: bW, height: bH } = buildTwingNewsBadgeSvg(badgeTargetW);
  const pad = Math.max(10, Math.round(Math.min(imgW, imgH) * 0.032));

  let left = pad;
  let top = pad;
  if (pos === 'bl') {
    left = pad;
    top = Math.max(pad, imgH - bH - pad);
  } else if (pos === 'tr') {
    left = Math.max(pad, imgW - bW - pad);
    top = pad;
  }

  const out = await sharp(resizedBuf)
    .composite([{ input: svg, left, top }])
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();

  if (cacheKey) {
    cacheSet(cacheKey, out);
  }
  return out;
}
