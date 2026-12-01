import React, { useState, useEffect, useRef } from 'react';
import { publicAdApi } from '../../services/apiService';
import { SystemAdSettings } from '../../types/adminTypes';
import {
  ensureAdSenseScript,
  isValidAdSensePublisherId,
  normalizeAdSensePublisherId,
  pushAdSenseUnit,
} from '../../utils/googleAdsLoader';

interface AdBannerProps {
  placement?: 'banner' | 'footer';
  className?: string;
}

export const AdBanner: React.FC<AdBannerProps> = ({
  placement = 'banner',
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
  const slotId = (
    placement === 'footer'
      ? settings?.footerAdSlotId?.trim() || settings?.bannerAdSlotId?.trim()
      : settings?.bannerAdSlotId?.trim()
  ) || '';
  const isPlacementEnabled =
    placement === 'footer'
      ? Boolean(settings?.footerBannerAdEnabled)
      : Boolean(settings?.bannerAdEnabled);
  const isTestMode = Boolean(settings?.adTestMode);

  const isMasterAdSenseReady =
    Boolean(settings?.isAdsEnabled) && isValidAdSensePublisherId(publisherId);

  const shouldRender =
    isMasterAdSenseReady && isPlacementEnabled && Boolean(slotId);

  useEffect(() => {
    if (!isMasterAdSenseReady || !publisherId) return;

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
  }, [isMasterAdSenseReady, shouldRender, publisherId, slotId, settings?.enableAutoAds, settings?.adTestMode, settings?.adFormat]);

  if (!shouldRender || !slotId) {
    return null;
  }

  const hideUnfilledLive = !isTestMode && adStatus === 'unfilled';
  const showVirtualPreview = isTestMode && adStatus !== 'filled';

  return (
    <div
      className={`w-full shrink-0 flex flex-col items-center justify-center overflow-hidden transition-all ${
        hideUnfilledLive
          ? 'h-0 p-0 m-0 border-0 opacity-0 pointer-events-none'
          : `px-2 sm:px-4 py-1 ${className || 'bg-slate-50/90 border-b border-slate-200/80'}`
      }`}
    >
      <div className="w-full max-w-5xl mx-auto min-w-[280px]">
        {showVirtualPreview && (
          <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/80 px-3 py-2 text-center mb-1">
            <div className="text-[11px] font-extrabold text-slate-800">
              ভার্চুয়াল ফুটার ব্যানার প্রিভিউ (Test Mode) — {scriptLoaded ? 'AdSense কোড সক্রিয় ✅' : 'যাচাই হচ্ছে...'}
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              Slot: {slotId} | {publisherId}
            </div>
          </div>
        )}
        <ins
          key={`${publisherId}_${slotId}_${placement}_${settings?.adTestMode ? 'test' : 'live'}`}
          ref={insRef}
          style={{
            display: 'block',
            minHeight: showVirtualPreview || hideUnfilledLive ? '0px' : placement === 'footer' ? '50px' : '60px',
          }}
          className="adsbygoogle block w-full"
          data-ad-client={publisherId}
          data-ad-slot={slotId}
          data-ad-format={settings?.adFormat === 'rectangle' ? 'horizontal' : settings?.adFormat || 'auto'}
          data-full-width-responsive="true"
          {...(settings?.adTestMode ? { 'data-adtest': 'on' } : {})}
        />
      </div>
    </div>
  );
};
