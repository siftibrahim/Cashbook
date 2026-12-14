import React, { useState, useEffect, useRef } from 'react';
import { publicAdApi } from '../../services/apiService';
import { SystemAdSettings } from '../../types/adminTypes';
import {
  ensureAdSenseScript,
  isValidAdSensePublisherId,
  normalizeAdSensePublisherId,
  pushAdSenseUnit,
} from '../../utils/googleAdsLoader';
import {
  GOOGLE_TEST_ADMOB_BANNER_UNIT_ID,
  isTvBrowserDevice,
  isValidAdMobUnitId,
  requestAdMobBanner,
  resolveActiveAdRuntime,
} from '../../utils/platformRuntime';

export type AdBannerPlacement = 'below_banner' | 'above_services' | 'dashboard_bottom' | 'banner' | 'footer';

interface AdBannerProps {
  placement?: AdBannerPlacement;
  className?: string;
}

export const AdBanner: React.FC<AdBannerProps> = ({
  placement = 'below_banner',
  className = '',
}) => {
  const [settings, setSettings] = useState<SystemAdSettings | null>(null);
  const [scriptLoaded, setScriptLoaded] = useState(false);
  const [adStatus, setAdStatus] = useState<'pending' | 'filled' | 'unfilled'>('pending');
  const [admobState, setAdmobState] = useState<{ requested: boolean; handledNatively: boolean; unitId: string }>({
    requested: false,
    handledNatively: false,
    unitId: '',
  });
  const insRef = useRef<HTMLModElement | null>(null);

  const isTvBlocked = isTvBrowserDevice();

  useEffect(() => {
    if (isTvBlocked) return;
    let isMounted = true;
    publicAdApi
      .getSettings()
      .then((data) => {
        if (isMounted && data) {
          setSettings(data);
        }
      })
      .catch(() => {});

    const handleUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<SystemAdSettings>;
      if (isMounted && customEvent.detail) {
        setSettings(customEvent.detail);
      }
    };

    window.addEventListener('twing_ad_settings_updated', handleUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('twing_ad_settings_updated', handleUpdated);
    };
  }, [isTvBlocked]);

  const activeRuntime = resolveActiveAdRuntime(settings?.adProvider);
  const publisherId = normalizeAdSensePublisherId(settings?.adsensePublisherId);

  const adsenseSlotId = (() => {
    if (placement === 'below_banner') {
      return settings?.cardAdSlotId?.trim() || '';
    }
    if (placement === 'above_services' || placement === 'footer') {
      return settings?.footerAdSlotId?.trim() || '';
    }
    if (placement === 'dashboard_bottom') {
      return settings?.bannerAdSlotId?.trim() || settings?.footerAdSlotId?.trim() || '';
    }
    return settings?.bannerAdSlotId?.trim() || '';
  })();

  const admobUnitId = (() => {
    if (settings?.admobTestMode) {
      return GOOGLE_TEST_ADMOB_BANNER_UNIT_ID;
    }
    if (placement === 'above_services' || placement === 'footer' || placement === 'dashboard_bottom') {
      return (settings?.admobFooterBannerUnitId || settings?.admobBannerUnitId || '').trim();
    }
    return (settings?.admobBannerUnitId || '').trim();
  })();

  const isPlacementEnabled = (() => {
    if (placement === 'below_banner') {
      return Boolean(settings?.dashboardCardAdEnabled);
    }
    if (placement === 'above_services' || placement === 'footer') {
      return Boolean(settings?.footerBannerAdEnabled);
    }
    if (placement === 'dashboard_bottom') {
      return Boolean(settings?.bannerAdEnabled || settings?.footerBannerAdEnabled);
    }
    return Boolean(settings?.bannerAdEnabled);
  })();

  const isAdSenseReady =
    !isTvBlocked &&
    activeRuntime === 'adsense' &&
    Boolean(settings?.isAdsEnabled) &&
    isPlacementEnabled &&
    isValidAdSensePublisherId(publisherId) &&
    Boolean(adsenseSlotId);

  const isAdMobReady =
    !isTvBlocked &&
    activeRuntime === 'admob' &&
    Boolean(settings?.isAdsEnabled) &&
    settings?.admobEnabled !== false &&
    isPlacementEnabled &&
    Boolean(admobUnitId) &&
    (Boolean(settings?.admobTestMode) || isValidAdMobUnitId(admobUnitId));

  // Google AdSense (Web / Chrome Browser Runtime)
  useEffect(() => {
    if (!isAdSenseReady || !publisherId || !adsenseSlotId) return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let settleTimerId: ReturnType<typeof setTimeout> | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let attrObserver: MutationObserver | null = null;

    setAdStatus('pending');

    const syncStatus = () => {
      const status = insRef.current?.getAttribute('data-ad-status');
      if (status === 'filled' || status === 'unfilled') {
        setAdStatus(status);
      }
    };

    if (typeof MutationObserver !== 'undefined' && insRef.current) {
      attrObserver = new MutationObserver(syncStatus);
      attrObserver.observe(insRef.current, {
        attributes: true,
        attributeFilter: ['data-ad-status'],
      });
    }

    const tryPush = () => {
      if (cancelled || !isAdSenseReady || !insRef.current) return;
      if (insRef.current.offsetWidth > 0) {
        pushAdSenseUnit(insRef.current);
        syncStatus();
      }
    };

    ensureAdSenseScript(publisherId, settings?.enableAutoAds !== false).then((loaded) => {
      if (cancelled) return;
      setScriptLoaded(loaded);
      if (!loaded) {
        setAdStatus('unfilled');
        return;
      }
      if (!isAdSenseReady) return;
      tryPush();
      timerId = setTimeout(tryPush, 250);

      // Collapse cleanly if AdSense neither fills nor responds within 3.5s (e.g., blocked by browser extension)
      settleTimerId = setTimeout(() => {
        if (cancelled || !insRef.current) return;
        const status = insRef.current.getAttribute('data-ad-status');
        if (status === 'filled' || status === 'unfilled') {
          setAdStatus(status);
        } else if (!insRef.current.querySelector('iframe')) {
          setAdStatus('unfilled');
        }
      }, 3500);

      if (typeof ResizeObserver !== 'undefined' && insRef.current && insRef.current.offsetWidth <= 0) {
        resizeObserver = new ResizeObserver(() => {
          if (insRef.current && insRef.current.offsetWidth > 0) {
            tryPush();
            resizeObserver?.disconnect();
          }
        });
        resizeObserver.observe(insRef.current);
      }
    });

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      if (settleTimerId) clearTimeout(settleTimerId);
      resizeObserver?.disconnect();
      attrObserver?.disconnect();
    };
  }, [isAdSenseReady, publisherId, adsenseSlotId, settings?.enableAutoAds, settings?.adTestMode, settings?.adFormat]);

  // Google AdMob (Google Play Store / Android App Runtime)
  useEffect(() => {
    if (!isAdMobReady || !admobUnitId) return;
    let cancelled = false;

    requestAdMobBanner({
      appId: String(settings?.admobAppId || '').trim(),
      adUnitId: admobUnitId,
      placement,
      isTestMode: Boolean(settings?.admobTestMode),
    }).then((result) => {
      if (cancelled) return;
      setAdmobState({
        requested: true,
        handledNatively: result.handledNatively,
        unitId: result.effectiveUnitId,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [isAdMobReady, admobUnitId, placement, settings?.admobAppId, settings?.admobTestMode]);

  if (isTvBlocked || (!isAdSenseReady && !isAdMobReady)) {
    return null;
  }

  const placementLabel =
    placement === 'below_banner'
      ? 'ব্যানারের নিচের বিজ্ঞাপন'
      : placement === 'above_services' || placement === 'footer'
      ? 'প্রয়োজনীয় সেবার উপরের বিজ্ঞাপন'
      : 'ড্যাশবোর্ড বটম ব্যানার বিজ্ঞাপন';

  // Render AdMob Native Hook / Test Container inside Play Store App runtime
  if (isAdMobReady) {
    const showAdMobVisualSlot = admobState.handledNatively || Boolean(settings?.admobTestMode);
    if (!showAdMobVisualSlot) {
      // Reserve mount point for native Android WebView / TWA overlay without leaving blank card chrome on web
      return (
        <div
          data-admob-placement={placement}
          data-admob-unit={admobUnitId}
          data-admob-appid={settings?.admobAppId || ''}
          className="w-full h-0 overflow-hidden"
        />
      );
    }

    return (
      <div
        data-admob-placement={placement}
        data-admob-unit={admobState.unitId || admobUnitId}
        data-admob-appid={settings?.admobAppId || ''}
        className={`w-full rounded-xl bg-white border border-[#d2e8de] shadow-2xs px-2 py-1.5 overflow-hidden ${className}`}
      >
        <div className="w-full h-[52px] sm:h-[58px] rounded-lg border border-dashed border-sky-300 bg-gradient-to-r from-sky-50 via-white to-emerald-50 px-3 flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-sky-700 text-white text-[9px] font-black uppercase tracking-wider shrink-0">
              AdMob
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-black text-slate-800 truncate">
                {placementLabel} · Google Play Store App
              </div>
              <div className="text-[10px] font-semibold text-sky-700 truncate">
                {admobState.handledNatively
                  ? 'Android AdMob Native Banner সক্রিয় রয়েছে'
                  : 'AdMob Test Mode · Play Store ব্যানার স্লট'}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[9px] font-bold text-slate-600 block">
              {settings?.admobTestMode ? 'AdMob Test' : 'Native AdMob'}
            </span>
            <div className="text-[9px] font-mono text-slate-400 truncate max-w-[130px] tabular-nums">
              {admobState.unitId || admobUnitId}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Render Google AdSense inside Chrome / Desktop / Mobile Web Browser runtime
  const isTestMode = Boolean(settings?.adTestMode);
  const isFilled = adStatus === 'filled';
  const isUnfilled = adStatus === 'unfilled';
  const showVirtualPreview = isTestMode && !isFilled;
  const shouldCollapse = !isTestMode && isUnfilled;
  // Strictly enforce slim horizontal banner height so AdSense never inflates into a 350px-450px vertical block on mobile
  const isLargeLeaderboard = settings?.adFormat === 'rectangle';
  const bannerHeightPx = isLargeLeaderboard ? 90 : 54;
  const bannerHeightClass = isLargeLeaderboard
    ? 'h-[80px] sm:h-[90px] max-h-[90px]'
    : 'h-[52px] sm:h-[60px] max-h-[60px]';

  return (
    <div
      data-adsense-placement={placement}
      className={
        shouldCollapse
          ? 'hidden'
          : isFilled || showVirtualPreview
          ? `w-full rounded-xl bg-white border border-[#d2e8de] shadow-2xs px-2 py-1.5 overflow-hidden ${className}`
          : `w-full overflow-hidden ${className}`
      }
    >
      <div
        className={`relative w-full max-w-[728px] mx-auto ${bannerHeightClass} overflow-hidden flex items-center justify-center rounded-lg`}
      >
        {showVirtualPreview && (
          <div className="absolute inset-0 z-10 rounded-lg border border-dashed border-emerald-300 bg-gradient-to-r from-[#eefaf5] via-white to-[#f0fdf9] px-2.5 sm:px-3 flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-[#004D40] text-white text-[9px] font-black uppercase tracking-wider shrink-0">
                AD
              </span>
              <div className="min-w-0">
                <div className="text-[11px] font-black text-slate-800 truncate">
                  {placementLabel} · AdSense ব্যানার
                </div>
                <div className="text-[10px] font-semibold text-emerald-700 truncate">
                  {scriptLoaded
                    ? 'AdSense কোড সক্রিয় — ব্রাউজারে কমপ্যাক্ট ব্যানার চলবে'
                    : 'AdSense স্ক্রিপ্ট যাচাই হচ্ছে...'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] font-bold text-amber-800 whitespace-nowrap">
                Test Mode
              </div>
              <div className="text-[9px] font-mono text-slate-500 tabular-nums">
                {adsenseSlotId}
              </div>
            </div>
          </div>
        )}

        <ins
          key={`${publisherId}_${adsenseSlotId}_${placement}_${isTestMode ? 'test' : 'live'}_${isLargeLeaderboard ? 'leaderboard' : 'horizontal'}`}
          ref={insRef}
          style={{
            display: 'inline-block',
            width: '100%',
            height: `${bannerHeightPx}px`,
            maxHeight: `${bannerHeightPx}px`,
            overflow: 'hidden',
          }}
          className="adsbygoogle block w-full"
          data-ad-client={publisherId}
          data-ad-slot={adsenseSlotId}
          data-ad-format="horizontal"
          data-full-width-responsive="false"
          {...(isTestMode ? { 'data-adtest': 'on' } : {})}
        />
      </div>
    </div>
  );
};
