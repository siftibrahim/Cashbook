import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Briefcase,
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  Film,
  Link2,
  Loader2,
  Music,
  Newspaper,
  Play,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import {
  DownloaderPlatform,
  detectPlatformFromUrl,
  getInitialPlatformFromPath,
  getPathForPlatform,
  isSaveDownloaderHostname,
  isSaveDownloaderPath,
} from '../../utils/saveSubdomain';
import { SafeAdSlot } from './SafeAdSlot';
import { AppsStoreView } from './AppsStoreView';
import { NewsPortalView } from './NewsPortalView';
import { LyricsHubView } from './LyricsHubView';
import { GlobalLanguagePicker } from './GlobalLanguagePicker';
import type { StoreAppItem } from '../../types/adminTypes';
import { trackPageVisit } from '../../utils/visitorTracker';
import { getAuthToken } from '../../services/apiService';

type Lang = 'bn' | 'en';
type LegalModalType = 'privacy' | 'terms' | 'dmca' | null;

const BusinessPlatformApp = lazy(() => import('../../App.tsx'));

interface PublicDownloaderConfig {
  siteName: string;
  taglineEn: string;
  taglineBn: string;
  adsEnabled: boolean;
  downloadInterstitialEnabled?: boolean;
  appDownloadCountdownSec?: number;
  adNetwork: 'adsterra' | 'monetag' | 'custom' | 'none';
  topBannerHtml: string;
  bottomBannerHtml: string;
  nativeBannerHtml: string;
  wideBannerHtml?: string;
  platforms: {
    facebook: boolean;
    tiktok: boolean;
    instagram: boolean;
    youtube: boolean;
  };
  providersReady: {
    tiktok: boolean;
    externalApiConfigured: boolean;
  };
}

interface VideoFormatOption {
  id: string;
  label: string;
  quality: string;
  ext: 'mp4' | 'mp3' | 'm4a' | 'jpg';
  noWatermark?: boolean;
  sizeBytes?: number;
  downloadUrl: string;
  directUrl: string;
}

interface ExtractedVideo {
  platform: 'facebook' | 'tiktok' | 'instagram' | 'youtube';
  title: string;
  author: string;
  thumbnail: string;
  durationSec?: number;
  sourceUrl: string;
  formats: VideoFormatOption[];
}

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

const PlatformEmblem: React.FC<{ platform: DownloaderPlatform; size?: 'lg' | 'sm' }> = ({
  platform,
  size = 'lg',
}) => {
  const dim = size === 'lg' ? 'w-14 h-14 rounded-2xl' : 'w-8 h-8 rounded-lg';
  const iconDim = size === 'lg' ? 'w-7 h-7' : 'w-4 h-4';

  const styleMap: Record<DownloaderPlatform, string> = {
    all: 'bg-gradient-to-br from-teal-600 to-sky-700 text-white shadow-sm',
    facebook: 'bg-gradient-to-br from-[#0ea5e9] to-[#1d4ed8] text-white shadow-sm',
    tiktok: 'bg-gradient-to-br from-slate-900 to-teal-700 text-white shadow-sm',
    instagram: 'bg-gradient-to-br from-[#e11d48] to-[#9333ea] text-white shadow-sm',
    youtube: 'bg-gradient-to-br from-[#dc2626] to-[#991b1b] text-white shadow-sm',
  };

  return (
    <div className={`${dim} ${styleMap[platform]} flex items-center justify-center shrink-0`}>
      {platform === 'facebook' ? (
        <span className={`${size === 'lg' ? 'text-3xl' : 'text-lg'} font-extrabold leading-none`}>f</span>
      ) : platform === 'youtube' ? (
        <Play className={iconDim} strokeWidth={2.3} fill="currentColor" />
      ) : platform === 'tiktok' ? (
        <Music className={iconDim} strokeWidth={2.4} />
      ) : platform === 'instagram' ? (
        <Film className={iconDim} strokeWidth={2.2} />
      ) : (
        <ArrowDownToLine className={iconDim} strokeWidth={2.4} />
      )}
    </div>
  );
};

export const TwingSaveApp: React.FC = () => {
  const isSubdomain = useMemo(
    () => (typeof window !== 'undefined' ? isSaveDownloaderHostname(window.location.hostname) : true),
    []
  );
  const businessHref = useMemo(() => {
    try {
      if (typeof window !== 'undefined' && getAuthToken()) {
        return '/dashboard';
      }
    } catch {
      // ignore storage errors
    }
    return '/';
  }, []);

  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved =
        typeof window !== 'undefined'
          ? window.localStorage.getItem('clipsave_global_lang') || window.localStorage.getItem('clipsave_lang')
          : null;
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });
  const [viewMode, setViewMode] = useState<'downloader' | 'apps' | 'news' | 'lyrics' | 'business'>(() => {
    if (typeof window === 'undefined') return 'business';
    const p = (window.location.pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
    if (p.startsWith('/apps')) return 'apps';
    if (p.startsWith('/news')) return 'news';
    if (p.startsWith('/lyrics')) return 'lyrics';
    if (p === '/login' || p === '/register' || p.startsWith('/dashboard') || p.startsWith('/app') || p.startsWith('/admin')) {
      return 'business';
    }
    if (isSaveDownloaderHostname(window.location.hostname) && p === '/') {
      return 'downloader';
    }
    if (isSaveDownloaderPath(p)) {
      return 'downloader';
    }
    return 'business';
  });
  const [platform, setPlatform] = useState<DownloaderPlatform>(() =>
    typeof window !== 'undefined' ? getInitialPlatformFromPath(window.location.pathname) : 'all'
  );
  const [config, setConfig] = useState<PublicDownloaderConfig | null>(null);
  const [appCountdownOverride, setAppCountdownOverride] = useState<number | null>(null);
  const [urlInput, setUrlInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<ExtractedVideo | null>(null);
  const [thumbBroken, setThumbBroken] = useState(false);
  const [copiedId, setCopiedId] = useState('');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalModal, setLegalModal] = useState<LegalModalType>(null);
  const [popupAdReady, setPopupAdReady] = useState(false);
  const [popupAdHeight, setPopupAdHeight] = useState(254);
  const [popupNonce, setPopupNonce] = useState(0);
  const [downloadingAppId, setDownloadingAppId] = useState<string | null>(null);
  const [pendingDownload, setPendingDownload] = useState<{
    kind: 'video' | 'app';
    label: string;
    downloadUrl: string;
    durationSec: number;
    started: boolean;
  } | null>(null);
  const [countdown, setCountdown] = useState(5);

  useEffect(() => {
    fetch('/api/downloader/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setConfig(data);
      })
      .catch(() => {});
  }, []);

  // Keep browser title, meta description, canonical & OpenGraph tags synced when switching SEO platform tabs
  useEffect(() => {
    const titles: Record<DownloaderPlatform, string> = {
      all: 'TwingHisabi Video Downloader – Free FB, TikTok & IG Reels Saver',
      youtube: 'TwingHisabi Video Downloader – Free FB, TikTok & IG Reels Saver',
      facebook: 'Facebook Video Downloader Online - Download Facebook Videos | TwingHisabi',
      tiktok: 'TikTok Video Downloader Online - No Watermark HD & MP3 | TwingHisabi',
      instagram: 'Instagram Video Downloader Online - Download IG Reels HD | TwingHisabi',
    };
    const descriptions: Record<DownloaderPlatform, string> = {
      all: 'TwingHisabi offers a free online video downloader for Facebook, TikTok (no watermark & MP3), and Instagram Reels, plus news, apps & business accounting software.',
      youtube: 'TwingHisabi offers a free online video downloader for Facebook, TikTok (no watermark & MP3), and Instagram Reels, plus news, apps & business accounting software.',
      facebook: 'Facebook Video Downloader Online – Fast FB download & Facebook video download in HD/SD MP4. Save Reels, Watch & fb.watch clips free on TwingHisabi.',
      tiktok: 'Free TikTok download & TikTok video download without watermark in HD MP4 or MP3 audio. Fast online saver on mobile & PC at TwingHisabi.',
      instagram: 'Free Instagram video download & IG Reels downloader online in HD MP4. Save public Instagram videos with no app or login on TwingHisabi.',
    };
    if (
      (viewMode === 'apps' &&
        typeof window !== 'undefined' &&
        /^\/apps\/[^/]+/i.test(window.location.pathname)) ||
      viewMode === 'news' ||
      viewMode === 'lyrics'
    ) {
      return;
    }

    const currentPath =
      typeof window !== 'undefined'
        ? (window.location.pathname || '/').replace(/\/+$/, '').toLowerCase() || '/'
        : '/';
    const targetPath =
      viewMode === 'apps'
        ? '/apps'
        : viewMode === 'business'
        ? currentPath === '/'
          ? '/'
          : businessHref
        : getPathForPlatform(platform, isSubdomain);
    const fullUrl =
      typeof window !== 'undefined' ? `${window.location.origin}${targetPath}` : `https://twinghisabi.site${targetPath}`;
    const nextTitle =
      viewMode === 'apps'
        ? 'TwingHisabi Apps: Free Android & PC Software Store'
        : viewMode === 'business'
        ? 'TwingHisabi – টুইংহিসাবি | বাকি খাতা, POS, সমিতি ও গার্মেন্টস ওভারটাইম সফটওয়্যার'
        : titles[platform];
    const nextDesc =
      viewMode === 'apps'
        ? 'Browse and download verified Android APKs, Windows software, Mac tools, and web apps via direct external links on TwingHisabi.'
        : viewMode === 'business'
        ? 'TwingHisabi (টুইংহিসাবি): শপিং মল ও সুপারশপ POS, বাকি খাতা, থার্মাল/A4 মেমো, সমিতি ঋণ-কিস্তি, ফার্মেসি, সার্ভিস সেন্টার ও গার্মেন্টস ওভারটাইম হিসাবের পূর্ণাঙ্গ ডিজিটাল সফটওয়্যার।'
        : descriptions[platform];

    document.title = nextTitle;
    const setMeta = (selector: string, attr: string, value: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute(attr, value);
    };
    setMeta('meta[name="description"]', 'content', nextDesc);
    setMeta('meta[property="og:title"]', 'content', nextTitle);
    setMeta('meta[property="og:description"]', 'content', nextDesc);
    setMeta('meta[property="og:url"]', 'content', fullUrl);
    setMeta('meta[name="twitter:title"]', 'content', nextTitle);
    setMeta('meta[name="twitter:description"]', 'content', nextDesc);
    setMeta('link[rel="canonical"]', 'href', fullUrl);
  }, [platform, viewMode, isSubdomain]);

  const scrollPageToTop = () => {
    try {
      const rootEl = document.getElementById('root');
      if (rootEl) rootEl.scrollTop = 0;
    } catch {
      // ignore
    }
    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      window.scrollTo(0, 0);
    }
  };

  useEffect(() => {
    scrollPageToTop();
  }, [viewMode]);

  const handleOpenAppsStore = () => {
    setViewMode('apps');
    setErrorMsg('');
    if (typeof window !== 'undefined' && window.history?.pushState) {
      if (window.location.pathname !== '/apps') {
        window.history.pushState({}, '', '/apps');
      }
    }
    trackPageVisit('twingsave', '/apps');
    scrollPageToTop();
  };

  const handleOpenNewsPortal = () => {
    setViewMode('news');
    setErrorMsg('');
    if (typeof window !== 'undefined' && window.history?.pushState) {
      if (!window.location.pathname.toLowerCase().startsWith('/news')) {
        window.history.pushState({}, '', '/news');
      }
    }
    trackPageVisit('twingsave', '/news');
    scrollPageToTop();
  };

  const handleOpenLyricsHub = () => {
    setViewMode('lyrics');
    setErrorMsg('');
    if (typeof window !== 'undefined' && window.history?.pushState) {
      if (!window.location.pathname.toLowerCase().startsWith('/lyrics')) {
        window.history.pushState({}, '', '/lyrics');
      }
    }
    trackPageVisit('twingsave', '/lyrics');
    scrollPageToTop();
  };

  const handleSelectPlatform = (next: DownloaderPlatform) => {
    setViewMode('downloader');
    setPlatform(next);
    setErrorMsg('');
    const targetPath = getPathForPlatform(next, isSubdomain);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
    }
    trackPageVisit('twingsave', targetPath);
    scrollPageToTop();
  };

  const handleOpenBusinessPlatform = () => {
    setViewMode('business');
    setErrorMsg('');
    if (typeof window !== 'undefined' && window.history?.pushState) {
      if (window.location.pathname !== businessHref) {
        window.history.pushState({}, '', businessHref);
      }
    }
    trackPageVisit('twinghisabi', businessHref);
    scrollPageToTop();
  };

  useEffect(() => {
    const onPop = () => {
      const p = (window.location.pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
      if (p.startsWith('/apps')) {
        setViewMode('apps');
      } else if (p.startsWith('/news')) {
        setViewMode('news');
      } else if (p.startsWith('/lyrics')) {
        setViewMode('lyrics');
      } else if (p === '/login' || p === '/register' || p.startsWith('/dashboard') || p.startsWith('/app') || p.startsWith('/admin')) {
        setViewMode('business');
      } else if ((isSaveDownloaderHostname(window.location.hostname) && p === '/') || isSaveDownloaderPath(p)) {
        setViewMode('downloader');
        setPlatform(getInitialPlatformFromPath(window.location.pathname));
      } else {
        setViewMode('business');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const enabledPlatforms = useMemo(() => {
    const p = config?.platforms || { facebook: true, tiktok: true, instagram: true, youtube: false };
    const list: DownloaderPlatform[] = ['all'];
    if (p.facebook) list.push('facebook');
    if (p.tiktok) list.push('tiktok');
    if (p.instagram) list.push('instagram');
    if (p.youtube) list.push('youtube');
    return list;
  }, [config]);

  // If user visits /youtube-video-downloader while YouTube is disabled, cleanly fall back to 'all'
  useEffect(() => {
    if (platform === 'youtube' && !enabledPlatforms.includes('youtube')) {
      setPlatform('all');
    }
  }, [platform, enabledPlatforms]);

  const copy = useMemo(() => {
    const headingMap: Record<DownloaderPlatform, { en: string; bn: string }> = {
      all: { en: 'Online Video Downloader', bn: 'ভিডিও ডাউনলোডার' },
      youtube: { en: 'Online Video Downloader', bn: 'ভিডিও ডাউনলোডার' },
      facebook: { en: 'Facebook Video Downloader', bn: 'Facebook ভিডিও ডাউনলোডার' },
      tiktok: { en: 'TikTok Video Downloader', bn: 'TikTok ভিডিও ডাউনলোডার' },
      instagram: { en: 'Instagram Video Downloader', bn: 'Instagram ভিডিও ডাউনলোডার' },
    };
    const subMap: Record<DownloaderPlatform, { en: string; bn: string }> = {
      all: {
        en: 'Download Facebook, TikTok (No Watermark), and Instagram Reels in HD MP4 — free and fast.',
        bn: 'Facebook, TikTok (ওয়াটারমার্ক ছাড়া) ও Instagram Reels ডাউনলোড করুন HD কোয়ালিটিতে — একদম ফ্রি।',
      },
      youtube: {
        en: 'Download Facebook, TikTok (No Watermark), and Instagram Reels in HD MP4 — free and fast.',
        bn: 'Facebook, TikTok (ওয়াটারমার্ক ছাড়া) ও Instagram Reels ডাউনলোড করুন HD কোয়ালিটিতে — একদম ফ্রি।',
      },
      facebook: {
        en: 'Save public Facebook videos, Watch clips, and Reels in HD or SD MP4.',
        bn: 'পাবলিক Facebook ভিডিও, Watch ও Reels সরাসরি HD বা SD MP4-এ সেভ করুন।',
      },
      tiktok: {
        en: 'Download TikTok videos without watermark in HD MP4 and MP3 audio.',
        bn: 'কোনো ওয়াটারমার্ক ছাড়াই TikTok ভিডিও HD MP4 এবং অডিও MP3 ডাউনলোড করুন।',
      },
      instagram: {
        en: 'Save public Instagram Reels and videos directly to your phone or PC.',
        bn: 'পাবলিক Instagram Reels ও ভিডিও সরাসরি মোবাইল বা কম্পিউটারে সেভ করুন।',
      },
    };
    const placeholderMap: Record<DownloaderPlatform, string> = {
      all: 'https://www.tiktok.com/... or facebook.com/...',
      youtube: 'https://www.tiktok.com/... or facebook.com/...',
      facebook: 'https://www.facebook.com/... or fb.watch/...',
      tiktok: 'https://www.tiktok.com/@user/video/...',
      instagram: 'https://www.instagram.com/reel/...',
    };

    return {
      heading: headingMap[platform][lang],
      subtitle: subMap[platform][lang],
      placeholder: placeholderMap[platform],
    };
  }, [platform, lang]);

  const handlePasteClipboard = async () => {
    setErrorMsg('');
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setUrlInput(text.trim());
        const detected = detectPlatformFromUrl(text.trim());
        if (detected && enabledPlatforms.includes(detected)) {
          setPlatform(detected);
        }
      }
    } catch {
      setErrorMsg(
        lang === 'bn'
          ? 'ব্রাউজার ক্লিপবোর্ড অ্যাক্সেস দেয়নি — ইনপুট বক্সে চেপে ধরে Paste করুন।'
          : 'Clipboard access blocked — long-press or press Ctrl+V to paste the link.'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setErrorMsg(
        lang === 'bn'
          ? 'দয়া করে একটি ভিডিও লিংক পেস্ট করুন।'
          : 'Please paste a public video URL first.'
      );
      return;
    }

    setErrorMsg('');
    setResult(null);
    setThumbBroken(false);
    setIsLoading(true);

    try {
      const res = await fetch('/api/downloader/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.video) {
        setErrorMsg(
          lang === 'bn'
            ? data?.errorBn || data?.error || 'ভিডিওটি এখনই আনা যায়নি।'
            : data?.error || 'Could not retrieve this video.'
        );
        return;
      }
      setResult(data.video);
    } catch {
      setErrorMsg(
        lang === 'bn'
          ? 'নেটওয়ার্ক সমস্যা হয়েছে। আবার চেষ্টা করুন।'
          : 'Network error while fetching video details. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyFormatUrl = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // silent
    }
  };

  const appCountdownSec = Math.min(
    15,
    Math.max(5, Number(appCountdownOverride ?? config?.appDownloadCountdownSec) || 10)
  );

  const canUsePopupAd = Boolean(
    (result || viewMode === 'apps') &&
      config?.adsEnabled &&
      config.adNetwork !== 'none' &&
      config.downloadInterstitialEnabled !== false &&
      config.bottomBannerHtml
  );

  const adFrameBaseUrl = useMemo(() => '', []);

  // Listen for live readiness of the pre-loaded 300x250 download popup ad
  useEffect(() => {
    if (!canUsePopupAd) {
      setPopupAdReady(false);
      return;
    }
    const onMsg = (event: MessageEvent) => {
      const expectedOrigin = adFrameBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
      if (expectedOrigin && event.origin !== expectedOrigin) return;
      const data = event.data;
      if (!data || data.type !== 'twingsave-ad-state' || data.slot !== 'popup') return;
      if (data.ready && typeof data.height === 'number' && data.height >= 40) {
        setPopupAdReady(true);
        setPopupAdHeight(Math.min(Math.max(Math.ceil(data.height), 250), 360));
      } else {
        setPopupAdReady(false);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [canUsePopupAd, popupNonce, adFrameBaseUrl]);

  // Reset popup readiness whenever switching view or loading a new video result
  useEffect(() => {
    setPopupAdReady(false);
    setPendingDownload(null);
    if (result || viewMode === 'apps') {
      setPopupNonce((n) => n + 1);
    }
  }, [result?.sourceUrl, viewMode]);

  const triggerUrlDownload = (targetUrl: string, kind: 'video' | 'app' = 'video') => {
    try {
      const a = document.createElement('a');
      a.href = targetUrl;
      if (kind === 'video') {
        a.setAttribute('download', '');
      }
      a.target = '_blank';
      a.rel = kind === 'app' ? 'noopener noreferrer nofollow' : 'noopener noreferrer';
      a.referrerPolicy = 'no-referrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      window.location.href = targetUrl;
    }
  };

  // Countdown inside the download popup (5s for video, configurable 10s default for Apps)
  useEffect(() => {
    if (!pendingDownload || pendingDownload.started) return;
    if (countdown <= 0) {
      triggerUrlDownload(pendingDownload.downloadUrl, pendingDownload.kind);
      setPendingDownload((prev) => (prev ? { ...prev, started: true } : null));
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [pendingDownload, countdown]);

  const handleSaveClick = (e: React.MouseEvent<HTMLAnchorElement>, fmt: VideoFormatOption) => {
    // Only show 5-second popup if the ad is ALREADY loaded & ready — otherwise start download immediately!
    if (canUsePopupAd && popupAdReady) {
      e.preventDefault();
      setCountdown(5);
      setPendingDownload({
        kind: 'video',
        label: fmt.label,
        downloadUrl: fmt.downloadUrl,
        durationSec: 5,
        started: false,
      });
    }
  };

  const handleAppDownloadRequest = async (app: StoreAppItem) => {
    let finalUrl = app.downloadUrl;
    setDownloadingAppId(app.id);
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(app.id)}/download`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.downloadUrl) {
        finalUrl = String(data.downloadUrl);
      }
    } catch {
      // Fallback to already-validated public URL
    } finally {
      setDownloadingAppId(null);
    }

    if (!finalUrl || (!finalUrl.startsWith('https://') && !finalUrl.startsWith('http://'))) {
      return;
    }

    // If ad is loaded & ready, show the 10-second ad countdown popup before downloading.
    // If ad is unfilled/blocked, start the download immediately with zero wait!
    if (canUsePopupAd && popupAdReady) {
      setCountdown(appCountdownSec);
      setPendingDownload({
        kind: 'app',
        label: app.name,
        downloadUrl: finalUrl,
        durationSec: appCountdownSec,
        started: false,
      });
    } else {
      triggerUrlDownload(finalUrl);
    }
  };

  const handleSkipPopupAndDownload = () => {
    if (!pendingDownload) return;
    if (pendingDownload.kind === 'app' && !pendingDownload.started && countdown > 0) {
      return;
    }
    const targetUrl = pendingDownload.downloadUrl;
    setPendingDownload(null);
    setPopupAdReady(false);
    setPopupNonce((n) => n + 1);
    triggerUrlDownload(targetUrl);
  };

  const handleClosePopup = () => {
    setPendingDownload(null);
    setPopupAdReady(false);
    setPopupNonce((n) => n + 1);
  };

  const faqItems =
    lang === 'bn'
      ? [
          {
            q: 'TikTok ভিডিও ওয়াটারমার্ক ছাড়া কীভাবে ডাউনলোড করব?',
            a: 'TikTok অ্যাপ থেকে ভিডিওর Share বাটনে চেপে Copy Link দিন। এরপর এখানে পেস্ট করে Download চাপুন এবং "No Watermark" MP4 বাটনে ক্লিক করে সরাসরি সেভ করুন।',
          },
          {
            q: 'Facebook ও Instagram ভিডিও কি HD কোয়ালিটিতে নামানো যায়?',
            a: 'হ্যাঁ, যেকোনো পাবলিক Facebook ভিডিও, Watch, Reels অথবা Instagram Reels লিংক দিলে উপলব্ধ সর্বোচ্চ HD বা SD কোয়ালিটি MP4 ফরম্যাটে দেখাবে।',
          },
          {
            q: 'এই ওয়েবসাইটটি কি সম্পূর্ণ ফ্রি এবং অ্যাকাউন্ট লাগে?',
            a: 'হ্যাঁ, TwingHisabi ভিডিও ডাউনলোডার একদম ফ্রি। কোনো লগইন, পাসওয়ার্ড বা অ্যাপ ইনস্টল করতে হয় না—মোবাইল ও কম্পিউটারের ব্রাউজার থেকেই ব্যবহার করা যায়।',
          },
          {
            q: 'কোনো প্রাইভেট বা গ্রুপ ভিডিও ডাউনলোড করা যাবে কি?',
            a: 'না, প্রাইভেসি ও কপিরাইট নীতিমালা মেনে শুধুমাত্র পাবলিক ভিডিও লিংকই ডাউনলোড করা যায়।',
          },
        ]
      : [
          {
            q: 'How do I download TikTok videos without watermark?',
            a: 'Open TikTok, tap Share -> Copy Link on any public video, paste it above, hit Download, and choose the HD No Watermark MP4 button.',
          },
          {
            q: 'Can I save Facebook and Instagram Reels in HD MP4?',
            a: 'Yes. Paste any public Facebook video, Watch, Reel, or Instagram Reel link to fetch available HD and SD MP4 download links directly.',
          },
          {
            q: 'Is TwingHisabi Video Downloader free and safe to use on mobile?',
            a: 'Yes. No sign-up, password, or APK install is required. Everything runs directly in Chrome, Safari, or any modern browser.',
          },
          {
            q: 'Why can I not download private or closed-group videos?',
            a: 'To respect creator privacy and platform policies, TwingHisabi only processes publicly accessible video links.',
          },
        ];

  const platformTabLabels: Record<DownloaderPlatform, string> = {
    all: lang === 'bn' ? 'সবগুলো' : 'All Tools',
    facebook: 'Facebook',
    tiktok: 'TikTok',
    instagram: 'Instagram',
    youtube: 'YouTube',
  };

  const brandName = useMemo(() => {
    const raw = String(config?.siteName || '').trim();
    if (!raw || /clipsave|twingsave/i.test(raw)) return 'TwingHisabi';
    return raw;
  }, [config?.siteName]);

  return (
    <div
      className={`min-h-screen w-full overflow-x-hidden flex flex-col ${
        viewMode === 'business' ? 'bg-[#030712] text-slate-100' : 'bg-[#f8fafc] text-slate-900'
      }`}
      style={{ fontFamily: "'Plus Jakarta Sans', 'Hind Siliguri', system-ui, sans-serif" }}
    >
      {/* Unified Two-Row Header — TwingHisabi brand bar on top, primary menu below on all devices */}
      <header className="sticky top-0 z-40 bg-[#0f172a] text-white border-b border-slate-800 shadow-sm">
        {/* Top Row: Brand Logo + Language Picker */}
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3 min-w-0">
          <a
            href={businessHref}
            onClick={(e) => {
              e.preventDefault();
              handleOpenBusinessPlatform();
            }}
            className="flex items-center gap-2.5 text-base sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/icon-192.png"
              alt="TwingHisabi"
              className="w-8 h-8 rounded-lg object-cover shrink-0 shadow-sm ring-1 ring-white/15"
            />
            <span className="notranslate leading-none" translate="no">
              {brandName}
            </span>
          </a>

          <div className="flex items-center gap-2 shrink-0">
            <GlobalLanguagePicker nativeLang={lang} onNativeLangChange={setLang} />
          </div>
        </div>

        {/* Lower Navigation Bar: Business Platform | News | Apps | Lyrics | Downloader */}
        <nav
          aria-label="Main menu"
          className="bg-[#1e293b] border-t border-slate-700/80"
        >
          <div className="max-w-7xl mx-auto px-1.5 sm:px-6 h-[42px] flex items-center justify-between sm:justify-start gap-0.5 sm:gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <a
              href={businessHref}
              id="nav-business-platform-btn"
              onClick={(e) => {
                e.preventDefault();
                handleOpenBusinessPlatform();
              }}
              title={lang === 'bn' ? 'TwingHisabi হিসাবি ও ব্যবসা সফটওয়্যার' : 'TwingHisabi Business & Accounting Software'}
              className={`h-full px-2 sm:px-4 inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                viewMode === 'business'
                  ? 'border-emerald-400 text-white bg-emerald-500/15'
                  : 'border-transparent text-emerald-300 hover:text-emerald-200 hover:bg-emerald-500/10'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
              <span className="hidden min-[430px]:inline">Business Platform</span>
              <span className="min-[430px]:hidden">Business</span>
            </a>

            <a
              href="/news"
              onClick={(e) => {
                e.preventDefault();
                handleOpenNewsPortal();
              }}
              className={`h-full px-2 sm:px-4 inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                viewMode === 'news'
                  ? 'border-[#ef4444] text-white bg-white/5'
                  : 'border-transparent text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Newspaper className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rose-400 shrink-0" />
              <span>{lang === 'bn' ? 'নিউজ' : 'News'}</span>
            </a>

            <a
              href="/apps"
              onClick={(e) => {
                e.preventDefault();
                handleOpenAppsStore();
              }}
              className={`h-full px-2 sm:px-4 inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                viewMode === 'apps'
                  ? 'border-amber-400 text-white bg-white/5'
                  : 'border-transparent text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 shrink-0" />
              <span>{lang === 'bn' ? 'অ্যাপস' : 'Apps'}</span>
            </a>

            <a
              href="/lyrics"
              onClick={(e) => {
                e.preventDefault();
                handleOpenLyricsHub();
              }}
              className={`h-full px-2 sm:px-4 inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                viewMode === 'lyrics'
                  ? 'border-indigo-400 text-white bg-white/5'
                  : 'border-transparent text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Music className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-300 shrink-0" />
              <span>{lang === 'bn' ? 'লিরিক' : 'Lyrics'}</span>
            </a>

            <a
              href="/downloader"
              onClick={(e) => {
                e.preventDefault();
                handleSelectPlatform('all');
              }}
              className={`h-full px-2 sm:px-4 inline-flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                viewMode === 'downloader'
                  ? 'border-teal-400 text-white bg-white/5'
                  : 'border-transparent text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <ArrowDownToLine className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-400 shrink-0" />
              <span>{lang === 'bn' ? 'ডাউনলোডার' : 'Downloader'}</span>
            </a>
          </div>
        </nav>
      </header>

      <main className="flex-1 w-full flex flex-col">
        {viewMode === 'business' ? (
          <div className="flex-1 w-full bg-[#030712]">
            <Suspense
              fallback={
                <div className="w-full min-h-[60vh] flex flex-col items-center justify-center gap-3 text-emerald-300 bg-[#030712]">
                  <Loader2 className="w-8 h-8 animate-spin" />
                  <span className="text-sm font-bold">TwingHisabi Business Platform লোড হচ্ছে...</span>
                </div>
              }
            >
              <BusinessPlatformApp embeddedInUnifiedShell />
            </Suspense>
          </div>
        ) : viewMode === 'news' ? (
          <NewsPortalView
            isStandalone={isSubdomain}
            adConfig={
              config
                ? {
                    adsEnabled: config.adsEnabled,
                    adNetwork: config.adNetwork,
                    topBannerHtml: config.topBannerHtml,
                    nativeBannerHtml: config.nativeBannerHtml,
                    wideBannerHtml: config.wideBannerHtml,
                    bottomBannerHtml: config.bottomBannerHtml,
                  }
                : null
            }
            onGoDownloader={() => handleSelectPlatform('all')}
            onGoApps={handleOpenAppsStore}
          />
        ) : viewMode === 'lyrics' ? (
          <LyricsHubView
            isStandalone={isSubdomain}
            adConfig={
              config
                ? {
                    adsEnabled: config.adsEnabled,
                    adNetwork: config.adNetwork,
                    topBannerHtml: config.topBannerHtml,
                    nativeBannerHtml: config.nativeBannerHtml,
                    wideBannerHtml: config.wideBannerHtml,
                    bottomBannerHtml: config.bottomBannerHtml,
                  }
                : null
            }
          />
        ) : viewMode === 'apps' ? (
          <AppsStoreView
            lang="en"
            countdownSec={appCountdownSec}
            onCountdownLoaded={(sec) => setAppCountdownOverride(sec)}
            onRequestDownload={handleAppDownloadRequest}
            downloadingAppId={downloadingAppId}
            isStandalone={isSubdomain}
            adConfig={
              config
                ? {
                    adsEnabled: config.adsEnabled,
                    adNetwork: config.adNetwork,
                    topBannerHtml: config.topBannerHtml,
                    nativeBannerHtml: config.nativeBannerHtml,
                  }
                : null
            }
          />
        ) : (
          <>
        {/* Hero Downloader Section — clean FDown-style focal anchor */}
        <section className="bg-white border-b border-slate-200/80 py-10 sm:py-14 px-4 sm:px-6">
          <div className="max-w-3xl mx-auto text-center">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 mb-3">
              <PlatformEmblem platform={platform} size="lg" />
              <div className="text-center sm:text-left">
                <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                  {copy.heading}
                </h1>
              </div>
            </div>
            <p className="text-sm sm:text-base text-slate-600 max-w-xl mx-auto leading-relaxed mb-6">
              {copy.subtitle}
            </p>

            {/* Interactive Platform Switcher */}
            <div className="inline-flex flex-nowrap overflow-x-auto max-w-full items-center gap-1 p-1 bg-slate-100 rounded-xl mb-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {enabledPlatforms.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleSelectPlatform(p)}
                  className={`px-3 sm:px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    platform === p
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {platformTabLabels[p]}
                </button>
              ))}
            </div>

            {/* FDown-inspired clean URL input + Download button */}
            <form
              onSubmit={handleSubmit}
              className="w-full max-w-2xl mx-auto bg-white rounded-xl border-2 border-slate-300 focus-within:border-slate-800 shadow-xs overflow-hidden flex flex-col sm:flex-row transition-colors"
            >
              <div className="flex items-center flex-1 min-w-0 px-2 sm:px-3 py-1.5 sm:py-0">
                <button
                  type="button"
                  onClick={urlInput ? () => { setUrlInput(''); setErrorMsg(''); } : handlePasteClipboard}
                  title={urlInput ? (lang === 'bn' ? 'মুছে ফেলুন' : 'Clear') : (lang === 'bn' ? 'পেস্ট করুন' : 'Paste link')}
                  className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                >
                  {urlInput ? <Trash2 className="w-5 h-5" /> : <ClipboardPaste className="w-5 h-5" />}
                </button>
                <input
                  type="url"
                  inputMode="url"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (errorMsg) setErrorMsg('');
                    const auto = detectPlatformFromUrl(e.target.value);
                    if (auto && auto !== platform && enabledPlatforms.includes(auto)) {
                      setPlatform(auto);
                    }
                  }}
                  placeholder={copy.placeholder}
                  className="w-full min-w-0 px-2 py-3 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
                  aria-label={lang === 'bn' ? 'ভিডিও লিংক এখানে দিন' : 'Paste video link here'}
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="min-h-[52px] sm:min-h-[56px] px-7 bg-[#0f172a] hover:bg-slate-800 disabled:bg-slate-500 text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{lang === 'bn' ? 'যাচাই হচ্ছে...' : 'Fetching...'}</span>
                  </>
                ) : (
                  <>
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'Download' : 'Download'}</span>
                  </>
                )}
              </button>
            </form>

            {/* Quiet inline metadata row (zero pills) */}
            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>{lang === 'bn' ? 'ওয়াটারমার্ক ছাড়া TikTok' : 'No Watermark TikTok'}</span>
              <span aria-hidden="true">·</span>
              <span>{lang === 'bn' ? 'HD MP4 সাপোর্ট' : 'HD MP4 Support'}</span>
              <span aria-hidden="true">·</span>
              <span>{lang === 'bn' ? 'লগইন ছাড়াই ফ্রি' : 'No Login Required'}</span>
            </div>

            {/* Inline error banner */}
            {errorMsg && (
              <div
                role="alert"
                className="mt-5 max-w-2xl mx-auto rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-left text-sm text-rose-800 leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            {/* Ad Slot 1 — Top Display Banner (Adsterra 320x50) directly below search box */}
            {config?.adsEnabled && config.adNetwork !== 'none' && config.topBannerHtml && (
              <SafeAdSlot
                slotKey="top"
                htmlSnippet={config.topBannerHtml}
                slotLabel="Sponsored"
                minHeight={54}
                maxWidth={352}
                eager
                isStandalone={isSubdomain}
                renderMode="iframe"
                className="mt-6"
              />
            )}
          </div>
        </section>

        {/* Extracted Video Result Card */}
        {result && (
          <section className="max-w-3xl mx-auto px-4 sm:px-6 pt-8">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="p-4 sm:p-6 flex flex-col sm:flex-row gap-4 sm:gap-5">
                <div className="w-full sm:w-52 aspect-video sm:aspect-[4/3] rounded-xl overflow-hidden bg-gradient-to-br from-slate-800 to-teal-900 shrink-0 relative flex items-center justify-center">
                  {result.thumbnail && !thumbBroken ? (
                    <img
                      src={result.thumbnail}
                      alt={result.title}
                      referrerPolicy="no-referrer"
                      onError={() => setThumbBroken(true)}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-white/90 gap-2 p-4 text-center">
                      <PlatformEmblem platform={result.platform} size="sm" />
                      <span className="text-xs font-medium capitalize">{result.platform} video</span>
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mb-1">
                      <span className="font-semibold text-teal-700 capitalize">{result.platform}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[200px]">{result.author}</span>
                      {result.durationSec ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{formatDuration(result.durationSec)}</span>
                        </>
                      ) : null}
                    </div>
                    <h2 className="text-[15px] sm:text-lg font-bold text-slate-900 leading-snug line-clamp-2">
                      {result.title}
                    </h2>
                  </div>

                  {/* In-Card Ad Slot — Directly below video title and above Save buttons */}
                  {config?.adsEnabled && config.adNetwork !== 'none' && config.topBannerHtml && (
                    <SafeAdSlot
                      slotKey="result"
                      htmlSnippet={config.topBannerHtml}
                      slotLabel="Sponsored"
                      minHeight={54}
                      maxWidth={340}
                      eager
                      isStandalone={isSubdomain}
                      renderMode="iframe"
                      className="my-0.5"
                    />
                  )}

                  <div className="space-y-2">
                    {result.formats.map((fmt) => {
                      const shortLabel =
                        fmt.label === 'Download Video in HD'
                          ? 'HD Video'
                          : fmt.label === 'Download Video in Normal Quality'
                          ? 'SD Video'
                          : fmt.label;
                      return (
                        <div
                          key={fmt.id}
                          className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2.5">
                            <span className="w-9 h-9 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                              {fmt.ext === 'mp3' || fmt.ext === 'm4a' ? (
                                <Music className="w-4 h-4" />
                              ) : (
                                <Film className="w-4 h-4" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                {shortLabel}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums truncate">
                                {fmt.quality}
                                {fmt.noWatermark ? ' · No WM' : ''}
                                {formatBytes(fmt.sizeBytes) ? ` · ${formatBytes(fmt.sizeBytes)}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyFormatUrl(fmt.id, fmt.directUrl)}
                              title={lang === 'bn' ? 'ডাইরেক্ট লিংক কপি' : 'Copy direct link'}
                              aria-label={lang === 'bn' ? 'ডাইরেক্ট লিংক কপি' : 'Copy direct link'}
                              className="w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                            >
                              {copiedId === fmt.id ? (
                                <Check className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <Copy className="w-4 h-4" />
                              )}
                            </button>
                            <a
                              href={fmt.downloadUrl}
                              download
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => handleSaveClick(e, fmt)}
                              className="h-9 px-3.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                            >
                              <ArrowDownToLine className="w-3.5 h-3.5" />
                              <span>{lang === 'bn' ? 'সেভ করুন' : 'Save'}</span>
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-slate-500 text-center sm:text-left">
                <span className="leading-relaxed">
                  {lang === 'bn'
                    ? 'ডাউনলোড শুরু না হলে কপি বাটন দিয়ে ব্রাউজারে খুলুন।'
                    : 'If download does not start automatically, copy the link and open it.'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setUrlInput('');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {lang === 'bn' ? 'আরেকটি ভিডিও' : 'Download Another'}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Native Ad Slot 2 (Adsterra Native Banner — auto-collapses to 0px when no ad loads) */}
        {config?.adsEnabled && config.adNetwork !== 'none' && config.nativeBannerHtml && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <SafeAdSlot
              slotKey="native"
              htmlSnippet={config.nativeBannerHtml}
              slotLabel="Recommended"
              minHeight={120}
              maxWidth={728}
              isStandalone={isSubdomain}
              renderMode="inline-native"
              className="pt-8"
            />
          </div>
        )}

        {/* 3-Step Guide */}
        <section id="how-to-use" className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="max-w-2xl mb-8">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight mb-2">
              {lang === 'bn' ? '৩টি সহজ ধাপে ভিডিও ডাউনলোড করুন' : 'How to Download Videos in 3 Simple Steps'}
            </h2>
            <p className="text-sm text-slate-600">
              {lang === 'bn'
                ? 'কোনো অ্যাপ ইনস্টল ছাড়াই Android, iPhone ও কম্পিউটারের Chrome ব্রাউজারে কাজ করে।'
                : 'Works on Android, iPhone, and desktop browsers with zero apps or browser extensions.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                num: '01.',
                icon: Link2,
                title: lang === 'bn' ? 'ভিডিও লিংক কপি করুন' : 'Copy the Video Link',
                desc:
                  lang === 'bn'
                    ? 'Facebook, TikTok অথবা Instagram থেকে পছন্দের পাবলিক ভিডিওর Share বাটনে চেপে Copy Link নির্বাচন করুন।'
                    : 'Open Facebook, TikTok, or Instagram, tap Share on any public video, and select Copy Link.',
              },
              {
                num: '02.',
                icon: ClipboardPaste,
                title: lang === 'bn' ? 'এখানে পেস্ট করে Download চাপুন' : 'Paste and Tap Download',
                desc:
                  lang === 'bn'
                    ? 'উপরের বক্সে লিংকটি পেস্ট করে Download বাটনে ক্লিক করলে কয়েক সেকেন্ডেই ফরম্যাটগুলো দেখাবে।'
                    : 'Paste the copied link into the input bar above and press Download to fetch available formats.',
              },
              {
                num: '03.',
                icon: ArrowDownToLine,
                title: lang === 'bn' ? 'HD কোয়ালিটিতে সেভ করুন' : 'Save in HD Quality',
                desc:
                  lang === 'bn'
                    ? 'TikTok-এর ক্ষেত্রে ওয়াটারমার্ক ছাড়া MP4 অথবা MP3 বেছে নিয়ে সরাসরি ফোনের গ্যালারিতে সেভ করুন।'
                    : 'Choose HD MP4, SD MP4, No Watermark TikTok video, or MP3 audio to save directly to your device.',
              },
            ].map((step) => (
              <div
                key={step.num}
                className="pt-5 border-t border-slate-200 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between text-slate-400">
                  <span className="text-sm font-bold text-teal-700 tabular-nums">{step.num}</span>
                  <step.icon className="w-4 h-4 text-slate-500" />
                </div>
                <h3 className="text-base font-bold text-slate-900">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Supported Platforms & Clean SEO Guide */}
        <section className="bg-white border-y border-slate-200/80 py-12 px-4 sm:px-6">
          <div className="max-w-5xl mx-auto">
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight mb-6">
              {lang === 'bn' ? 'সমর্থিত প্ল্যাটফর্মসমূহ' : 'Supported Platforms'}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  key: 'facebook' as DownloaderPlatform,
                  title: lang === 'bn' ? 'Facebook ভিডিও ও Reels' : 'FB Video Download & Reels',
                  desc:
                    lang === 'bn'
                      ? 'দ্রুত FB download ও ফেসবুক ভিডিও ডাউনলোড—পাবলিক Facebook Watch ও Reels সরাসরি HD বা SD MP4-এ সেভ করুন।'
                      : 'Fast FB download and Facebook video download for public Watch clips, page videos, and Reels in HD or SD MP4.',
                  cta: lang === 'bn' ? 'FB ভিডিও ডাউনলোড' : 'Open Facebook Tool',
                },
                {
                  key: 'tiktok' as DownloaderPlatform,
                  title: lang === 'bn' ? 'TikTok ওয়াটারমার্ক ছাড়া' : 'TikTok Video Download (No WM)',
                  desc:
                    lang === 'bn'
                      ? 'সহজে TikTok download—লোগো ও ওয়াটারমার্ক ছাড়াই আসল HD কোয়ালিটি TikTok video download এবং MP3 অডিও নামান।'
                      : 'Remove the watermark automatically with fast TikTok download and TikTok video download in HD MP4 or MP3 audio.',
                  cta: lang === 'bn' ? 'TikTok ডাউনলোড' : 'Open TikTok Tool',
                },
                {
                  key: 'instagram' as DownloaderPlatform,
                  title: lang === 'bn' ? 'Instagram Reels ও ভিডিও' : 'Instagram Video Download',
                  desc:
                    lang === 'bn'
                      ? 'পাবলিক Instagram video download—Instagram Reels এবং ভিডিও পোস্ট সরাসরি মোবাইল গ্যালারি বা পিসিতে সেভ করুন।'
                      : 'Fast Instagram video download for public IG Reels and video posts cleanly in HD MP4 with zero watermark.',
                  cta: lang === 'bn' ? 'Instagram ডাউনলোড' : 'Open Instagram Tool',
                },
              ]
                .filter((item) => enabledPlatforms.includes(item.key))
                .map((item) => (
                  <article
                    key={item.key}
                    className="p-5 rounded-2xl bg-[#f8fafc] border border-slate-200/80 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <PlatformEmblem platform={item.key} size="sm" />
                      <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                      <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                    </div>
                    <a
                      href={getPathForPlatform(item.key, isSubdomain)}
                      onClick={(e) => { e.preventDefault(); handleSelectPlatform(item.key); }}
                      className="text-sm font-bold text-teal-700 hover:text-teal-900 text-left cursor-pointer whitespace-nowrap"
                    >
                      {item.cta} →
                    </a>
                  </article>
                ))}
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section className="max-w-3xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="flex items-center gap-2 mb-6">
            <ShieldCheck className="w-5 h-5 text-teal-700" />
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              {lang === 'bn' ? 'সচরাচর জিজ্ঞাসা (FAQ)' : 'Frequently Asked Questions'}
            </h2>
          </div>

          <div className="divide-y divide-slate-200 border-y border-slate-200">
            {faqItems.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left text-sm sm:text-base font-semibold text-slate-900 hover:text-teal-800 cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 text-sm text-slate-600 leading-relaxed">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
          </>
        )}

        {/* Wide 468x60 Display Banner — shown on tablet/desktop only so mobile never overflows horizontally */}
        {viewMode !== 'business' && config?.adsEnabled && config.adNetwork !== 'none' && config.wideBannerHtml && (
          <div className="hidden sm:block max-w-4xl mx-auto px-4 sm:px-6">
            <SafeAdSlot
              slotKey="wide"
              htmlSnippet={config.wideBannerHtml}
              slotLabel="Sponsored"
              minHeight={64}
              maxWidth={500}
              isStandalone={isSubdomain}
              renderMode="iframe"
              className="pb-10"
            />
          </div>
        )}

        {/* Ad Slot 3 — Bottom 300x250 Medium Rectangle above footer (auto-collapses to 0px when no ad loads) */}
        {viewMode !== 'business' && config?.adsEnabled && config.adNetwork !== 'none' && config.bottomBannerHtml && (
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <SafeAdSlot
              slotKey="bottom"
              htmlSnippet={config.bottomBannerHtml}
              slotLabel="Sponsored"
              minHeight={254}
              maxWidth={332}
              isStandalone={isSubdomain}
              renderMode="iframe"
              className="pb-12"
            />
          </div>
        )}
      </main>

      {/* Unified SEO Footer — helps Google discover all tools, news, apps & Business Platform */}
      {viewMode !== 'business' && (
      <footer className="bg-[#0f172a] text-slate-300 py-8 px-4 sm:px-6">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm">
          <div>
            <span className="font-bold text-white notranslate" translate="no">{brandName}</span>
            <span className="mx-2 text-slate-600">·</span>
            <span className="text-slate-400">
              {lang === 'bn'
                ? 'নিউজ, অ্যাপ স্টোর, ফ্রি ভিডিও ডাউনলোডার ও ব্যবসায়িক হিসাবি প্ল্যাটফর্ম।'
                : 'News, app store, free video downloader & business accounting platform.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 text-slate-400">
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="hover:text-white cursor-pointer whitespace-nowrap"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="hover:text-white cursor-pointer whitespace-nowrap"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('dmca')}
              className="hover:text-white cursor-pointer whitespace-nowrap"
            >
              DMCA
            </button>
          </div>
        </div>
        <div className="max-w-5xl mx-auto mt-4 pt-4 border-t border-slate-800 flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1.5 text-xs text-slate-400">
          <a href="/facebook-video-downloader" className="hover:text-white">Facebook Video Downloader</a>
          <span aria-hidden="true">·</span>
          <a href="/tiktok-video-downloader" className="hover:text-white">TikTok Video Downloader</a>
          <span aria-hidden="true">·</span>
          <a href="/instagram-video-downloader" className="hover:text-white">Instagram Reels Downloader</a>
          <span aria-hidden="true">·</span>
          <a href="/features" className="hover:text-emerald-300">{lang === 'bn' ? 'ব্যবসায়িক হিসাবি সফটওয়্যার' : 'Business Accounting Software'}</a>
          <span aria-hidden="true">·</span>
          <a
            href={businessHref}
            onClick={(e) => {
              e.preventDefault();
              handleOpenBusinessPlatform();
            }}
            className="text-emerald-400 hover:underline font-semibold cursor-pointer"
          >
            Business Platform
          </a>
        </div>
        <div className="max-w-5xl mx-auto mt-3 text-center sm:text-left text-xs text-slate-500">
          © {new Date().getFullYear()} {brandName} (twinghisabi.site). All rights reserved. Not affiliated with Facebook, TikTok, or Instagram.
        </div>
      </footer>
      )}

      {/* Single pre-loaded 300x250 popup ad container: stays hidden off-screen until ready & user taps Save */}
      {canUsePopupAd && (
        <div
          className={
            pendingDownload
              ? 'fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4'
              : 'fixed -left-[9999px] top-0 w-[332px] opacity-0 pointer-events-none'
          }
          aria-hidden={!pendingDownload}
          onClick={pendingDownload ? handleClosePopup : undefined}
        >
          <div
            className="w-full max-w-[360px] rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {pendingDownload && (
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {pendingDownload.started
                      ? lang === 'bn'
                        ? 'ডাউনলোড শুরু হয়েছে!'
                        : 'Download Started!'
                      : pendingDownload.kind === 'app'
                      ? lang === 'bn'
                        ? `অ্যাপ প্রস্তুত হচ্ছে (${countdown}s)`
                        : `Preparing App (${countdown}s)`
                      : lang === 'bn'
                      ? `ভিডিও প্রস্তুত হচ্ছে (${countdown}s)`
                      : `Preparing Video (${countdown}s)`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={
                    pendingDownload.started || pendingDownload.kind === 'app'
                      ? handleClosePopup
                      : handleSkipPopupAndDownload
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>
                    {pendingDownload.started || pendingDownload.kind === 'app'
                      ? lang === 'bn'
                        ? 'বন্ধ করুন'
                        : 'Close'
                      : lang === 'bn'
                      ? 'Skip'
                      : 'Skip'}
                  </span>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="px-3 py-2 flex flex-col items-center justify-center bg-white">
              {pendingDownload && (
                <div className="w-full flex items-center justify-between text-[11px] text-slate-400 mb-1.5 px-1">
                  <span>Advertisement</span>
                  <span>Sponsored</span>
                </div>
              )}
              <iframe
                key={popupNonce}
                title="Download sponsor banner"
                src={`${adFrameBaseUrl}/api/downloader/ad-frame?slot=popup&n=${popupNonce}`}
                sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
                referrerPolicy="strict-origin-when-cross-origin"
                loading="eager"
                style={{ width: '100%', height: `${popupAdHeight}px`, border: '0', display: 'block' }}
              />
            </div>

            {pendingDownload && (
              <div className="px-4 py-3 border-t border-slate-100 bg-slate-50 space-y-2.5">
                {!pendingDownload.started && (
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-teal-600 transition-all duration-1000 ease-linear"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            0,
                            ((pendingDownload.durationSec - countdown) / pendingDownload.durationSec) * 100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                )}
                <div className="flex items-center gap-2">
                  {pendingDownload.started ? (
                    <>
                      <a
                        href={pendingDownload.downloadUrl}
                        {...(pendingDownload.kind === 'video' ? { download: true } : {})}
                        target="_blank"
                        rel={pendingDownload.kind === 'app' ? 'noopener noreferrer nofollow' : 'noopener noreferrer'}
                        referrerPolicy="no-referrer"
                        className="flex-1 h-10 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ArrowDownToLine className="w-4 h-4" />
                        <span>{lang === 'bn' ? 'আবার ডাউনলোড করুন' : 'Download Again'}</span>
                      </a>
                      <button
                        type="button"
                        onClick={handleClosePopup}
                        className="h-10 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={pendingDownload.kind === 'app' && countdown > 0}
                      onClick={handleSkipPopupAndDownload}
                      className="w-full h-10 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 disabled:text-slate-600 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ArrowDownToLine className="w-4 h-4" />
                      <span>
                        {pendingDownload.kind === 'app' && countdown > 0
                          ? lang === 'bn'
                            ? `${countdown} সেকেন্ড অপেক্ষা করুন...`
                            : `Please wait ${countdown}s...`
                          : lang === 'bn'
                          ? 'Skip ও এখনই ডাউনলোড করুন'
                          : 'Skip & Download Now'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Clean Legal Info Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLegalModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white shadow-xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {legalModal === 'privacy'
                  ? 'Privacy Policy'
                  : legalModal === 'terms'
                  ? 'Terms of Service'
                  : 'DMCA & Copyright Notice'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="w-9 h-9 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 text-sm text-slate-600 leading-relaxed space-y-3">
              {legalModal === 'privacy' && (
                <>
                  <p>TwingHisabi Video Downloader does not require account registration and does not store downloaded videos or pasted URLs on our servers.</p>
                  <p>Third-party display advertising partners may serve standard non-intrusive banner ads. No personal credentials or private social media cookies are ever collected.</p>
                </>
              )}
              {legalModal === 'terms' && (
                <>
                  <p>By using TwingHisabi, you agree to download only content that you own or have explicit permission to save for personal offline viewing.</p>
                  <p>Automated scraping, abuse, or redistribution of copyrighted material without permission is strictly prohibited.</p>
                </>
              )}
              {legalModal === 'dmca' && (
                <>
                  {lang === 'bn' ? (
                    <>
                      <p>TwingHisabi কোনো কপিরাইটযুক্ত ভিডিও, বাইরের APK বা EXE ফাইল নিজেদের সার্ভারে সংরক্ষণ করে না।</p>
                      <p>অ্যাপ স্টোরের সব ডাউনলোড লিংক বিভিন্ন বাইরের ওয়েবসাইট থেকে দেওয়া হয়। ডাউনলোড বাটনে ক্লিক করার সাথে সাথে আপনাকে সরাসরি সেই ওয়েবসাইটে নিয়ে যাওয়া হবে এবং সেখান থেকেই ডাউনলোড করতে হবে।</p>
                      <p>সকল অ্যাপের নাম, লোগো ও ট্রেডমার্কের কপিরাইট তাদের নিজ নিজ মালিকের। কোনো লিংক সরাতে চাইলে মালিকানার প্রমাণসহ সাইট অ্যাডমিনের সাথে যোগাযোগ করুন।</p>
                    </>
                  ) : (
                    <>
                      <p>TwingHisabi does not own, develop, host, or archive any copyrighted video, audio, APK, or executable files on its servers.</p>
                      <p>All app listings point directly to external third-party websites. Clicking the Download button redirects you straight to the respective website where the file is hosted.</p>
                      <p>All trademarks, logos, and copyrights belong to their respective owners. If you wish to request removal of a link reference, please contact the site administrator with proof of ownership.</p>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
