import React, { useState, useEffect, useRef } from 'react';
import { publicAdApi } from '../../services/apiService';
import { SystemAdSettings } from '../../types/adminTypes';
import {
  ensureAdSenseScript,
  isValidAdSensePublisherId,
  normalizeAdSensePublisherId,
  pushAdSenseUnit,
} from '../../utils/googleAdsLoader';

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
  const insRef = useRef<HTMLModElement | null>(null);

  useEffect(() => {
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
  }, []);

  const publisherId = normalizeAdSensePublisherId(settings?.adsensePublisherId);

  const slotId = (() => {
    if (placement === 'below_banner') {
      return settings?.cardAdSlotId?.trim() || '';
    }
    if (placement === 'above_services' || placement === 'footer') {
      return settings?.footerAdSlotId?.trim() || '';
    }
    return settings?.bannerAdSlotId?.trim() || '';
  })();

  const isPlacementEnabled = (() => {
    if (placement === 'below_banner') {
      return Boolean(settings?.dashboardCardAdEnabled);
    }
    if (placement === 'above_services' || placement === 'footer') {
      return Boolean(settings?.footerBannerAdEnabled);
    }
    return Boolean(settings?.bannerAdEnabled);
  })();

  const isTestMode = Boolean(settings?.adTestMode);
  const isMasterAdSenseReady =
    Boolean(settings?.isAdsEnabled) && isValidAdSensePublisherId(publisherId);
  const shouldRender = isMasterAdSenseReady && isPlacementEnabled && Boolean(slotId);

  useEffect(() => {
    if (!shouldRender || !publisherId || !slotId) return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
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
      if (cancelled || !shouldRender || !insRef.current) return;
      if (insRef.current.offsetWidth > 0) {
        pushAdSenseUnit(insRef.current);
        syncStatus();
      }
    };

    ensureAdSenseScript(publisherId, settings?.enableAutoAds !== false).then((loaded) => {
      if (cancelled) return;
      setScriptLoaded(loaded);
      if (!loaded || !shouldRender) return;
      tryPush();
      timerId = setTimeout(tryPush, 250);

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
      resizeObserver?.disconnect();
      attrObserver?.disconnect();
    };
  }, [shouldRender, publisherId, slotId, settings?.enableAutoAds, settings?.adTestMode, settings?.adFormat]);

  if (!shouldRender || !slotId) {
    return null;
  }

  const isFilled = adStatus === 'filled';
  const showVirtualPreview = isTestMode && !isFilled;
  const isVisibleInFlow = isFilled || showVirtualPreview;

  const placementLabel =
    placement === 'below_banner'
      ? 'ব্যানারের নিচের বিজ্ঞাপন'
      : placement === 'above_services' || placement === 'footer'
      ? 'প্রয়োজনীয় সেবার উপরের বিজ্ঞাপন'
      : 'ড্যাশবোর্ড বটম ব্যানার বিজ্ঞাপন';

  return (
    <div
      aria-hidden={!isVisibleInFlow}
      className={
        isVisibleInFlow
          ? `w-full rounded-xl bg-white border border-[#d2e8de] shadow-2xs px-2 py-1.5 overflow-hidden ${className}`
          : 'absolute top-0 left-0 right-0 h-[60px] opacity-[0.001] pointer-events-none -z-10 overflow-hidden'
      }
    >
      {showVirtualPreview && (
        <div className="w-full h-[54px] sm:h-[60px] rounded-lg border border-dashed border-emerald-300 bg-gradient-to-r from-[#eefaf5] via-white to-[#f0fdf9] px-3 flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-[#004D40] text-white text-[9px] font-black uppercase tracking-wider shrink-0">
              AD
            </span>
            <div className="min-w-0">
              <div className="text-[11px] font-black text-slate-800 truncate">
                {placementLabel} (ব্যানার সাইজ)
              </div>
              <div className="text-[10px] font-semibold text-emerald-700 truncate">
                {scriptLoaded
                  ? 'AdSense কোড সক্রিয় — অনুমোদন পেলে এখানে ব্যানার অ্যাড চলবে'
                  : 'AdSense স্ক্রিপ্ট যাচাই হচ্ছে...'}
              </div>
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="inline-block text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
              Test Mode
            </span>
            <div className="text-[9px] font-mono text-slate-400 mt-0.5">
              {slotId}
            </div>
          </div>
        </div>
      )}

      <div
        className={
          isFilled
            ? 'w-full max-w-5xl mx-auto max-h-[68px] sm:max-h-[84px] overflow-hidden flex items-center justify-center'
            : 'absolute top-0 left-0 right-0 h-[60px] opacity-[0.001] pointer-events-none -z-10 overflow-hidden'
        }
      >
        <ins
          key={`${publisherId}_${slotId}_${placement}_${settings?.adTestMode ? 'test' : 'live'}`}
          ref={insRef}
          style={{
            display: 'block',
            width: '100%',
            height: '60px',
            maxHeight: '80px',
          }}
          className="adsbygoogle block w-full"
          data-ad-client={publisherId}
          data-ad-slot={slotId}
          data-ad-format="horizontal"
          data-full-width-responsive="false"
          {...(settings?.adTestMode ? { 'data-adtest': 'on' } : {})}
        />
      </div>
    </div>
  );
};
