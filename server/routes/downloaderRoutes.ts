import express, { Request, Response } from 'express';
import crypto from 'crypto';
import net from 'net';
import { getSystemConfig } from '../db';

const router = express.Router();

// Ephemeral in-memory fallback secret when JWT_SECRET is not set (never a hardcoded string)
const EPHEMERAL_STREAM_SECRET = crypto.randomBytes(32).toString('hex');
function getStreamSigningSecret(): string {
  return process.env.JWT_SECRET || EPHEMERAL_STREAM_SECRET;
}

const STREAM_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const EXTRACT_TIMEOUT_MS = 12000;
const MAX_HTML_BYTES = 1.5 * 1024 * 1024;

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

export const DEFAULT_DOWNLOADER_SETTINGS: DownloaderSettings = {
  siteName: 'TwingSave',
  taglineEn: 'Free HD video downloader — fast, clean, and no watermark.',
  taglineBn: 'যেকোনো পাবলিক ভিডিও ও রিলস ডাউনলোড করুন একদম ফ্রি ও ওয়াটারমার্ক ছাড়া।',
  adsEnabled: true,
  adNetwork: 'adsterra',
  topBannerHtml: '',
  bottomBannerHtml: '',
  nativeBannerHtml: '',
  facebookEnabled: true,
  tiktokEnabled: true,
  instagramEnabled: true,
  youtubeEnabled: false, // Disabled by default to reduce domain/policy risk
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
    return {
      ...DEFAULT_DOWNLOADER_SETTINGS,
      ...stored,
      facebookEnabled: stored.facebookEnabled !== false,
      tiktokEnabled: stored.tiktokEnabled !== false,
      instagramEnabled: stored.instagramEnabled !== false,
      youtubeEnabled: Boolean(stored.youtubeEnabled),
      adsEnabled: stored.adsEnabled !== false,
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
  youtube: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'],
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
  ext: 'mp4' | 'mp3' | 'jpg';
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
  ext: 'mp4' | 'mp3' | 'jpg';
  rawUrl: string;
  title: string;
  noWatermark?: boolean;
  sizeBytes?: number;
}): VideoFormatOption | null {
  const raw = String(params.rawUrl || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return null;
  const filename = sanitizeFilename(params.title, params.ext);
  const mime = params.ext === 'mp3' ? 'audio/mpeg' : params.ext === 'jpg' ? 'image/jpeg' : 'video/mp4';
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
  try {
    return JSON.parse(`"${raw.replace(/\\/g, '\\\\').replace(/\\\\u/g, '\\u').replace(/\\\\\//g, '/').replace(/"/g, '\\"')}"`);
  } catch {
    return raw
      .replace(/\\u0025/g, '%')
      .replace(/\\u0026/g, '&')
      .replace(/\\u003C/gi, '<')
      .replace(/\\u003E/gi, '>')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&');
  }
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
): Promise<string | null> {
  let currentUrl = startUrl;
  for (let hop = 0; hop < 5; hop++) {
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
    if (!reader) return await res.text();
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
    return Buffer.concat(chunks).toString('utf8');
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

/**
 * 4. Built-in Public Metadata Extractor for Facebook public video / watch links
 */
async function extractFacebookDirect(videoUrl: string): Promise<ExtractedVideoResult | null> {
  const html = await fetchValidatedRedirectHtml(videoUrl, PLATFORM_ALLOWED_HOSTS.facebook, {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Sec-Fetch-Mode': 'navigate',
  });
  if (!html) return null;

  const pickFirstMatch = (patterns: RegExp[]): string => {
    for (const re of patterns) {
      const m = html.match(re);
      if (m && m[1]) {
        const cleaned = decodeHtmlJsonString(m[1]).replace(/&amp;/g, '&');
        if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
          return cleaned;
        }
      }
    }
    return '';
  };

  const hdUrl = pickFirstMatch([
    /"browser_native_hd_url":"([^"]+)"/,
    /"playable_url_quality_hd":"([^"]+)"/,
    /hd_src_no_ratelimit:"([^"]+)"/,
    /hd_src:"([^"]+)"/,
  ]);
  const sdUrl = pickFirstMatch([
    /"browser_native_sd_url":"([^"]+)"/,
    /"playable_url":"([^"]+)"/,
    /sd_src_no_ratelimit:"([^"]+)"/,
    /sd_src:"([^"]+)"/,
    /<meta[^>]+property="og:video(?::secure_url)?"[^>]+content="([^"]+)"/i,
  ]);

  const titleMatch =
    html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i) ||
    html.match(/<title>([^<]+)<\/title>/i);
  const title = titleMatch?.[1]
    ? titleMatch[1].replace(/\s*\|\s*Facebook.*$/i, '').replace(/&amp;/g, '&').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).trim().slice(0, 140)
    : 'Facebook Video';

  const thumbMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
  const thumbnail = thumbMatch?.[1] ? thumbMatch[1].replace(/&amp;/g, '&') : '';

  const formats: VideoFormatOption[] = [];
  if (hdUrl) {
    const opt = buildFormatOption({
      id: 'fb-hd',
      label: 'Download Video in HD',
      quality: 'HD 720p/1080p',
      ext: 'mp4',
      rawUrl: hdUrl,
      title,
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
      title,
    });
    if (opt) formats.push(opt);
  }

  if (formats.length === 0) return null;
  return {
    platform: 'facebook',
    title,
    author: 'Facebook Public Video',
    thumbnail,
    sourceUrl: videoUrl,
    formats,
  };
}

/**
 * 5. Built-in Public Metadata Extractor for Instagram public reel / post links
 */
async function extractInstagramDirect(videoUrl: string): Promise<ExtractedVideoResult | null> {
  const html = await fetchValidatedRedirectHtml(videoUrl, PLATFORM_ALLOWED_HOSTS.instagram, {
    'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  });
  if (!html) return null;

  const videoMatch =
    html.match(/<meta[^>]+property="og:video(?::secure_url)?"[^>]+content="([^"]+)"/i) ||
    html.match(/"video_url":"([^"]+)"/);
  const rawVideo = videoMatch?.[1] ? decodeHtmlJsonString(videoMatch[1]).replace(/&amp;/g, '&') : '';
  if (!rawVideo || !/^https?:\/\//i.test(rawVideo)) return null;

  const titleMatch = html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i);
  const title = titleMatch?.[1]
    ? titleMatch[1].replace(/&amp;/g, '&').trim().slice(0, 140)
    : 'Instagram Video';
  const thumbMatch = html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i);
  const thumbnail = thumbMatch?.[1] ? thumbMatch[1].replace(/&amp;/g, '&') : '';

  const opt = buildFormatOption({
    id: 'ig-hd',
    label: 'Download Video / Reel MP4',
    quality: 'HD MP4',
    ext: 'mp4',
    rawUrl: rawVideo,
    title,
    noWatermark: true,
  });
  if (!opt) return null;

  return {
    platform: 'instagram',
    title,
    author: 'Instagram Public Reel',
    thumbnail,
    sourceUrl: videoUrl,
    formats: [opt],
  };
}

/**
 * GET /api/downloader/config
 * Strictly returns ONLY public non-secret configuration for save.twinghisabi.site
 */
router.get('/config', async (_req: Request, res: Response) => {
  const settings = await loadDownloaderSettings();
  return res.json({
    siteName: settings.siteName,
    taglineEn: settings.taglineEn,
    taglineBn: settings.taglineBn,
    adsEnabled: settings.adsEnabled,
    adNetwork: settings.adNetwork,
    topBannerHtml: settings.adsEnabled ? settings.topBannerHtml || '' : '',
    bottomBannerHtml: settings.adsEnabled ? settings.bottomBannerHtml || '' : '',
    nativeBannerHtml: settings.adsEnabled ? settings.nativeBannerHtml || '' : '',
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

    // 1. TikTok: Try instant no-watermark TikWM API first
    if (platform === 'tiktok') {
      try {
        result = await extractTikTokViaTikwm(cleanUrl);
      } catch {
        result = null;
      }
    }

    // 2. Try configured RapidAPI provider (if set)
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

    // 4. Built-in public metadata fallback for Facebook / Instagram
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
      return res.status(422).json({
        error:
          platform === 'facebook' || platform === 'instagram'
            ? `Could not extract this ${platform} video automatically. Make sure the video is Public (not private/group-only). If the platform blocks direct access, connect a RapidAPI or Cobalt API key in settings for 100% reliability.`
            : 'Could not find a downloadable video at this link. Please verify the post is public and try again.',
        errorBn:
          platform === 'facebook' || platform === 'instagram'
            ? `এই ${platform === 'facebook' ? 'Facebook' : 'Instagram'} ভিডিওটি এখনই আনা যায়নি। ভিডিওটি অবশ্যই Public হতে হবে (Private বা Group ভিডিও নামানো যায় না)। প্ল্যাটফর্ম ডাইরেক্ট অ্যাক্সেস ব্লক করলে অ্যাডমিন সেটিংসে একটি RapidAPI বা Cobalt API কী যুক্ত করলে সবসময় কাজ করবে।`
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
      const r = await fetchWithTimeout(
        currentUrl,
        {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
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
