import React, { useState, useEffect } from 'react';
import { publicAdApi } from '../../services/apiService';
import { SystemAdSettings } from '../../types/adminTypes';
import {
  GOOGLE_TEST_ADMOB_BANNER_UNIT_ID,
  isPlayStoreAndroidAppRuntime,
  isTvBrowserDevice,
  isValidAdMobUnitId,
  requestAdMobBanner,
} from '../../utils/platformRuntime';
import { SafeAdSlot } from '../downloader/SafeAdSlot';

export type AdBannerPlacement = 'below_banner' | 'above_services' | 'dashboard_bottom' | 'banner' | 'footer';

interface AdBannerProps {
  placement?: AdBannerPlacement;
  className?: string;
}

interface NetworkAdConfig {
  adsEnabled: boolean;
  adNetwork: 'adsterra' | 'monetag' | 'custom' | 'none';
  topBannerHtml: string;
  bottomBannerHtml: string;
  nativeBannerHtml: string;
  wideBannerHtml?: string;
}

// Shared module-level cache so multiple AdBanner placements on one screen make only 1 request
let cachedNetConfig: NetworkAdConfig | null = null;
let netConfigPromise: Promise<NetworkAdConfig | null> | null = null;

function fetchSharedNetworkAdConfig(): Promise<NetworkAdConfig | null> {
  if (cachedNetConfig) return Promise.resolve(cachedNetConfig);
  if (netConfigPromise) return netConfigPromise;
  netConfigPromise = fetch('/api/downloader/config')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && typeof data === 'object') {
        cachedNetConfig = {
          adsEnabled: Boolean(data.adsEnabled),
          adNetwork: data.adNetwork || 'none',
          topBannerHtml: String(data.topBannerHtml || ''),
          bottomBannerHtml: String(data.bottomBannerHtml || ''),
          nativeBannerHtml: String(data.nativeBannerHtml || ''),
          wideBannerHtml: String(data.wideBannerHtml || ''),
        };
      }
      return cachedNetConfig;
    })
    .catch(() => null)
    .finally(() => {
      netConfigPromise = null;
    });
  return netConfigPromise;
}

/**
 * Unified Display Ad Banner across TwingHisabi:
 * - On standard Web Browsers (Chrome, Edge, Safari, Firefox): renders ClipSave's safe Adsterra
 *   display banner network inside a strictly sandboxed opaque iframe (no allow-same-origin,
 *   no accounting cookies/token access, auto-collapses to 0px when unfilled).
 * - Google AdSense has been completely removed.
 * - Inside native Android Play Store app WebView: preserves optional native AdMob hook.
 */
export const AdBanner: React.FC<AdBannerProps> = ({
  placement = 'below_banner',
  className = '',
}) => {
  const [settings, setSettings] = useState<SystemAdSettings | null>(null);
  const [netConfig, setNetConfig] = useState<NetworkAdConfig | null>(cachedNetConfig);
  const [admobState, setAdmobState] = useState<{ requested: boolean; handledNatively: boolean; unitId: string }>({
    requested: false,
    handledNatively: false,
    unitId: '',
  });

  const isTvBlocked = isTvBrowserDevice();
  const isPlayApp = !isTvBlocked && isPlayStoreAndroidAppRuntime();

  useEffect(() => {
    if (isTvBlocked) return;
    let isMounted = true;

    publicAdApi
      .getSettings()
      .then((data) => {
        if (isMounted && data) setSettings(data);
      })
      .catch(() => {});

    fetchSharedNetworkAdConfig().then((data) => {
      if (isMounted && data) setNetConfig(data);
    });

    const handleUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<SystemAdSettings>;
      if (isMounted && customEvent.detail) setSettings(customEvent.detail);
    };
    window.addEventListener('twing_ad_settings_updated', handleUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('twing_ad_settings_updated', handleUpdated);
    };
  }, [isTvBlocked]);

  const isPlacementEnabled = (() => {
    if (settings && !settings.isAdsEnabled) return false;
    if (!settings) return true;
    if (placement === 'below_banner') return settings.dashboardCardAdEnabled !== false;
    if (placement === 'above_services' || placement === 'footer') return settings.footerBannerAdEnabled !== false;
    if (placement === 'dashboard_bottom') {
      return settings.bannerAdEnabled !== false || settings.footerBannerAdEnabled !== false;
    }
    return settings.bannerAdEnabled !== false;
  })();

  const admobUnitId = (() => {
    if (settings?.admobTestMode) return GOOGLE_TEST_ADMOB_BANNER_UNIT_ID;
    if (placement === 'above_services' || placement === 'footer' || placement === 'dashboard_bottom') {
      return (settings?.admobFooterBannerUnitId || settings?.admobBannerUnitId || '').trim();
    }
    return (settings?.admobBannerUnitId || '').trim();
  })();

  const isAdMobReady =
    isPlayApp &&
    Boolean(settings?.isAdsEnabled) &&
    settings?.admobEnabled !== false &&
    isPlacementEnabled &&
    Boolean(admobUnitId) &&
    (Boolean(settings?.admobTestMode) || isValidAdMobUnitId(admobUnitId));

  // Optional Google AdMob native hook inside Android Play Store WebView only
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

  if (isTvBlocked || !isPlacementEnabled) {
    return null;
  }

  if (isAdMobReady) {
    const showAdMobVisualSlot = admobState.handledNatively || Boolean(settings?.admobTestMode);
    if (!showAdMobVisualSlot) {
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
        className={`w-full rounded-xl bg-white border border-[#d2e8de] shadow-2xs px-2 py-1.5 overflow-hidden ${className}`}
      >
        <div className="w-full h-[52px] rounded-lg border border-dashed border-sky-300 bg-sky-50 px-3 flex items-center justify-between gap-2 text-[11px] font-bold text-sky-800">
          <span>AdMob Native Banner</span>
          <span className="font-mono text-[10px] text-slate-500">{admobState.unitId || admobUnitId}</span>
        </div>
      </div>
    );
  }

  // Standard Web: ClipSave's safe Adsterra display banner network (isolated opaque sandbox)
  if (!netConfig?.adsEnabled || netConfig.adNetwork === 'none') {
    return null;
  }

  const useCompactWide = Boolean(netConfig.wideBannerHtml);
  const hasTop = Boolean(netConfig.topBannerHtml);
  if (!hasTop && !useCompactWide) {
    return null;
  }

  return (
    <div className={`w-full ${className}`} data-ad-network="adsterra" data-ad-placement={placement}>
      {/* Mobile slim banner (320x50) */}
      {hasTop && (
        <div className="sm:hidden">
          <SafeAdSlot
            slotKey="top"
            htmlSnippet={netConfig.topBannerHtml}
            slotLabel="Sponsored"
            minHeight={54}
            maxWidth={340}
            isStandalone={false}
            useUrlFrameOpaque
            renderMode="iframe"
          />
        </div>
      )}
      {/* Tablet/Desktop slim wide banner (468x60) */}
      {useCompactWide ? (
        <div className="hidden sm:block">
          <SafeAdSlot
            slotKey="wide"
            htmlSnippet={netConfig.wideBannerHtml}
            slotLabel="Sponsored"
            minHeight={64}
            maxWidth={490}
            isStandalone={false}
            useUrlFrameOpaque
            renderMode="iframe"
          />
        </div>
      ) : (
        hasTop && (
          <div className="hidden sm:block">
            <SafeAdSlot
              slotKey="top"
              htmlSnippet={netConfig.topBannerHtml}
              slotLabel="Sponsored"
              minHeight={54}
              maxWidth={340}
              isStandalone={false}
              useUrlFrameOpaque
              renderMode="iframe"
            />
          </div>
        )
      )}
    </div>
  );
};
