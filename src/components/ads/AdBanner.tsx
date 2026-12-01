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

  const isMasterAdSenseReady =
    Boolean(settings?.isAdsEnabled) && isValidAdSensePublisherId(publisherId);

  const shouldRender =
    isMasterAdSenseReady && isPlacementEnabled && Boolean(slotId);

  useEffect(() => {
    if (!isMasterAdSenseReady || !publisherId) return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let observer: ResizeObserver | null = null;

    const tryPush = () => {
      if (cancelled || !shouldRender || !insRef.current) return;
      if (insRef.current.offsetWidth > 0) {
        pushAdSenseUnit(insRef.current);
      }
    };

    ensureAdSenseScript(publisherId, settings?.enableAutoAds !== false).then((loaded) => {
      if (cancelled || !loaded || !shouldRender) return;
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
  }, [isMasterAdSenseReady, shouldRender, publisherId, slotId, settings?.enableAutoAds, settings?.adTestMode, settings?.adFormat]);

  if (!shouldRender || !slotId) {
    return null;
  }

  return (
    <div
      className={`w-full shrink-0 px-2 sm:px-4 py-1 flex flex-col items-center justify-center overflow-hidden ${
        className || 'bg-slate-50/90 border-b border-slate-200/80'
      }`}
    >
      <div className="w-full max-w-5xl mx-auto min-w-[280px]">
        <ins
          key={`${publisherId}_${slotId}_${placement}_${settings?.adTestMode ? 'test' : 'live'}`}
          ref={insRef}
          style={{ display: 'block', minHeight: placement === 'footer' ? '50px' : '60px' }}
          className="adsbygoogle block w-full min-h-[50px] sm:min-h-[60px]"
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
