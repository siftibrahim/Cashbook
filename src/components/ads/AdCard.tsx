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

  const shouldRender =
    Boolean(settings?.isAdsEnabled) &&
    Boolean(settings?.dashboardCardAdEnabled) &&
    isValidAdSensePublisherId(publisherId) &&
    Boolean(slotId);

  useEffect(() => {
    if (!shouldRender || !publisherId || !slotId) return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let observer: ResizeObserver | null = null;

    const tryPush = () => {
      if (cancelled || !insRef.current) return;
      if (insRef.current.offsetWidth > 0) {
        pushAdSenseUnit(insRef.current);
      }
    };

    ensureAdSenseScript(publisherId, settings?.enableAutoAds !== false).then((loaded) => {
      if (cancelled || !loaded) return;
      tryPush();
      timerId = setTimeout(tryPush, 250);

      if (typeof ResizeObserver !== 'undefined' && insRef.current && insRef.current.offsetWidth <= 0) {
        observer = new ResizeObserver(() => {
          if (insRef.current && insRef.current.offsetWidth > 0) {
            tryPush();
            observer?.disconnect();
          }
        });
        observer.observe(insRef.current);
      }
    });

    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
      observer?.disconnect();
    };
  }, [shouldRender, publisherId, slotId, settings?.enableAutoAds, settings?.adTestMode, settings?.adFormat]);

  if (!shouldRender || !slotId) {
    return null;
  }

  return (
    <div
      className={`w-full min-w-[280px] rounded-2xl bg-white border border-slate-200/80 p-2.5 sm:p-3 shadow-2xs overflow-hidden ${className}`}
    >
      <div className="flex items-center justify-between mb-1.5 px-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Sponsored • Google Ads
        </span>
      </div>
      <ins
        key={`${publisherId}_${slotId}_card_${settings?.adTestMode ? 'test' : 'live'}`}
        ref={insRef}
        style={{ display: 'block', minHeight: '90px' }}
        className="adsbygoogle block w-full min-h-[90px]"
        data-ad-client={publisherId}
        data-ad-slot={slotId}
        data-ad-format={settings?.adFormat || 'auto'}
        data-full-width-responsive="true"
        {...(settings?.adTestMode ? { 'data-adtest': 'on' } : {})}
      />
    </div>
  );
};
