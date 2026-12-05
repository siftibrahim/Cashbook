export type AdRuntimeMode = 'adsense' | 'admob';

export interface AdMobBannerRequest {
  appId: string;
  adUnitId: string;
  placement: string;
  isTestMode: boolean;
}

declare global {
  interface Window {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
      Plugins?: {
        AdMob?: {
          initialize?: (opts?: any) => Promise<any>;
          showBanner?: (opts: any) => Promise<any>;
          hideBanner?: () => Promise<any>;
          removeBanner?: () => Promise<any>;
          prepareInterstitial?: (opts: any) => Promise<any>;
          showInterstitial?: () => Promise<any>;
        };
      };
    };
    cordova?: any;
    AndroidAdMob?: {
      showBanner?: (adUnitId: string, placement: string, isTestMode: boolean) => void;
      hideBanner?: (placement: string) => void;
      showInterstitial?: (adUnitId: string, isTestMode: boolean) => void;
      initialize?: (appId: string) => void;
    };
    TwingAndroidBridge?: {
      postMessage?: (payload: string) => void;
      isPlayStoreApp?: () => boolean;
    };
    AdMob?: any;
  }
}

const TV_BROWSER_UA_REGEX =
  /\b(smart-?tv|hbbtv|ce-html|netcast|web0s|webos\.tv|viera|roku|google\s?tv|android\s?tv|bravia|apple\s?tv|appletv|tvos|fire\s?tv|firetv|crkey|chromecast|aft[abkmnst]{1,4}|mibox|mitv|shield android tv|nexus player|tv\s?bro|tvbro|browsehere|vewd|opera\s?tv|puffin\s?tv|seraphic|foxxum|zeasn|cobalt|xbox|playstation|nintendo|leanback)\b/i;

const TIZEN_TV_REGEX = /tizen.*(smart-?tv|family\s?hub|tv)/i;
const SAMSUNG_TV_REGEX = /samsungbrowser.*tv/i;
const BOT_CRAWLER_REGEX = /\b(googlebot|adsbot-google|mediapartners-google|bingbot|applebot|facebookexternalhit|twitterbot|duckduckbot)\b/i;

const PLAYSTORE_SESSION_KEY = 'twing_playstore_runtime_v1';

/**
 * Detects Smart TV / Android TV / Google TV / Fire TV / Apple TV / Gaming Console browsers.
 * Never blocks Desktop, Laptop, Mobile, Tablet, or Search/Ad Crawlers.
 */
export function isTvBrowserDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }

  const ua = String(navigator.userAgent || '');
  if (!ua || BOT_CRAWLER_REGEX.test(ua)) {
    return false;
  }

  if (TV_BROWSER_UA_REGEX.test(ua) || TIZEN_TV_REGEX.test(ua) || SAMSUNG_TV_REGEX.test(ua)) {
    return true;
  }

  // Secondary heuristic for stealth Android TV / OTT boxes (large Android/embedded Linux screen with zero touch & zero fine mouse pointer)
  try {
    const isAndroidOrEmbeddedLinux = /android|linux/i.test(ua) && !/x11|ubuntu|debian|fedora|windows|macintosh|ipad|iphone/i.test(ua);
    const hasTouch = (navigator.maxTouchPoints || 0) > 0;
    const hasFinePointer = typeof window.matchMedia === 'function' && window.matchMedia('(any-pointer: fine)').matches;
    const hasCoarsePointer = typeof window.matchMedia === 'function' && window.matchMedia('(any-pointer: coarse)').matches;
    const screenW = Math.max(window.screen?.width || 0, window.innerWidth || 0);
    const screenH = Math.max(window.screen?.height || 0, window.innerHeight || 0);
    const isLargeLandscapeScreen = screenW >= 960 && screenW > screenH;

    if (isAndroidOrEmbeddedLinux && !hasTouch && !hasFinePointer && !hasCoarsePointer && isLargeLandscapeScreen) {
      return true;
    }
  } catch {
    // ignore media query errors
  }

  return false;
}

/**
 * Detects whether the app is running inside a Google Play Store / Android Native / TWA / WebView app package
 * versus a standard Web Browser (Google Chrome, Edge, Safari, Firefox, Mobile Chrome, Chrome PWA).
 */
export function isPlayStoreAndroidAppRuntime(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  // 1. Native runtime wrappers (Capacitor, Cordova, custom Android AdMob JS bridge)
  if (window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() !== 'web') {
    return true;
  }
  if (Boolean(window.cordova || window.AndroidAdMob || window.AdMob)) {
    return true;
  }
  if (window.TwingAndroidBridge?.isPlayStoreApp?.()) {
    return true;
  }

  // 2. Trusted Web Activity (TWA) launched from Google Play Store Android APK
  try {
    const ref = String(document.referrer || '').toLowerCase();
    if (ref.startsWith('android-app://')) {
      sessionStorage.setItem(PLAYSTORE_SESSION_KEY, '1');
      return true;
    }

    const params = new URLSearchParams(window.location.search || '');
    const sourceParam = (params.get('source') || params.get('platform') || params.get('app_mode') || '').toLowerCase();
    if (sourceParam === 'playstore' || sourceParam === 'android_app' || sourceParam === 'admob') {
      sessionStorage.setItem(PLAYSTORE_SESSION_KEY, '1');
      return true;
    }
    if (sourceParam === 'web' || sourceParam === 'browser' || sourceParam === 'chrome') {
      sessionStorage.removeItem(PLAYSTORE_SESSION_KEY);
      return false;
    }

    if (sessionStorage.getItem(PLAYSTORE_SESSION_KEY) === '1') {
      return true;
    }
  } catch {
    // ignore storage errors
  }

  // 3. Android WebView (Play Store hybrid APK container, NOT standalone Chrome browser)
  const ua = String(navigator.userAgent || '');
  if (/;\s*wv\)/i.test(ua) || /TwingHisabiApp|TwingHisabiAndroid/i.test(ua)) {
    return true;
  }

  return false;
}

/**
 * Resolves active ad engine based on Admin preference and current device runtime:
 * - 'hybrid' (default): Play Store / Android App -> AdMob, Chrome / Web Browser -> AdSense
 * - 'google_adsense': Always AdSense
 * - 'admob': Always AdMob
 */
export function resolveActiveAdRuntime(
  configuredProvider?: 'hybrid' | 'google_adsense' | 'admob'
): AdRuntimeMode {
  if (configuredProvider === 'admob') return 'admob';
  if (configuredProvider === 'google_adsense') return 'adsense';
  return isPlayStoreAndroidAppRuntime() ? 'admob' : 'adsense';
}

const VALID_ADMOB_APP_REGEX = /^ca-app-pub-\d{10,20}~\d{6,15}$/i;
const VALID_ADMOB_UNIT_REGEX = /^ca-app-pub-\d{10,20}\/\d{6,15}$/i;

export function isValidAdMobAppId(raw?: string): boolean {
  const val = String(raw || '').trim();
  return !val || VALID_ADMOB_APP_REGEX.test(val);
}

export function isValidAdMobUnitId(raw?: string): boolean {
  const val = String(raw || '').trim();
  return !val || VALID_ADMOB_UNIT_REGEX.test(val);
}

export function extractAdMobPubNumericId(appId?: string, unitId?: string): string {
  const source = String(appId || unitId || '').trim().toLowerCase();
  const match = source.match(/^ca-app-(pub-\d{10,20})/i);
  return match ? match[1] : '';
}

// Official Google AdMob test IDs for safe verification prior to Play Store live release
export const GOOGLE_TEST_ADMOB_BANNER_UNIT_ID = 'ca-app-pub-3940256099942544/6300978111';
export const GOOGLE_TEST_ADMOB_INTERSTITIAL_UNIT_ID = 'ca-app-pub-3940256099942544/1033173712';

let initializedAdMobAppId = '';

export async function initializeAdMobBridge(appId: string, initializeForTesting = false): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const cleanAppId = String(appId || '').trim();
  if (cleanAppId && initializedAdMobAppId === cleanAppId) return true;

  try {
    if (window.AndroidAdMob?.initialize && cleanAppId) {
      window.AndroidAdMob.initialize(cleanAppId);
      initializedAdMobAppId = cleanAppId;
      return true;
    }

    if (window.TwingAndroidBridge?.postMessage) {
      window.TwingAndroidBridge.postMessage(
        JSON.stringify({ type: 'ADMOB_INIT', appId: cleanAppId, isTestMode: initializeForTesting })
      );
      initializedAdMobAppId = cleanAppId || 'bridge';
      return true;
    }

    if (window.Capacitor?.Plugins?.AdMob?.initialize) {
      await window.Capacitor.Plugins.AdMob.initialize({
        initializeForTesting,
      });
      initializedAdMobAppId = cleanAppId || 'capacitor';
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export async function requestAdMobBanner(req: AdMobBannerRequest): Promise<{ handledNatively: boolean; effectiveUnitId: string }> {
  const effectiveUnitId = req.isTestMode
    ? GOOGLE_TEST_ADMOB_BANNER_UNIT_ID
    : String(req.adUnitId || '').trim();

  if (!effectiveUnitId || typeof window === 'undefined') {
    return { handledNatively: false, effectiveUnitId };
  }

  await initializeAdMobBridge(req.appId, req.isTestMode);

  let handledNatively = false;

  try {
    if (window.AndroidAdMob?.showBanner) {
      window.AndroidAdMob.showBanner(effectiveUnitId, req.placement, req.isTestMode);
      handledNatively = true;
    } else if (window.TwingAndroidBridge?.postMessage) {
      window.TwingAndroidBridge.postMessage(
        JSON.stringify({
          type: 'ADMOB_SHOW_BANNER',
          appId: req.appId,
          adUnitId: effectiveUnitId,
          placement: req.placement,
          isTestMode: req.isTestMode,
        })
      );
      handledNatively = true;
    } else if (window.Capacitor?.Plugins?.AdMob?.showBanner) {
      await window.Capacitor.Plugins.AdMob.showBanner({
        adId: effectiveUnitId,
        adSize: 'ADAPTIVE_BANNER',
        position: req.placement === 'below_banner' ? 'TOP_CENTER' : 'BOTTOM_CENTER',
        margin: 0,
        isTesting: req.isTestMode,
      });
      handledNatively = true;
    }
  } catch {
    handledNatively = false;
  }

  try {
    window.dispatchEvent(
      new CustomEvent('twing_admob_banner_request', {
        detail: {
          ...req,
          adUnitId: effectiveUnitId,
          handledNatively,
        },
      })
    );
  } catch {
    // ignore custom event issues
  }

  return { handledNatively, effectiveUnitId };
}

export async function requestAdMobInterstitial(appId: string, adUnitId: string, isTestMode: boolean): Promise<boolean> {
  const effectiveUnitId = isTestMode
    ? GOOGLE_TEST_ADMOB_INTERSTITIAL_UNIT_ID
    : String(adUnitId || '').trim();
  if (!effectiveUnitId || typeof window === 'undefined') return false;

  await initializeAdMobBridge(appId, isTestMode);

  try {
    if (window.AndroidAdMob?.showInterstitial) {
      window.AndroidAdMob.showInterstitial(effectiveUnitId, isTestMode);
      return true;
    }
    if (window.TwingAndroidBridge?.postMessage) {
      window.TwingAndroidBridge.postMessage(
        JSON.stringify({
          type: 'ADMOB_SHOW_INTERSTITIAL',
          appId,
          adUnitId: effectiveUnitId,
          isTestMode,
        })
      );
      return true;
    }
    if (window.Capacitor?.Plugins?.AdMob?.prepareInterstitial && window.Capacitor?.Plugins?.AdMob?.showInterstitial) {
      await window.Capacitor.Plugins.AdMob.prepareInterstitial({
        adId: effectiveUnitId,
        isTesting: isTestMode,
      });
      await window.Capacitor.Plugins.AdMob.showInterstitial();
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
