export type DownloaderPlatform = 'all' | 'facebook' | 'tiktok' | 'instagram' | 'youtube';

const SAVE_ROUTE_PATHS = new Set([
  '/save',
  '/downloader',
  '/apps',
  '/facebook-video-downloader',
  '/tiktok-video-downloader',
  '/instagram-video-downloader',
  '/youtube-video-downloader',
  '/fb-downloader',
  '/tt-downloader',
  '/ig-downloader',
  '/yt-downloader',
  '/youtube-shorts-downloader',
]);

export function isSaveDownloaderHostname(rawHostname: string): boolean {
  const host = String(rawHostname || '')
    .trim()
    .toLowerCase()
    .split(':')[0];
  if (!host) return false;
  return (
    host === 'clipsave.twinghisabi.site' ||
    host === 'save.twinghisabi.site' ||
    host === 'dl.twinghisabi.site' ||
    host.startsWith('clipsave.') ||
    host.startsWith('save.') ||
    host.startsWith('dl.')
  );
}

export function isSaveDownloaderPath(pathname: string): boolean {
  const clean = (String(pathname || '/').replace(/\/+$/, '') || '/').toLowerCase();
  return SAVE_ROUTE_PATHS.has(clean) || clean.startsWith('/apps/');
}

export function isSaveDownloaderRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname || '';
  const path = window.location.pathname || '/';
  if (isSaveDownloaderHostname(host)) return true;
  if (isSaveDownloaderPath(path)) return true;
  try {
    const params = new URLSearchParams(window.location.search || '');
    if (params.get('site') === 'save') return true;
  } catch {
    // ignore URL parse issues
  }
  return false;
}

export function getInitialPlatformFromPath(pathname: string): DownloaderPlatform {
  const clean = String(pathname || '/').replace(/\/+$/, '').toLowerCase();
  if (clean.includes('facebook') || clean === '/fb-downloader') return 'facebook';
  if (clean.includes('tiktok') || clean === '/tt-downloader') return 'tiktok';
  if (clean.includes('instagram') || clean === '/ig-downloader') return 'instagram';
  if (clean.includes('youtube') || clean === '/yt-downloader') return 'youtube';
  return 'all';
}

export function getPathForPlatform(platform: DownloaderPlatform, isSubdomain: boolean): string {
  if (platform === 'facebook') return '/facebook-video-downloader';
  if (platform === 'tiktok') return '/tiktok-video-downloader';
  if (platform === 'instagram') return '/instagram-video-downloader';
  if (platform === 'youtube') return '/youtube-video-downloader';
  return isSubdomain ? '/' : '/save';
}

export function detectPlatformFromUrl(url: string): DownloaderPlatform | null {
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase();
    if (
      host.includes('facebook.com') ||
      host === 'fb.watch' ||
      host.endsWith('.fb.watch') ||
      host === 'fb.com' ||
      host.endsWith('.fb.com')
    ) {
      return 'facebook';
    }
    if (host.includes('tiktok.com')) {
      return 'tiktok';
    }
    if (host.includes('instagram.com') || host === 'instagr.am' || host.endsWith('.instagr.am')) {
      return 'instagram';
    }
    if (host.includes('youtube.com') || host === 'youtu.be' || host.endsWith('.youtu.be')) {
      return 'youtube';
    }
    return null;
  } catch {
    return null;
  }
}
