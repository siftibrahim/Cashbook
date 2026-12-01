import React, { useState, useEffect, useRef } from 'react';
import { publicAdApi } from '../../services/apiService';
import { SystemAdSettings } from '../../types/adminTypes';
import {
  ensureAdSenseScript,
  isValidAdSensePublisherId,
  normalizeAdSensePublisherId,
  pushAdSenseUnit,
} from '../../utils/googleAdsLoader';

interface AdCardProps {
  className?: string;
}

export const AdCard: React.FC<AdCardProps> = ({ className = '' }) => {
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
  const slotId = settings?.cardAdSlotId?.trim() || settings?.bannerAdSlotId?.trim();
  const isTestMode = Boolean(settings?.adTestMode);

  const shouldRender =
    Boolean(settings?.isAdsEnabled) &&
    Boolean(settings?.dashboardCardAdEnabled) &&
    isValidAdSensePublisherId(publisherId) &&
    Boolean(slotId);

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
      if (cancelled || !insRef.current) return;
      if (insRef.current.offsetWidth > 0) {
        pushAdSenseUnit(insRef.current);
        syncStatus();
      }
    };

    ensureAdSenseScript(publisherId, settings?.enableAutoAds !== false).then((loaded) => {
      if (cancelled) return;
      setScriptLoaded(loaded);
      if (!loaded) return;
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

  const hideUnfilledLive = !isTestMode && adStatus === 'unfilled';
  const showVirtualPreview = isTestMode && adStatus !== 'filled';

  return (
    <div
      className={`w-full min-w-[280px] overflow-hidden transition-all ${
        hideUnfilledLive
          ? 'h-0 p-0 m-0 border-0 opacity-0 pointer-events-none'
          : `rounded-2xl bg-white border border-slate-200/80 p-2.5 sm:p-3 shadow-2xs ${className}`
      }`}
    >
      {!hideUnfilledLive && (
        <div className="flex items-center justify-between mb-1.5 px-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Sponsored • Google Ads
          </span>
          {isTestMode && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
              Test Mode
            </span>
          )}
        </div>
      )}

      {showVirtualPreview && (
        <div className="rounded-xl border border-dashed border-amber-300 bg-gradient-to-r from-amber-50 via-emerald-50/60 to-teal-50 p-3 text-center space-y-1 mb-1">
          <div className="text-xs font-extrabold text-slate-800">
            ভার্চুয়াল অ্যাড প্রিভিউ (Dashboard Card Ad)
          </div>
          <div className="text-[11px] font-semibold text-emerald-700">
            {scriptLoaded
              ? 'AdSense কোড সক্রিয় আছে — রিভিউ "Ready" হলে এখানে আসল অ্যাড দেখাবে'
              : 'AdSense স্ক্রিপ্ট কানেকশন যাচাই হচ্ছে...'}
          </div>
          <div className="text-[10px] font-mono text-slate-500">
            Publisher: {publisherId} | Slot: {slotId}
          </div>
        </div>
      )}

      <ins
        key={`${publisherId}_${slotId}_card_${settings?.adTestMode ? 'test' : 'live'}`}
        ref={insRef}
        style={{
          display: 'block',
          minHeight: showVirtualPreview || hideUnfilledLive ? '0px' : '90px',
        }}
        className="adsbygoogle block w-full"
        data-ad-client={publisherId}
        data-ad-slot={slotId}
        data-ad-format={settings?.adFormat === 'rectangle' ? 'horizontal' : settings?.adFormat || 'auto'}
        data-full-width-responsive="true"
        {...(settings?.adTestMode ? { 'data-adtest': 'on' } : {})}
      />
    </div>
  );
};
