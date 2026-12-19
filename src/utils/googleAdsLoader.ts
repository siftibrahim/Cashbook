// Singleton Google AdSense script loader & safe React StrictMode-compatible ad slot initializer
import { isPlayStoreAndroidAppRuntime, isTvBrowserDevice } from './platformRuntime';
import { isSaveDownloaderRuntime } from './saveSubdomain';

declare global {
  interface Window {
    adsbygoogle?: any[];
    __twingAdSensePubId?: string;
    __twingAdSenseAutoAds?: boolean;
  }
}

const PUB_ID_REGEX = /^ca-pub-\d{10,20}$/;

export function normalizeAdSensePublisherId(raw?: string): string {
  if (!raw) return '';
  let val = String(raw).trim().toLowerCase();
  if (!val) return '';
  if (val.startsWith('pub-')) {
    val = `ca-${val}`;
  } else if (/^\d{10,20}$/.test(val)) {
    val = `ca-pub-${val}`;
  }
  return val;
}

export function isValidAdSensePublisherId(raw?: string): boolean {
  const normalized = normalizeAdSensePublisherId(raw);
  return PUB_ID_REGEX.test(normalized);
}

export function extractPubNumericId(raw?: string): string {
  const normalized = normalizeAdSensePublisherId(raw);
  if (!normalized) return '';
  return normalized.replace(/^ca-/, '');
}

let scriptLoadPromise: Promise<boolean> | null = null;
let loadedPublisherId = '';
let loadedAutoAds: boolean | null = null;

export function ensureAdSenseScript(
  publisherId: string,
  enableAutoAds = true
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }

  // Never initialize AdSense inside Google Play Store Android runtime (uses AdMob), blocked TV browsers, or save.twinghisabi.site
  if (isTvBrowserDevice() || isPlayStoreAndroidAppRuntime() || isSaveDownloaderRuntime()) {
    return Promise.resolve(false);
  }

  const normalizedPubId = normalizeAdSensePublisherId(publisherId);
  if (!PUB_ID_REGEX.test(normalizedPubId)) {
    return Promise.resolve(false);
  }

  // Already loaded for this exact publisher and auto-ads setting
  if (
    scriptLoadPromise &&
    loadedPublisherId === normalizedPubId &&
    loadedAutoAds === enableAutoAds
  ) {
    return scriptLoadPromise;
  }

  // Reuse static script tag from index.html or remove old script tag if publisher ID/Auto Ads config changed
  const existing = document.querySelector<HTMLScriptElement>(
    'script[data-twing-adsense="true"], script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]'
  );
  if (existing) {
    const srcAttr = existing.getAttribute('src') || '';
    const clientMatch = srcAttr.match(/[?&]client=(ca-pub-\d+)/i);
    const existingPub = (
      existing.getAttribute('data-ad-client') ||
      (clientMatch ? clientMatch[1] : '')
    ).toLowerCase();
    const existingAuto = existing.hasAttribute('data-twing-auto-ads')
      ? existing.getAttribute('data-twing-auto-ads') === 'true'
      : Boolean(clientMatch);
    if (existingPub === normalizedPubId && existingAuto === enableAutoAds) {
      loadedPublisherId = normalizedPubId;
      loadedAutoAds = enableAutoAds;
      window.__twingAdSensePubId = normalizedPubId;
      window.__twingAdSenseAutoAds = enableAutoAds;
      window.adsbygoogle = window.adsbygoogle || [];
      scriptLoadPromise = Promise.resolve(true);
      return scriptLoadPromise;
    }
    try {
      existing.remove();
    } catch {}
  }

  loadedPublisherId = normalizedPubId;
  loadedAutoAds = enableAutoAds;
  window.__twingAdSensePubId = normalizedPubId;
  window.__twingAdSenseAutoAds = enableAutoAds;

  scriptLoadPromise = new Promise<boolean>((resolve) => {
    try {
      const script = document.createElement('script');
      script.async = true;
      script.crossOrigin = 'anonymous';
      // Including ?client= enables AdSense Auto Ads natively without triggering duplicate enable_page_level_ads errors
      script.src = enableAutoAds
        ? `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
            normalizedPubId
          )}`
        : 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';
      script.setAttribute('data-twing-adsense', 'true');
      script.setAttribute('data-ad-client', normalizedPubId);
      script.setAttribute('data-twing-auto-ads', enableAutoAds ? 'true' : 'false');

      script.onload = () => {
        window.adsbygoogle = window.adsbygoogle || [];
        resolve(true);
      };

      script.onerror = () => {
        // Reset cache so transient network errors can recover on next mount/update
        scriptLoadPromise = null;
        loadedPublisherId = '';
        loadedAutoAds = null;
        resolve(false);
      };

      document.head.appendChild(script);
    } catch {
      scriptLoadPromise = null;
      loadedPublisherId = '';
      loadedAutoAds = null;
      resolve(false);
    }
  });

  return scriptLoadPromise;
}

export function pushAdSenseUnit(insEl: HTMLElement | null): void {
  if (typeof window === 'undefined' || !insEl || !document.body.contains(insEl)) return;
  if (isTvBrowserDevice() || isPlayStoreAndroidAppRuntime() || isSaveDownloaderRuntime()) return;

  // React StrictMode & re-render protection: never push twice on an already initialized slot
  if (
    insEl.getAttribute('data-adsbygoogle-status') ||
    insEl.dataset.twingAdPushed === 'true'
  ) {
    return;
  }

  // Must be visible with non-zero width to avoid TagError: No slot size for availableWidth=0
  if (insEl.offsetWidth <= 0) {
    return;
  }

  try {
    insEl.dataset.twingAdPushed = 'true';
    window.adsbygoogle = window.adsbygoogle || [];
    window.adsbygoogle.push({});
  } catch {
    // Graceful fallback when blocked by browser extensions / offline
  }
}
