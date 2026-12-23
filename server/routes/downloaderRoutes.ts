import express, { Request, Response } from 'express';
import crypto from 'crypto';
import net from 'net';
import { getSystemConfig } from '../db';
import { isSaveDownloaderRequestHost } from '../utils/saveSubdomainHtml';

const router = express.Router();

// Ephemeral in-memory fallback secret when JWT_SECRET is not set (never a hardcoded string)
const EPHEMERAL_STREAM_SECRET = crypto.randomBytes(32).toString('hex');
function getStreamSigningSecret(): string {
  return process.env.JWT_SECRET || EPHEMERAL_STREAM_SECRET;
}

const STREAM_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const EXTRACT_TIMEOUT_MS = 14000;
const MAX_HTML_BYTES = 5 * 1024 * 1024; // Modern Facebook Reels pages are 1.5MB–3.5MB

// Simple per-IP rate limiter (25 requests per 60 seconds)
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = 25;

setInterval(() => {
  const cutoff = Date.now() - RATE_LIMIT_WINDOW_MS;
  for (const [key, timestamps] of rateLimitMap.entries()) {
    const fresh = timestamps.filter((t) => t > cutoff);
    if (fresh.length === 0) rateLimitMap.delete(key);
    else rateLimitMap.set(key, fresh);
  }
}, 5 * 60 * 1000).unref?.();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const list = (rateLimitMap.get(ip) || []).filter((t) => t > cutoff);
  if (list.length >= RATE_LIMIT_MAX) {
    rateLimitMap.set(ip, list);
    return false;
  }
  list.push(now);
  rateLimitMap.set(ip, list);
  return true;
}

function getClientIp(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

export interface DownloaderSettings {
  siteName: string;
  taglineEn: string;
  taglineBn: string;
  adsEnabled: boolean;
  downloadInterstitialEnabled: boolean;
  appDownloadCountdownSec: number;
  appCategories?: string[];
  newsCategories?: string[];
  adNetwork: 'adsterra' | 'monetag' | 'custom' | 'none';
  topBannerHtml: string;
  bottomBannerHtml: string;
  nativeBannerHtml: string;
  facebookEnabled: boolean;
  tiktokEnabled: boolean;
  instagramEnabled: boolean;
  youtubeEnabled: boolean;
  rapidApiKey?: string;
  rapidApiHost?: string;
  cobaltApiUrl?: string;
  updatedAt?: number;
}

const DEFAULT_TOP_BANNER_320X50 = `<script>
  atOptions = {
    'key' : 'bd5dee4d6dd324b771019dd0d4028d43',
    'format' : 'iframe',
    'height' : 50,
    'width' : 320,
    'params' : {}
  };
</script>
<script data-cfasync="false" src="https://bellnewyork.org/22/bd5dee4d6dd324b771019dd0d4028d43"></script>`;

const DEFAULT_NATIVE_BANNER = `<script async fetchpriority="high" data-cfasync="false" src="https://bellnewyork.org/21/fad5ffa284a06a6a7679939ce0b6186a"></script>
<div id="container-fad5ffa284a06a6a7679939ce0b6186a"></div>`;

const DEFAULT_BOTTOM_BANNER_300X250 = `<script>
  atOptions = {
    'key' : '1b121eb2011df5ec4a116316f6931357',
    'format' : 'iframe',
    'height' : 250,
    'width' : 300,
    'params' : {}
  };
</script>
<script data-cfasync="false" src="https://bellnewyork.org/22/1b121eb2011df5ec4a116316f6931357"></script>`;

// Dedicated Adsterra banner codes approved for clipsave.twinghisabi.site
const CLIPSAVE_TOP_BANNER_320X50 = `<script>
  atOptions = {
    'key' : '4af4855cefc7ec691e63a2e3caae6ef9',
    'format' : 'iframe',
    'height' : 50,
    'width' : 320,
    'params' : {}
  };
</script>
<script data-cfasync="false" src="https://bellnewyork.org/22/4af4855cefc7ec691e63a2e3caae6ef9"></script>`;

const CLIPSAVE_NATIVE_BANNER = `<script async fetchpriority="high" data-cfasync="false" src="https://bellnewyork.org/21/27625cc9c5f059c125ce65716ca3e966"></script>
<div id="container-27625cc9c5f059c125ce65716ca3e966"></div>`;

const CLIPSAVE_BOTTOM_BANNER_300X250 = `<script>
  atOptions = {
    'key' : '2ca41cbf7f4c7e8189d3c6797e312b5b',
    'format' : 'iframe',
    'height' : 250,
    'width' : 300,
    'params' : {}
  };
</script>
<script data-cfasync="false" src="https://bellnewyork.org/22/2ca41cbf7f4c7e8189d3c6797e312b5b"></script>`;

const CLIPSAVE_WIDE_BANNER_468X60 = `<script>
  atOptions = {
    'key' : '71002b7a82994a73deed8521b69c8c7d',
    'format' : 'iframe',
    'height' : 60,
    'width' : 468,
    'params' : {}
  };
</script>
<script data-cfasync="false" src="https://bellnewyork.org/22/71002b7a82994a73deed8521b69c8c7d"></script>`;

function isLegacySaveHost(rawHost: string): boolean {
  const host = String(rawHost || '').split(',')[0].trim().toLowerCase().split(':')[0];
  return host === 'save.twinghisabi.site' || host.startsWith('save.');
}

function resolveAdSnippetsForHost(rawHost: string, settings: DownloaderSettings) {
  if (!settings.adsEnabled || settings.adNetwork === 'none') {
    return { topBannerHtml: '', bottomBannerHtml: '', nativeBannerHtml: '', wideBannerHtml: '' };
  }
  // Keep legacy save.twinghisabi.site on its original configured Adsterra units
  if (isLegacySaveHost(rawHost)) {
    return {
      topBannerHtml: settings.topBannerHtml || '',
      bottomBannerHtml: settings.bottomBannerHtml || '',
      nativeBannerHtml: settings.nativeBannerHtml || '',
      wideBannerHtml: '',
    };
  }
  // Use ClipSave's approved safe Adsterra banner network across ClipSave & TwingHisabi
  return {
    topBannerHtml: CLIPSAVE_TOP_BANNER_320X50,
    bottomBannerHtml: CLIPSAVE_BOTTOM_BANNER_300X250,
    nativeBannerHtml: CLIPSAVE_NATIVE_BANNER,
    wideBannerHtml: CLIPSAVE_WIDE_BANNER_468X60,
  };
}

export const DEFAULT_DOWNLOADER_SETTINGS: DownloaderSettings = {
  siteName: 'TwingHisabi',
  taglineEn: 'Free HD video downloader — fast, clean, and no watermark.',
  taglineBn: 'যেকোনো পাবলিক ভিডিও ও রিলস ডাউনলোড করুন একদম ফ্রি ও ওয়াটারমার্ক ছাড়া।',
  adsEnabled: true,
  downloadInterstitialEnabled: true,
  appDownloadCountdownSec: 10,
  adNetwork: 'adsterra',
  topBannerHtml: DEFAULT_TOP_BANNER_320X50,
  bottomBannerHtml: DEFAULT_BOTTOM_BANNER_300X250,
  nativeBannerHtml: DEFAULT_NATIVE_BANNER,
  facebookEnabled: true,
  tiktokEnabled: true,
  instagramEnabled: true,
  youtubeEnabled: false,
  rapidApiKey: '',
  rapidApiHost: '',
  cobaltApiUrl: '',
};

export async function loadDownloaderSettings(): Promise<DownloaderSettings> {
  try {
    const stored = await getSystemConfig<Partial<DownloaderSettings>>('system_downloader_settings');
    if (!stored || typeof stored !== 'object') {
      return { ...DEFAULT_DOWNLOADER_SETTINGS };
    }
    const storedTop = typeof stored.topBannerHtml === 'string' ? stored.topBannerHtml.trim() : '';
    const storedBottom = typeof stored.bottomBannerHtml === 'string' ? stored.bottomBannerHtml.trim() : '';
    const storedNative = typeof stored.nativeBannerHtml === 'string' ? stored.nativeBannerHtml.trim() : '';
    const rawSiteName = typeof stored.siteName === 'string' ? stored.siteName.trim() : '';
    const resolvedSiteName =
      !rawSiteName || /^(twingsave|clipsave)$/i.test(rawSiteName) ? 'TwingHisabi' : rawSiteName;
    return {
      ...DEFAULT_DOWNLOADER_SETTINGS,
      ...stored,
      siteName: resolvedSiteName,
      topBannerHtml: storedTop || DEFAULT_DOWNLOADER_SETTINGS.topBannerHtml,
      bottomBannerHtml: storedBottom || DEFAULT_DOWNLOADER_SETTINGS.bottomBannerHtml,
      nativeBannerHtml: storedNative || DEFAULT_DOWNLOADER_SETTINGS.nativeBannerHtml,
      facebookEnabled: stored.facebookEnabled !== false,
      tiktokEnabled: stored.tiktokEnabled !== false,
      instagramEnabled: stored.instagramEnabled !== false,
      youtubeEnabled: Boolean(stored.youtubeEnabled),
      adsEnabled: stored.adsEnabled !== false,
      downloadInterstitialEnabled: stored.downloadInterstitialEnabled !== false,
      appDownloadCountdownSec: Math.min(15, Math.max(5, Number(stored.appDownloadCountdownSec) || 10)),
      appCategories: Array.isArray(stored.appCategories) ? stored.appCategories : undefined,
      newsCategories: Array.isArray(stored.newsCategories) ? stored.newsCategories : undefined,
    };
  } catch {
    return { ...DEFAULT_DOWNLOADER_SETTINGS };
  }
}

type SupportedPlatform = 'facebook' | 'tiktok' | 'instagram' | 'youtube';

const PLATFORM_ALLOWED_HOSTS: Record<SupportedPlatform, string[]> = {
  facebook: ['facebook.com', 'fb.watch', 'fb.com', 'm.facebook.com', 'web.facebook.com', 'www.facebook.com', 'l.facebook.com'],
  tiktok: ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'],
  instagram: ['instagram.com', 'www.instagram.com', 'm.instagram.com', 'instagr.am', 'ddinstagram.com'],
  youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'],
};

const ALLOWED_MEDIA_CDN_SUFFIXES = [
  'fbcdn.net',
  'facebook.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'tiktokv.com',
  'tiktokv.us',
  'musical.ly',
  'byteoversea.com',
  'ibytedtos.com',
  'tikwm.com',
  'cdninstagram.com',
  'instagram.com',
  'akamaized.net',
  'googlevideo.com',
  'ytimg.com',
];

function isPrivateOrLocalHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().trim().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '::1' ||
    host === '0.0.0.0'
  ) {
    return true;
  }

  const ipType = net.isIP(host);
  if (ipType === 4) {
    const parts = host.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
  }
  if (ipType === 6) {
    if (host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

function hostMatchesDomainList(hostname: string, allowlist: string[]): boolean {
  const h = hostname.toLowerCase();
  return allowlist.some((allowed) => h === allowed || h.endsWith(`.${allowed}`));
}

function detectAllowedPlatform(rawUrl: string): { platform: SupportedPlatform; url: URL } | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  if (isPrivateOrLocalHost(parsed.hostname)) {
    return null;
  }

  for (const platform of Object.keys(PLATFORM_ALLOWED_HOSTS) as SupportedPlatform[]) {
    if (hostMatchesDomainList(parsed.hostname, PLATFORM_ALLOWED_HOSTS[platform])) {
      return { platform, url: parsed };
    }
  }
  return null;
}

function isAllowedMediaCdnUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (isPrivateOrLocalHost(parsed.hostname)) return false;
    return hostMatchesDomainList(parsed.hostname, ALLOWED_MEDIA_CDN_SUFFIXES);
  } catch {
    return false;
  }
}

function sanitizeFilename(input: string, ext: string): string {
  const cleaned = String(input || 'video')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return `twingsave-${cleaned || 'video'}.${ext}`;
}

interface StreamTokenPayload {
  u: string;
  f: string;
  m: string;
  exp: number;
}

function signStreamToken(url: string, filename: string, mimeType: string): string {
  const payload: StreamTokenPayload = {
    u: url,
    f: filename,
    m: mimeType,
    exp: Date.now() + STREAM_TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getStreamSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyStreamToken(token: string): StreamTokenPayload | null {
  try {
    if (!token || typeof token !== 'string' || !token.includes('.')) return null;
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expected = crypto
      .createHmac('sha256', getStreamSigningSecret())
      .update(encoded)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as StreamTokenPayload;
    if (!parsed || typeof parsed.u !== 'string' || typeof parsed.exp !== 'number') return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface VideoFormatOption {
  id: string;
  label: string;
  quality: string;
  ext: 'mp4' | 'mp3' | 'm4a' | 'jpg';
  noWatermark?: boolean;
  sizeBytes?: number;
  downloadUrl: string;
  directUrl: string;
}

export interface ExtractedVideoResult {
  platform: SupportedPlatform;
  title: string;
  author: string;
  thumbnail: string;
  durationSec?: number;
  sourceUrl: string;
  formats: VideoFormatOption[];
}

function buildFormatOption(params: {
  id: string;
  label: string;
  quality: string;
  ext: 'mp4' | 'mp3' | 'm4a' | 'jpg';
  rawUrl: string;
  title: string;
  noWatermark?: boolean;
  sizeBytes?: number;
}): VideoFormatOption | null {
  const raw = String(params.rawUrl || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  const filename = sanitizeFilename(params.title, params.ext);
  const mime =
    params.ext === 'mp3'
      ? 'audio/mpeg'
      : params.ext === 'm4a'
      ? 'audio/mp4'
      : params.ext === 'jpg'
      ? 'image/jpeg'
      : 'video/mp4';
  const proxyAllowed = isAllowedMediaCdnUrl(raw);
  const token = proxyAllowed ? signStreamToken(raw, filename, mime) : '';
  return {
    id: params.id,
    label: params.label,
    quality: params.quality,
    ext: params.ext,
    noWatermark: params.noWatermark,
    sizeBytes: typeof params.sizeBytes === 'number' && params.sizeBytes > 0 ? params.sizeBytes : undefined,
    downloadUrl: token ? `/api/downloader/stream?token=${encodeURIComponent(token)}` : raw,
    directUrl: raw,
  };
}

function decodeHtmlJsonString(raw: string): string {
  const input = String(raw || '');
  try {
    // Parse raw JSON string escape sequences directly (\/ -> /, \u0025 -> %, \u0026 -> &)
    return JSON.parse(`"${input.replace(/"/g, '\\"')}"`);
  } catch {
    return input
      .replace(/\\\//g, '/')
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\')
      .replace(/&amp;/g, '&')
      .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
  }
}

function decodeHtmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = EXTRACT_TIMEOUT_MS): Promise<globalThis.Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchValidatedRedirectHtml(
  startUrl: string,
  allowedHosts: string[],
  headers: Record<string, string>
): Promise<{ html: string; finalUrl: string } | null> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 8; hop++) {
    let parsed: URL;
    try {
      parsed = new URL(currentUrl);
    } catch {
      return null;
    }
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || isPrivateOrLocalHost(parsed.hostname)) {
      return null;
    }
    if (!hostMatchesDomainList(parsed.hostname, allowedHosts)) {
      return null;
    }

    const res = await fetchWithTimeout(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return null;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (!res.ok) return null;

    const reader = res.body?.getReader();
    if (!reader) return { html: await res.text(), finalUrl: currentUrl };
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > MAX_HTML_BYTES) {
          reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
      }
    }
    return { html: Buffer.concat(chunks).toString('utf8'), finalUrl: currentUrl };
  }
  return null;
}

/**
 * 1. TikTok No-Watermark Extractor via public TikWM API (works immediately without API key)
 */
async function extractTikTokViaTikwm(videoUrl: string): Promise<ExtractedVideoResult | null> {
  const apiUrl = `https://www.tikwm.com/api/?url=${encodeURIComponent(videoUrl)}&hd=1`;
  const res = await fetchWithTimeout(apiUrl, {
    method: 'GET',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36',
      Accept: 'application/json',
    },
  });
  if (!res.ok) return null;
  const json: any = await res.json();
  if (!json || json.code !== 0 || !json.data) return null;

  const d = json.data;
  const title = String(d.title || 'TikTok Video').trim().slice(0, 140);
  const author = String(d.author?.nickname || d.author?.unique_id || 'TikTok Creator').trim();
  const thumbnail = String(d.cover || d.origin_cover || '').trim();
  const durationSec = typeof d.duration === 'number' ? d.duration : undefined;

  const normalizeUrl = (u?: string) => {
    if (!u || typeof u !== 'string') return '';
    if (u.startsWith('http://') || u.startsWith('https://')) return u;
    if (u.startsWith('/')) return `https://www.tikwm.com${u}`;
    return '';
  };

  const formats: VideoFormatOption[] = [];
  const hdPlay = normalizeUrl(d.hdplay);
  const play = normalizeUrl(d.play);
  const music = normalizeUrl(d.music);

  if (hdPlay) {
    const opt = buildFormatOption({
      id: 'tt-hd',
      label: 'HD Video (No Watermark)',
      quality: 'HD 1080p',
      ext: 'mp4',
      rawUrl: hdPlay,
      title,
      noWatermark: true,
      sizeBytes: Number(d.hd_size || 0),
    });
    if (opt) formats.push(opt);
  }
  if (play) {
    const opt = buildFormatOption({
      id: 'tt-sd',
      label: 'Standard Video (No Watermark)',
      quality: 'SD MP4',
      ext: 'mp4',
      rawUrl: play,
      title,
      noWatermark: true,
      sizeBytes: Number(d.size || 0),
    });
    if (opt) formats.push(opt);
  }
  if (music) {
    const opt = buildFormatOption({
      id: 'tt-mp3',
      label: 'Original Audio',
      quality: 'MP3 Audio',
      ext: 'mp3',
      rawUrl: music,
      title,
    });
    if (opt) formats.push(opt);
  }

  if (formats.length === 0) return null;
  return {
    platform: 'tiktok',
    title,
    author,
    thumbnail,
    durationSec,
    sourceUrl: videoUrl,
    formats,
  };
}

/**
 * 2. Optional RapidAPI Social Video Downloader (supports Facebook, Instagram, TikTok, YouTube)
 */
async function extractViaRapidApi(
  videoUrl: string,
  platform: SupportedPlatform,
  apiKey: string,
  apiHost: string
): Promise<ExtractedVideoResult | null> {
  if (!apiKey || !apiHost) return null;
  const cleanHost = apiHost.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
  if (!cleanHost.endsWith('.rapidapi.com')) return null;

  const endpoint = `https://${cleanHost}/v1/social/autolink`;
  const res = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-RapidAPI-Key': apiKey,
      'X-RapidAPI-Host': cleanHost,
    },
    body: JSON.stringify({ url: videoUrl }),
  });

  if (!res.ok) return null;
  const data: any = await res.json();
  if (!data || !Array.isArray(data.medias) || data.medias.length === 0) return null;

  const title = String(data.title || `${platform.toUpperCase()} Video`).trim().slice(0, 140);
  const author = String(data.author || data.source || platform).trim();
  const thumbnail = String(data.thumbnail || '').trim();
  const durationSec = typeof data.duration === 'number' ? data.duration : undefined;

  const formats: VideoFormatOption[] = [];
  data.medias.slice(0, 8).forEach((m: any, idx: number) => {
    if (!m?.url) return;
    const rawExt = String(m.extension || m.type || 'mp4').toLowerCase();
    const ext: 'mp4' | 'mp3' | 'jpg' = rawExt.includes('mp3') || rawExt.includes('audio') ? 'mp3' : rawExt.includes('jpg') || rawExt.includes('image') ? 'jpg' : 'mp4';
    const quality = String(m.quality || (ext === 'mp3' ? 'MP3 Audio' : 'HD MP4')).toUpperCase();
    const opt = buildFormatOption({
      id: `rapid-${idx}`,
      label: ext === 'mp3' ? `Audio (${quality})` : `${quality} ${ext.toUpperCase()}`,
      quality,
      ext,
      rawUrl: String(m.url),
      title,
      noWatermark: platform === 'tiktok' || String(m.quality || '').toLowerCase().includes('no_watermark'),
    });
    if (opt) formats.push(opt);
  });

  if (formats.length === 0) return null;
  return {
    platform,
    title,
    author,
    thumbnail,
    durationSec,
    sourceUrl: videoUrl,
    formats,
  };
}

/**
 * 3. Optional Self-hosted Cobalt API Instance (if configured)
 */
async function extractViaCobalt(
  videoUrl: string,
  platform: SupportedPlatform,
  cobaltBaseUrl: string
): Promise<ExtractedVideoResult | null> {
  if (!cobaltBaseUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(cobaltBaseUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || isPrivateOrLocalHost(parsed.hostname)) return null;

  const res = await fetchWithTimeout(parsed.toString(), {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url: videoUrl,
      videoQuality: '1080',
      downloadMode: 'auto',
    }),
  });
  if (!res.ok) return null;
  const data: any = await res.json();
  if (!data) return null;

  const formats: VideoFormatOption[] = [];
  const title = `${platform.charAt(0).toUpperCase() + platform.slice(1)} Video`;
  if (data.status === 'tunnel' || data.status === 'redirect') {
    if (data.url) {
      const opt = buildFormatOption({
        id: 'cobalt-main',
        label: platform === 'tiktok' ? 'HD Video (No Watermark)' : 'HD Video MP4',
        quality: 'HD MP4',
        ext: 'mp4',
        rawUrl: String(data.url),
        title,
        noWatermark: platform === 'tiktok',
      });
      if (opt) formats.push(opt);
    }
  } else if (data.status === 'picker' && Array.isArray(data.picker)) {
    data.picker.slice(0, 6).forEach((item: any, idx: number) => {
      if (!item?.url) return;
      const isPhoto = item.type === 'photo';
      const opt = buildFormatOption({
        id: `cobalt-pick-${idx}`,
        label: isPhoto ? `Image #${idx + 1}` : `Video #${idx + 1}`,
        quality: isPhoto ? 'JPG' : 'HD MP4',
        ext: isPhoto ? 'jpg' : 'mp4',
        rawUrl: String(item.url),
        title,
        noWatermark: platform === 'tiktok',
      });
      if (opt) formats.push(opt);
    });
  }

  if (formats.length === 0) return null;
  return {
    platform,
    title,
    author: platform.toUpperCase(),
    thumbnail: '',
    sourceUrl: videoUrl,
    formats,
  };
}

function extractFacebookUrlsFromHtml(html: string): { hdUrl: string; sdUrl: string; title: string; thumbnail: string } {
  const pickFirstMatch = (patterns: RegExp[]): string => {
    for (const re of patterns) {
      const m = html.match(re);
      if (m && m[1]) {
        const cleaned = decodeHtmlEntities(decodeHtmlJsonString(m[1]));
        if (/^https?:\/\//i.test(cleaned) && !cleaned.includes('facebook.com/login')) {
          return cleaned;
        }
      }
    }
    return '';
  };

  let hdUrl = pickFirstMatch([
    /"browser_native_hd_url"\s*:\s*"([^"]+)"/,
    /"playable_url_quality_hd"\s*:\s*"([^"]+)"/,
    /"hd_src_no_ratelimit"\s*:\s*"([^"]+)"/,
    /"hd_src"\s*:\s*"([^"]+)"/,
    /hd_src_no_ratelimit\s*:\s*"([^"]+)"/,
    /hd_src\s*:\s*"([^"]+)"/,
    /"progressive_url"\s*:\s*"([^"]+)"[^}]{0,220}"quality"\s*:\s*"HD"/,
    /"quality"\s*:\s*"HD"[^}]{0,220}"progressive_url"\s*:\s*"([^"]+)"/,
  ]);

  let sdUrl = pickFirstMatch([
    /"browser_native_sd_url"\s*:\s*"([^"]+)"/,
    /"playable_url"\s*:\s*"([^"]+)"/,
    /"sd_src_no_ratelimit"\s*:\s*"([^"]+)"/,
    /"sd_src"\s*:\s*"([^"]+)"/,
    /sd_src_no_ratelimit\s*:\s*"([^"]+)"/,
    /sd_src\s*:\s*"([^"]+)"/,
    /"progressive_url"\s*:\s*"([^"]+)"[^}]{0,220}"quality"\s*:\s*"SD"/,
    /"quality"\s*:\s*"SD"[^}]{0,220}"progressive_url"\s*:\s*"([^"]+)"/,
    /<meta[^>]+property="og:video:secure_url"[^>]+content="([^"]+)"/i,
    /<meta[^>]+property="og:video"[^>]+content="([^"]+)"/i,
  ]);

  // Generic progressive_url fallback if quality label ordering differed
  if (!hdUrl && !sdUrl) {
    const anyProgressive = pickFirstMatch([/"progressive_url"\s*:\s*"([^"]+)"/]);
    if (anyProgressive) sdUrl = anyProgressive;
  }

  // Fallback for og:video if escaped URL came through
  if (hdUrl && !/^https?:\/\//i.test(hdUrl)) hdUrl = '';
  if (sdUrl && !/^https?:\/\//i.test(sdUrl)) sdUrl = '';

  const titleMatch =
    html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i) ||
    html.match(/<title>([^<]+)<\/title>/i);
  const title = titleMatch?.[1]
    ? decodeHtmlEntities(titleMatch[1]).replace(/\s*\|\s*Facebook.*$/i, '').trim().slice(0, 140)
    : 'Facebook Video';

  const thumbMatch =
    html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i) ||
    html.match(/"preferred_thumbnail"\s*:\s*\{"image"\s*:\s*\{"uri"\s*:\s*"([^"]+)"/);
  const rawThumb = thumbMatch?.[1] ? decodeHtmlEntities(decodeHtmlJsonString(thumbMatch[1])) : '';
  const thumbnail = /^https?:\/\//i.test(rawThumb) ? rawThumb : '';

  return { hdUrl, sdUrl, title, thumbnail };
}

/**
 * 4. Built-in Public Metadata Extractor for Facebook videos, Watch, Reels & /share/r/ links
 */
async function extractFacebookDirect(videoUrl: string): Promise<ExtractedVideoResult | null> {
  const desktopHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Sec-Fetch-Dest': 'document',
    'Sec-Fetch-Mode': 'navigate',
    'Sec-Fetch-Site': 'none',
    'Sec-Fetch-User': '?1',
    'Upgrade-Insecure-Requests': '1',
  };

  let bestTitle = 'Facebook Video';
  let bestThumb = '';
  let hdUrl = '';
  let sdUrl = '';
  let canonicalUrl = videoUrl;

  // Step A: Direct fetch (also resolves /share/r/, /share/v/, and fb.watch redirects)
  const direct = await fetchValidatedRedirectHtml(videoUrl, PLATFORM_ALLOWED_HOSTS.facebook, desktopHeaders);
  if (direct?.html) {
    canonicalUrl = direct.finalUrl || videoUrl;
    const ogUrlMatch = direct.html.match(/<meta[^>]+property="og:url"[^>]+content="([^"]+)"/i);
    if (ogUrlMatch?.[1]) {
      const candidate = decodeHtmlEntities(ogUrlMatch[1]);
      if (/^https?:\/\/(?:www\.|m\.)?facebook\.com\//i.test(candidate)) {
        canonicalUrl = candidate;
      }
    }

    const parsed = extractFacebookUrlsFromHtml(direct.html);
    hdUrl = parsed.hdUrl;
    sdUrl = parsed.sdUrl;
    if (parsed.title && parsed.title !== 'Facebook Video') bestTitle = parsed.title;
    if (parsed.thumbnail) bestThumb = parsed.thumbnail;
  }

  // Step B: Official Facebook video.php embed plugin (compact ~200KB HTML with reliable hd_src/sd_src)
  if (!hdUrl && !sdUrl) {
    const candidates = Array.from(new Set([canonicalUrl, videoUrl]));
    for (const target of candidates) {
      const embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(target)}&show_text=0`;
      const embed = await fetchValidatedRedirectHtml(embedUrl, PLATFORM_ALLOWED_HOSTS.facebook, desktopHeaders);
      if (embed?.html) {
        const parsed = extractFacebookUrlsFromHtml(embed.html);
        if (parsed.hdUrl || parsed.sdUrl) {
          hdUrl = parsed.hdUrl;
          sdUrl = parsed.sdUrl;
          if (bestTitle === 'Facebook Video' && parsed.title) bestTitle = parsed.title;
          if (!bestThumb && parsed.thumbnail) bestThumb = parsed.thumbnail;
          break;
        }
      }
    }
  }

  // Step C: Facebook crawler UA fallback (sometimes returns clean og:video metadata)
  if (!hdUrl && !sdUrl) {
    const botRes = await fetchValidatedRedirectHtml(canonicalUrl, PLATFORM_ALLOWED_HOSTS.facebook, {
      'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
    });
    if (botRes?.html) {
      const parsed = extractFacebookUrlsFromHtml(botRes.html);
      hdUrl = parsed.hdUrl;
      sdUrl = parsed.sdUrl;
      if (bestTitle === 'Facebook Video' && parsed.title) bestTitle = parsed.title;
      if (!bestThumb && parsed.thumbnail) bestThumb = parsed.thumbnail;
    }
  }

  const formats: VideoFormatOption[] = [];
  if (hdUrl) {
    const opt = buildFormatOption({
      id: 'fb-hd',
      label: 'Download Video in HD',
      quality: 'HD 720p/1080p',
      ext: 'mp4',
      rawUrl: hdUrl,
      title: bestTitle,
    });
    if (opt) formats.push(opt);
  }
  if (sdUrl && sdUrl !== hdUrl) {
    const opt = buildFormatOption({
      id: 'fb-sd',
      label: 'Download Video in Normal Quality',
      quality: 'SD MP4',
      ext: 'mp4',
      rawUrl: sdUrl,
      title: bestTitle,
    });
    if (opt) formats.push(opt);
  }

  if (formats.length === 0) return null;
  return {
    platform: 'facebook',
    title: bestTitle,
    author: 'Facebook Public Video',
    thumbnail: bestThumb,
    sourceUrl: canonicalUrl,
    formats,
  };
}

function decodeInstagramJsonUrl(raw: string): string {
  let out = String(raw || '').trim();
  // Unescape double- or single-escaped JSON sequences commonly used inside Instagram embed HTML
  for (let i = 0; i < 3; i++) {
    const prev = out;
    out = out
      .replace(/\\\\\//g, '/')
      .replace(/\\\//g, '/')
      .replace(/\\\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\\\"/g, '"')
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
    if (out === prev) break;
  }
  out = decodeHtmlEntities(out).trim();
  return /^https?:\/\//i.test(out) ? out : '';
}

function extractInstagramShortcode(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const match = parsed.pathname.match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,})/i);
    return match?.[1] || '';
  } catch {
    const match = String(rawUrl || '').match(/\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]{5,})/i);
    return match?.[1] || '';
  }
}

function extractInstagramFromHtml(html: string): {
  videos: Array<{ url: string; label: string; quality: string }>;
  title: string;
  author: string;
  thumbnail: string;
} {
  const videos: Array<{ url: string; label: string; quality: string }> = [];
  const seen = new Set<string>();
  const pushVideo = (rawUrl: string, label: string, quality: string) => {
    const cleaned = decodeInstagramJsonUrl(rawUrl);
    if (!cleaned || seen.has(cleaned)) return;
    if (cleaned.includes('instagram.com/accounts/login') || cleaned.includes('facebook.com/login')) return;
    if (!/cdninstagram\.com|fbcdn\.net|instagram\.com|\.mp4/i.test(cleaned)) return;
    seen.add(cleaned);
    videos.push({ url: cleaned, label, quality });
  };

  // 1. Modern Instagram "video_versions":[{type,width,height,url},...] JSON array (present on /reel/ HTML)
  const versionsMatch = html.match(/"video_versions"\s*:\s*(\[[^\]]{10,20000}\])/);
  if (versionsMatch?.[1]) {
    try {
      const parsed = JSON.parse(versionsMatch[1]);
      if (Array.isArray(parsed)) {
        const sorted = [...parsed].sort((a, b) => {
          const areaA = (Number(a?.width) || 0) * (Number(a?.height) || 0);
          const areaB = (Number(b?.width) || 0) * (Number(b?.height) || 0);
          if (areaA !== areaB) return areaB - areaA;
          return (Number(a?.type) || 999) - (Number(b?.type) || 999);
        });
        sorted.forEach((v, idx) => {
          if (v?.url) {
            const label =
              idx === 0
                ? 'Download Video / Reel MP4 (HD)'
                : `Download Video / Reel MP4 (Option ${idx + 1})`;
            const quality = v.height ? `${v.height}p MP4` : idx === 0 ? 'HD MP4' : 'SD MP4';
            pushVideo(String(v.url), label, quality);
          }
        });
      }
    } catch {
      // Fallback regex inside video_versions block
      const urlRegex = /"url"\s*:\s*"([^"]+)"/g;
      let um: RegExpExecArray | null;
      while ((um = urlRegex.exec(versionsMatch[1])) !== null) {
        pushVideo(um[1], videos.length === 0 ? 'Download Video / Reel MP4 (HD)' : 'Download Video / Reel MP4', 'HD MP4');
        if (videos.length >= 2) break;
      }
    }
  }

  // 2. Direct & double-escaped "video_url" (used on official /embed/captioned/ pages)
  const videoPatterns: RegExp[] = [
    /\\"video_url\\"\s*:\s*\\"((?:[^"\\]|\\.)+)\\"/g,
    /"video_url"\s*:\s*"((?:[^"\\]|\\.)+)"/g,
    /<meta[^>]+property="og:video:secure_url"[^>]+content="([^"]+)"/gi,
    /<meta[^>]+property="og:video"[^>]+content="([^"]+)"/gi,
    /"contentUrl"\s*:\s*"((?:[^"\\]|\\.)+)"/g,
  ];
  for (const re of videoPatterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      if (m[1]) {
        pushVideo(
          m[1],
          videos.length === 0 ? 'Download Video / Reel MP4 (HD)' : 'Download Video / Reel MP4',
          'HD MP4'
        );
      }
      if (videos.length >= 3) break;
    }
  }

  const titleMatch = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
  const rawTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]).trim() : '';
  const authorFromTitle = rawTitle.match(/^(.+?)\s+on\s+Instagram:/i)?.[1]?.trim() || '';
  const title = rawTitle ? rawTitle.slice(0, 140) : 'Instagram Video';

  const thumbMatch =
    html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i) ||
    html.match(/\\"display_url\\"\s*:\s*\\"((?:[^"\\]|\\.)+)\\"/) ||
    html.match(/"display_url"\s*:\s*"((?:[^"\\]|\\.)+)"/);
  const thumbnail = thumbMatch?.[1] ? decodeInstagramJsonUrl(thumbMatch[1]) : '';

  return {
    videos,
    title,
    author: authorFromTitle || 'Instagram Public Reel',
    thumbnail,
  };
}

/**
 * 5. Built-in Public Metadata Extractor for Instagram public reel / post / tv / share links
 */
async function extractInstagramDirect(videoUrl: string): Promise<ExtractedVideoResult | null> {
  const fbBotHeaders: Record<string, string> = {
    'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  };
  const googleBotHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  };
  const mobileHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  };

  let canonicalUrl = videoUrl;
  let bestTitle = 'Instagram Video';
  let bestAuthor = 'Instagram Public Reel';
  let bestThumb = '';

  const buildResult = (
    parsed: ReturnType<typeof extractInstagramFromHtml>,
    sourceUrl: string
  ): ExtractedVideoResult | null => {
    if (parsed.title && parsed.title !== 'Instagram Video' && bestTitle === 'Instagram Video') {
      bestTitle = parsed.title;
    }
    if (parsed.author && parsed.author !== 'Instagram Public Reel' && bestAuthor === 'Instagram Public Reel') {
      bestAuthor = parsed.author;
    }
    if (parsed.thumbnail && !bestThumb) {
      bestThumb = parsed.thumbnail;
    }
    if (parsed.videos.length === 0) return null;

    const formats: VideoFormatOption[] = [];
    parsed.videos.slice(0, 3).forEach((v, idx) => {
      const opt = buildFormatOption({
        id: idx === 0 ? 'ig-hd' : `ig-alt-${idx}`,
        label: v.label,
        quality: v.quality,
        ext: 'mp4',
        rawUrl: v.url,
        title: bestTitle,
        noWatermark: true,
      });
      if (opt) formats.push(opt);
    });
    if (formats.length === 0) return null;
    return {
      platform: 'instagram',
      title: bestTitle,
      author: bestAuthor,
      thumbnail: bestThumb,
      sourceUrl,
      formats,
    };
  };

  // Step A: Direct fetch with facebookexternalhit UA (resolves /share/ & instagr.am redirects and returns video_versions JSON)
  const stepA = await fetchValidatedRedirectHtml(videoUrl, PLATFORM_ALLOWED_HOSTS.instagram, fbBotHeaders);
  if (stepA?.html) {
    canonicalUrl = stepA.finalUrl || videoUrl;
    const resA = buildResult(extractInstagramFromHtml(stepA.html), canonicalUrl);
    if (resA) return resA;
  }

  // Step B: Official Instagram compact embed pages (returns double-escaped "video_url" directly)
  const shortcode = extractInstagramShortcode(canonicalUrl) || extractInstagramShortcode(videoUrl);
  if (shortcode) {
    const embedAttempts: Array<{ url: string; headers: Record<string, string> }> = [
      { url: `https://www.instagram.com/p/${shortcode}/embed/captioned/`, headers: fbBotHeaders },
      { url: `https://www.instagram.com/reel/${shortcode}/embed/captioned/`, headers: mobileHeaders },
    ];
    for (const attempt of embedAttempts) {
      const embedRes = await fetchValidatedRedirectHtml(attempt.url, PLATFORM_ALLOWED_HOSTS.instagram, attempt.headers);
      if (!embedRes?.html) continue;
      const resB = buildResult(extractInstagramFromHtml(embedRes.html), canonicalUrl);
      if (resB) return resB;
    }
  }

  // Step C: Googlebot UA fallback (returns full metadata + video_versions array)
  const stepC = await fetchValidatedRedirectHtml(canonicalUrl, PLATFORM_ALLOWED_HOSTS.instagram, googleBotHeaders);
  if (stepC?.html) {
    const resC = buildResult(extractInstagramFromHtml(stepC.html), stepC.finalUrl || canonicalUrl);
    if (resC) return resC;
  }

  return null;
}

const YOUTUBE_VR_USER_AGENT =
  'com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip';
const YOUTUBE_ANDROID_USER_AGENT =
  'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip';
const YOUTUBE_IOS_USER_AGENT =
  'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)';

function getYouTubeStreamUserAgent(streamUrl: string): string {
  try {
    const client = new URL(streamUrl).searchParams.get('c') || '';
    if (client === 'IOS') return YOUTUBE_IOS_USER_AGENT;
    if (client === 'ANDROID') return YOUTUBE_ANDROID_USER_AGENT;
  } catch {
    // ignore URL parse error
  }
  return YOUTUBE_VR_USER_AGENT;
}

function extractYouTubeVideoId(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : '';
    }
    const vParam = parsed.searchParams.get('v');
    if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) return vParam;
    const pathMatch = parsed.pathname.match(/\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})/i);
    if (pathMatch?.[1]) return pathMatch[1];
    return '';
  } catch {
    const m = String(rawUrl || '').match(/(?:v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/i);
    return m?.[1] || '';
  }
}

/**
 * 6. Built-in Public YouTube & Shorts Extractor via multi-client YouTube Innertube fallback
 */
async function extractYouTubeDirect(
  videoUrl: string
): Promise<{ result: ExtractedVideoResult | null; botBlocked: boolean }> {
  const videoId = extractYouTubeVideoId(videoUrl);
  if (!videoId) return { result: null, botBlocked: false };

  const clients: Array<{ client: Record<string, any>; ua: string }> = [
    {
      client: {
        clientName: 'ANDROID_VR',
        clientVersion: '1.60.19',
        deviceMake: 'Oculus',
        deviceModel: 'Quest 3',
        osName: 'Android',
        osVersion: '12L',
        hl: 'en',
        gl: 'US',
      },
      ua: YOUTUBE_VR_USER_AGENT,
    },
    {
      client: {
        clientName: 'ANDROID',
        clientVersion: '20.10.38',
        androidSdkVersion: 34,
        hl: 'en',
        gl: 'US',
      },
      ua: YOUTUBE_ANDROID_USER_AGENT,
    },
    {
      client: {
        clientName: 'IOS',
        clientVersion: '20.10.4',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        osName: 'iPhone',
        osVersion: '18.3.2.22D82',
        hl: 'en',
        gl: 'US',
      },
      ua: YOUTUBE_IOS_USER_AGENT,
    },
  ];

  let botBlocked = false;

  for (const cfg of clients) {
    try {
      const payload = {
        context: { client: cfg.client },
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
      };
      const res = await fetchWithTimeout('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': cfg.ua,
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) continue;

      const data: any = await res.json();
      const status = data?.playabilityStatus?.status;
      if (status === 'LOGIN_REQUIRED') {
        botBlocked = true;
        continue;
      }
      if (!data || status !== 'OK') continue;

      const details = data.videoDetails || {};
      const title = String(details.title || 'YouTube Video').trim().slice(0, 140);
      const author = String(details.author || 'YouTube Channel').trim();
      const durationSec = Number(details.lengthSeconds || 0) || undefined;
      const thumbs: any[] = Array.isArray(details?.thumbnail?.thumbnails) ? details.thumbnail.thumbnails : [];
      const bestThumb =
        thumbs
          .filter((t) => typeof t?.url === 'string' && /^https?:\/\//i.test(t.url))
          .sort((a, b) => (Number(b.width) || 0) - (Number(a.width) || 0))[0]?.url ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      const streamingData = data.streamingData || {};
      const muxedFormats: any[] = Array.isArray(streamingData.formats) ? streamingData.formats : [];
      const adaptiveFormats: any[] = Array.isArray(streamingData.adaptiveFormats) ? streamingData.adaptiveFormats : [];

      const formats: VideoFormatOption[] = [];
      const seenUrls = new Set<string>();

      // 1. Combined MP4 streams (Video + Audio ready to play everywhere)
      muxedFormats
        .filter((f) => f?.url && String(f.mimeType || '').includes('video/mp4'))
        .sort((a, b) => (Number(b.height) || 0) - (Number(a.height) || 0))
        .forEach((f, idx) => {
          if (seenUrls.has(f.url)) return;
          seenUrls.add(f.url);
          const qLabel = String(f.qualityLabel || '360p');
          const opt = buildFormatOption({
            id: `yt-muxed-${f.itag || idx}`,
            label: `MP4 ${qLabel} (Video + Audio)`,
            quality: `${qLabel} MP4`,
            ext: 'mp4',
            rawUrl: String(f.url),
            title,
            sizeBytes: Number(f.contentLength || 0) || undefined,
          });
          if (opt) formats.push(opt);
        });

      // 2. Best HD Adaptive MP4 video streams (clearly labeled Video Only)
      for (const targetHeight of [1080, 720]) {
        const hd = adaptiveFormats.find(
          (f) =>
            f?.url &&
            !seenUrls.has(f.url) &&
            Number(f.height) === targetHeight &&
            String(f.mimeType || '').includes('video/mp4') &&
            String(f.mimeType || '').includes('avc1')
        );
        if (hd) {
          seenUrls.add(hd.url);
          const opt = buildFormatOption({
            id: `yt-hd-${targetHeight}`,
            label: `MP4 ${targetHeight}p HD (Video Only)`,
            quality: `${targetHeight}p HD`,
            ext: 'mp4',
            rawUrl: String(hd.url),
            title,
            sizeBytes: Number(hd.contentLength || 0) || undefined,
          });
          if (opt) formats.push(opt);
        }
      }

      // 3. Best Audio stream (M4A — direct AAC audio compatible on Android, iPhone & PC)
      const audioStream = adaptiveFormats
        .filter((f) => f?.url && String(f.mimeType || '').includes('audio/mp4'))
        .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0))[0];
      if (audioStream?.url && !seenUrls.has(audioStream.url)) {
        seenUrls.add(audioStream.url);
        const kbps = audioStream.bitrate ? Math.round(Number(audioStream.bitrate) / 1000) : 128;
        const opt = buildFormatOption({
          id: 'yt-audio-m4a',
          label: 'Original Audio (M4A)',
          quality: `${kbps}kbps Audio`,
          ext: 'm4a',
          rawUrl: String(audioStream.url),
          title,
          sizeBytes: Number(audioStream.contentLength || 0) || undefined,
        });
        if (opt) formats.push(opt);
      }

      if (formats.length > 0) {
        return {
          result: {
            platform: 'youtube',
            title,
            author,
            thumbnail: bestThumb,
            durationSec,
            sourceUrl: `https://www.youtube.com/watch?v=${videoId}`,
            formats,
          },
          botBlocked: false,
        };
      }
    } catch {
      // try next Innertube client
    }
  }

  return { result: null, botBlocked };
}

/**
 * GET /api/downloader/config
 * Strictly returns ONLY public non-secret configuration for save.twinghisabi.site
 */
router.get('/config', async (req: Request, res: Response) => {
  const settings = await loadDownloaderSettings();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const ads = resolveAdSnippetsForHost(host, settings);
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Vary', 'Host, X-Forwarded-Host');
  return res.json({
    siteName: settings.siteName,
    taglineEn: settings.taglineEn,
    taglineBn: settings.taglineBn,
    adsEnabled: settings.adsEnabled && settings.adNetwork !== 'none',
    downloadInterstitialEnabled:
      settings.adsEnabled && settings.adNetwork !== 'none' && settings.downloadInterstitialEnabled !== false,
    appDownloadCountdownSec: Math.min(15, Math.max(5, Number(settings.appDownloadCountdownSec) || 10)),
    adNetwork: settings.adNetwork,
    topBannerHtml: ads.topBannerHtml,
    bottomBannerHtml: ads.bottomBannerHtml,
    nativeBannerHtml: ads.nativeBannerHtml,
    wideBannerHtml: ads.wideBannerHtml,
    platforms: {
      facebook: settings.facebookEnabled,
      tiktok: settings.tiktokEnabled,
      instagram: settings.instagramEnabled,
      youtube: settings.youtubeEnabled,
    },
    providersReady: {
      tiktok: true,
      externalApiConfigured: Boolean(
        (process.env.DOWNLOADER_RAPIDAPI_KEY || settings.rapidApiKey) &&
          (process.env.DOWNLOADER_RAPIDAPI_HOST || settings.rapidApiHost)
      ) || Boolean(process.env.COBALT_API_URL || settings.cobaltApiUrl),
    },
  });
});

/**
 * GET /api/downloader/ad-frame?slot=top|bottom|native
 * Serves an isolated same-origin HTML frame for Adsterra display banners on save.twinghisabi.site
 * so each unit gets a real origin, real Referer, isolated window.atOptions, and reports real
 * visibility/height back to the parent via postMessage (preventing empty white boxes).
 */
router.get('/ad-frame', async (req: Request, res: Response) => {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const cleanHost = host.split(',')[0].trim().split(':')[0];
  const isAllowedHost =
    isSaveDownloaderRequestHost(host) ||
    cleanHost === 'twinghisabi.site' ||
    cleanHost.endsWith('.twinghisabi.site') ||
    cleanHost.endsWith('.run.app') ||
    cleanHost === 'localhost' ||
    cleanHost === '127.0.0.1';
  if (!isAllowedHost) {
    return res.status(403).send('Forbidden');
  }

  const slot = String(req.query.slot || '').toLowerCase();
  if (!['top', 'result', 'popup', 'bottom', 'native', 'wide'].includes(slot)) {
    return res.status(400).send('Invalid slot');
  }

  const settings = await loadDownloaderSettings();
  const ads = resolveAdSnippetsForHost(host, settings);
  const snippet =
    slot === 'top' || slot === 'result'
      ? ads.topBannerHtml
      : slot === 'wide'
      ? ads.wideBannerHtml
      : slot === 'bottom' || slot === 'popup'
      ? ads.bottomBannerHtml
      : ads.nativeBannerHtml;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader(
    'Content-Security-Policy',
    "frame-ancestors 'self' https://twinghisabi.site https://*.twinghisabi.site https://*.run.app http://localhost:* http://127.0.0.1:*"
  );
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (!snippet.trim()) {
    return res.send('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  }

  const expectedMinH =
    slot === 'top' || slot === 'result' ? 50 : slot === 'wide' ? 60 : slot === 'bottom' || slot === 'popup' ? 250 : 120;
  const safeSlotJson = JSON.stringify(slot);

  return res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="referrer" content="strict-origin-when-cross-origin" />
  <base target="_blank" rel="noopener noreferrer" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      font-family: system-ui, -apple-system, sans-serif;
    }
    img, iframe, ins { max-width: 100% !important; }
  </style>
</head>
<body>
  <div id="ad-root" style="width:100%;display:flex;align-items:center;justify-content:center;">${snippet}</div>
  <script>
    (function() {
      var slot = ${safeSlotJson};
      var minH = ${expectedMinH};
      var root = document.getElementById('ad-root');
      var lastReady = false;
      var lastHeight = 0;

      function iframeHasRealCreative(el) {
        try {
          var doc = el.contentDocument || (el.contentWindow && el.contentWindow.document);
          if (!doc || !doc.body) return false;
          // If same-origin/about:blank, require actual visible media or text inside the frame
          var imgs = doc.body.querySelectorAll('img');
          for (var j = 0; j < imgs.length; j++) {
            if (imgs[j].complete && imgs[j].naturalWidth >= 40) return true;
          }
          if (doc.body.querySelector('video, canvas, svg')) return true;
          var nested = doc.body.querySelectorAll('iframe');
          for (var k = 0; k < nested.length; k++) {
            var nr = nested[k].getBoundingClientRect();
            if (nr.height >= 36 && nr.width >= 100 && iframeHasRealCreative(nested[k])) return true;
          }
          var txt = (doc.body.innerText || doc.body.textContent || '').trim();
          if (txt.length >= 6) return true;
          return false;
        } catch (err) {
          // SecurityError means the inner iframe loaded a real cross-origin ad server page
          return true;
        }
      }

      function measure() {
        if (!root) return;
        var hasVisibleAd = false;
        var bestH = 0;
        var nodes = root.querySelectorAll('iframe, img, video, ins, a, div');
        for (var i = 0; i < nodes.length; i++) {
          var el = nodes[i];
          if (el.id === 'ad-root') continue;
          var tag = el.tagName;
          var r = el.getBoundingClientRect();
          if (tag === 'IFRAME' && r.height >= 40 && r.width >= 100 && iframeHasRealCreative(el)) {
            hasVisibleAd = true;
            if (r.height > bestH) bestH = r.height;
          } else if (tag === 'IMG' && el.complete && el.naturalWidth >= 40 && r.height >= 36) {
            hasVisibleAd = true;
            if (r.height > bestH) bestH = r.height;
          } else if (tag === 'VIDEO' && r.height >= 36 && r.width >= 100) {
            hasVisibleAd = true;
            if (r.height > bestH) bestH = r.height;
          } else if ((tag === 'DIV' || tag === 'INS' || tag === 'A') && !/^container-/.test(el.id || '') && el.textContent && el.textContent.trim().length > 4 && r.height >= 40 && r.width >= 100) {
            hasVisibleAd = true;
            if (r.height > bestH) bestH = r.height;
          }
        }
        if (!hasVisibleAd && root.children.length > 0 && root.scrollHeight >= 52) {
          hasVisibleAd = true;
          bestH = Math.max(bestH, root.scrollHeight);
        }
        var h = hasVisibleAd ? Math.min(Math.max(Math.ceil(bestH), minH), 640) : 0;
        if (hasVisibleAd !== lastReady || Math.abs(h - lastHeight) > 6) {
          lastReady = hasVisibleAd;
          lastHeight = h;
          try {
            window.parent.postMessage({ type: 'twingsave-ad-state', slot: slot, ready: hasVisibleAd, height: h }, '*');
          } catch (e) {}
        }
      }

      if (typeof MutationObserver !== 'undefined' && root) {
        new MutationObserver(function() { setTimeout(measure, 180); }).observe(root, { childList: true, subtree: true, attributes: true });
      }
      window.addEventListener('load', function() { setTimeout(measure, 350); setTimeout(measure, 1200); setTimeout(measure, 2500); });
      var checks = 0;
      var timer = setInterval(function() {
        measure();
        checks++;
        if (checks >= 40) clearInterval(timer);
      }, 450);
    })();
  </script>
</body>
</html>`);
});

/**
 * POST /api/downloader/extract
 * Extracts real downloadable formats from a supported public video URL
 */
router.post('/extract', async (req: Request, res: Response) => {
  try {
    const ip = getClientIp(req);
    if (!checkRateLimit(ip)) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a minute and try again.',
        errorBn: 'অনেক বেশিবার চেষ্টা করা হয়েছে। দয়া করে ১ মিনিট পর আবার চেষ্টা করুন।',
      });
    }

    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl || rawUrl.length > 2048) {
      return res.status(400).json({
        error: 'Please paste a valid public video link.',
        errorBn: 'দয়া করে একটি সঠিক পাবলিক ভিডিও লিংক পেস্ট করুন।',
      });
    }

    const detected = detectAllowedPlatform(rawUrl);
    if (!detected) {
      return res.status(400).json({
        error: 'Unsupported link. Please paste a valid Facebook, TikTok, or Instagram public video URL.',
        errorBn: 'এই লিংকটি সমর্থিত নয়। দয়া করে সঠিক Facebook, TikTok অথবা Instagram ভিডিও লিংক দিন।',
      });
    }

    const settings = await loadDownloaderSettings();
    const { platform, url } = detected;

    const platformEnabled =
      (platform === 'facebook' && settings.facebookEnabled) ||
      (platform === 'tiktok' && settings.tiktokEnabled) ||
      (platform === 'instagram' && settings.instagramEnabled) ||
      (platform === 'youtube' && settings.youtubeEnabled);

    if (!platformEnabled) {
      return res.status(403).json({
        error: `${platform.charAt(0).toUpperCase() + platform.slice(1)} downloads are currently disabled on this site.`,
        errorBn: `বর্তমানে এই সাইটে ${platform.charAt(0).toUpperCase() + platform.slice(1)} ডাউনলোড বন্ধ রাখা হয়েছে।`,
      });
    }

    const cleanUrl = url.toString();
    const rapidApiKey = (process.env.DOWNLOADER_RAPIDAPI_KEY || settings.rapidApiKey || '').trim();
    const rapidApiHost = (process.env.DOWNLOADER_RAPIDAPI_HOST || settings.rapidApiHost || '').trim();
    const cobaltApiUrl = (process.env.COBALT_API_URL || settings.cobaltApiUrl || '').trim();

    let result: ExtractedVideoResult | null = null;
    let youtubeBotBlocked = false;

    // 1. TikTok: Try instant no-watermark TikWM API first
    if (platform === 'tiktok') {
      try {
        result = await extractTikTokViaTikwm(cleanUrl);
      } catch {
        result = null;
      }
    }

    // 2. Try configured RapidAPI provider (if set — can also provide muxed 1080p YouTube)
    if (!result && rapidApiKey && rapidApiHost) {
      try {
        result = await extractViaRapidApi(cleanUrl, platform, rapidApiKey, rapidApiHost);
      } catch {
        result = null;
      }
    }

    // 3. Try configured Cobalt API instance (if set)
    if (!result && cobaltApiUrl) {
      try {
        result = await extractViaCobalt(cleanUrl, platform, cobaltApiUrl);
      } catch {
        result = null;
      }
    }

    // 4. Built-in extractors for YouTube, Facebook, and Instagram
    if (!result && platform === 'youtube') {
      try {
        const yt = await extractYouTubeDirect(cleanUrl);
        result = yt.result;
        youtubeBotBlocked = yt.botBlocked;
      } catch {
        result = null;
      }
    }
    if (!result && platform === 'facebook') {
      try {
        result = await extractFacebookDirect(cleanUrl);
      } catch {
        result = null;
      }
    }
    if (!result && platform === 'instagram') {
      try {
        result = await extractInstagramDirect(cleanUrl);
      } catch {
        result = null;
      }
    }

    if (!result) {
      const label =
        platform === 'youtube'
          ? 'YouTube'
          : platform === 'facebook'
          ? 'Facebook'
          : platform === 'instagram'
          ? 'Instagram'
          : 'TikTok';
      return res.status(422).json({
        error:
          platform === 'youtube' && youtubeBotBlocked
            ? 'YouTube temporarily blocked direct server access for this video/Short. Please try another public link or retry in a few minutes.'
            : platform === 'youtube'
            ? 'Could not fetch this YouTube video right now. Make sure it is a public, non-age-restricted video or Short and try again.'
            : platform === 'facebook' || platform === 'instagram'
            ? `Could not fetch this ${label} video right now. Please make sure the post is Public (not Private, Friends-only, or Group-only) and copy the direct video/reel link, then try again.`
            : 'Could not find a downloadable video at this link. Please verify the post is public and try again.',
        errorBn:
          platform === 'youtube' && youtubeBotBlocked
            ? 'YouTube বর্তমানে এই ভিডিও বা Shorts-টির সরাসরি সার্ভার অ্যাক্সেস সাময়িকভাবে সীমিত করেছে। কিছুক্ষণ পর অথবা অন্য একটি লিংক দিয়ে আবার চেষ্টা করুন।'
            : platform === 'youtube'
            ? 'এই YouTube ভিডিওটি এখনই পাওয়া যায়নি। ভিডিওটি অবশ্যই Public (প্রাইভেট বা বয়স-সীমিত নয়) হতে হবে। সঠিক লিংক দিয়ে আবার চেষ্টা করুন।'
            : platform === 'facebook' || platform === 'instagram'
            ? `এই ${label} ভিডিওটি এখনই পাওয়া যায়নি। ভিডিওটি অবশ্যই Public হতে হবে (Private বা Group ভিডিও নামানো যায় না)। অনুগ্রহ করে ভিডিওর সরাসরি লিংক কপি করে আবার চেষ্টা করুন।`
            : 'এই লিংক থেকে ভিডিওটি পাওয়া যায়নি। লিংকটি সঠিক ও Public আছে কিনা পরীক্ষা করে আবার চেষ্টা করুন।',
      });
    }

    if (result.thumbnail && !/^https?:\/\//i.test(result.thumbnail.trim())) {
      result.thumbnail = '';
    }

    return res.json({ success: true, video: result });
  } catch (err: any) {
    console.error('Downloader extract error:', err?.message || err);
    return res.status(500).json({
      error: 'Something went wrong while reading the link. Please try again.',
      errorBn: 'লিংকটি যাচাই করতে সমস্যা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
    });
  }
});

/**
 * GET /api/downloader/stream?token=...
 * HMAC-signed, allowlist-restricted attachment download proxy (prevents open proxy abuse)
 */
router.get('/stream', async (req: Request, res: Response) => {
  const token = String(req.query.token || '').trim();
  const payload = verifyStreamToken(token);
  if (!payload) {
    return res.status(403).send('Download link expired or invalid. Please re-analyze the video URL.');
  }

  if (!isAllowedMediaCdnUrl(payload.u)) {
    return res.status(403).send('Blocked media host.');
  }

  try {
    let currentUrl = payload.u;
    let upstream: globalThis.Response | null = null;

    for (let hop = 0; hop < 4; hop++) {
      if (!isAllowedMediaCdnUrl(currentUrl)) {
        return res.status(403).send('Blocked redirect host.');
      }
      const isGoogleVideo = currentUrl.includes('googlevideo.com');
      const r = await fetchWithTimeout(
        currentUrl,
        {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': isGoogleVideo
              ? getYouTubeStreamUserAgent(currentUrl)
              : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          },
        },
        25000
      );
      if (r.status >= 300 && r.status < 400) {
        const loc = r.headers.get('location');
        if (!loc) break;
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      upstream = r;
      break;
    }

    if (!upstream || !upstream.ok || !upstream.body) {
      return res.redirect(302, payload.u);
    }

    const safeFile = payload.f.replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', payload.m || upstream.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFile}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');

    const contentLen = upstream.headers.get('content-length');
    if (contentLen) res.setHeader('Content-Length', contentLen);

    const reader = upstream.body.getReader();
    req.on('close', () => {
      reader.cancel().catch(() => {});
    });

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        const ok = res.write(Buffer.from(value));
        if (!ok) {
          await new Promise<void>((resolve) => res.once('drain', resolve));
        }
      }
    }
    res.end();
  } catch (err: any) {
    console.warn('Downloader stream fallback:', err?.message || err);
    if (!res.headersSent) {
      return res.redirect(302, payload.u);
    }
    try {
      res.end();
    } catch {}
  }
});

export default router;
