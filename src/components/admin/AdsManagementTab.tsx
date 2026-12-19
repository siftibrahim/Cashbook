import React, { useState, useEffect } from 'react';
import { SystemAdSettings } from '../../types/adminTypes';
import { adminApi } from '../../services/apiService';
import { DownloaderSettingsCard } from './DownloaderSettingsCard';
import {
  extractPubNumericId,
  isValidAdSensePublisherId,
  normalizeAdSensePublisherId,
} from '../../utils/googleAdsLoader';
import {
  extractAdMobPubNumericId,
  isPlayStoreAndroidAppRuntime,
  isValidAdMobAppId,
  isValidAdMobUnitId,
} from '../../utils/platformRuntime';
import {
  Megaphone,
  Save,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  ShieldCheck,
  Globe,
  Smartphone,
  Copy,
  Check,
  FileText,
  Sparkles,
  ExternalLink,
  FlaskConical,
} from 'lucide-react';

interface AdsManagementTabProps {
  onShowToast: (msg: string) => void;
}

const DEFAULT_AD_SETTINGS: SystemAdSettings = {
  isAdsEnabled: true,
  adProvider: 'hybrid',
  adsensePublisherId: 'ca-pub-1307182840858217',
  bannerAdSlotId: '',
  cardAdSlotId: '4378626379',
  footerAdSlotId: '6701537382',
  adFormat: 'horizontal',
  enableAutoAds: true,
  adTestMode: false,
  admobEnabled: true,
  admobAppId: '',
  admobBannerUnitId: '',
  admobFooterBannerUnitId: '',
  admobInterstitialUnitId: '',
  admobTestMode: false,
  bannerAdEnabled: false,
  dashboardCardAdEnabled: true,
  footerBannerAdEnabled: true,
  updatedAt: Date.now(),
};

export const AdsManagementTab: React.FC<AdsManagementTabProps> = ({ onShowToast }) => {
  const [settings, setSettings] = useState<SystemAdSettings>(DEFAULT_AD_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedAdsTxt, setCopiedAdsTxt] = useState(false);

  const detectedPlayStoreRuntime = isPlayStoreAndroidAppRuntime();

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoading(true);
    try {
      const data = await adminApi.getAdSettings();
      if (data) {
        const provider =
          data.adProvider === 'admob' || data.adProvider === 'google_adsense'
            ? data.adProvider
            : 'hybrid';
        setSettings({
          ...DEFAULT_AD_SETTINGS,
          ...data,
          adProvider: provider,
          admobEnabled: data.admobEnabled !== false,
          admobTestMode: Boolean(data.admobTestMode),
        });
      }
    } catch (err: any) {
      console.warn('Failed to load Google Ad settings:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const normalizedPubId = normalizeAdSensePublisherId(settings.adsensePublisherId);
  const isPubIdValid = !settings.adsensePublisherId?.trim() || isValidAdSensePublisherId(normalizedPubId);
  const isAdMobAppValid = isValidAdMobAppId(settings.admobAppId);
  const isAdMobBannerValid = isValidAdMobUnitId(settings.admobBannerUnitId);
  const isAdMobFooterValid = isValidAdMobUnitId(settings.admobFooterBannerUnitId);
  const isAdMobInterstitialValid = isValidAdMobUnitId(settings.admobInterstitialUnitId);

  const pubNumericId = extractPubNumericId(normalizedPubId);
  const admobPubNumericId = extractAdMobPubNumericId(settings.admobAppId, settings.admobBannerUnitId);

  const adsTxtLines: string[] = [];
  if (pubNumericId) {
    adsTxtLines.push(`google.com, ${pubNumericId}, DIRECT, f08c47fec0942fa0`);
  }
  if (admobPubNumericId && admobPubNumericId !== pubNumericId) {
    adsTxtLines.push(`google.com, ${admobPubNumericId}, DIRECT, f08c47fec0942fa0`);
  }
  const adsTxtContent =
    adsTxtLines.length > 0
      ? adsTxtLines.join('\n')
      : 'google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0';

  const handleSave = async () => {
    const cleanPubId = normalizeAdSensePublisherId(settings.adsensePublisherId);
    const needsAdSense = settings.isAdsEnabled && settings.adProvider !== 'admob';

    if (needsAdSense && !isValidAdSensePublisherId(cleanPubId)) {
      onShowToast('❌ সঠিক Google AdSense Publisher ID লিখুন (যেমন: ca-pub-1234567890123456)');
      return;
    }

    if (!isAdMobAppValid) {
      onShowToast('❌ সঠিক AdMob App ID দিন (যেমন: ca-app-pub-1234567890123456~1234567890)');
      return;
    }

    if (!isAdMobBannerValid || !isAdMobFooterValid || !isAdMobInterstitialValid) {
      onShowToast('❌ সঠিক AdMob Ad Unit ID দিন (যেমন: ca-app-pub-1234567890123456/1234567890)');
      return;
    }

    setIsSaving(true);
    try {
      const payload: SystemAdSettings = {
        ...settings,
        adProvider: settings.adProvider || 'hybrid',
        adsensePublisherId: cleanPubId,
        bannerAdSlotId: (settings.bannerAdSlotId || '').trim(),
        cardAdSlotId: (settings.cardAdSlotId || '').trim(),
        footerAdSlotId: (settings.footerAdSlotId || '').trim(),
        admobEnabled: settings.admobEnabled !== false,
        admobAppId: (settings.admobAppId || '').trim(),
        admobBannerUnitId: (settings.admobBannerUnitId || '').trim(),
        admobFooterBannerUnitId: (settings.admobFooterBannerUnitId || '').trim(),
        admobInterstitialUnitId: (settings.admobInterstitialUnitId || '').trim(),
        admobTestMode: Boolean(settings.admobTestMode),
        updatedAt: Date.now(),
      };
      await adminApi.saveAdSettings(payload);
      setSettings(payload);

      try {
        window.dispatchEvent(new CustomEvent('twing_ad_settings_updated', { detail: payload }));
      } catch {}

      onShowToast('✅ Google AdSense ও AdMob সেটিংস ক্লাউডে সংরক্ষিত হয়েছে!');
    } catch (err: any) {
      onShowToast(`❌ সেভ ব্যর্থ হয়েছে: ${err.message || 'সার্ভার ত্রুটি'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyAdsTxt = () => {
    try {
      navigator.clipboard.writeText(adsTxtContent);
      setCopiedAdsTxt(true);
      onShowToast('📋 ads.txt ও app-ads.txt লাইন কপি করা হয়েছে!');
      setTimeout(() => setCopiedAdsTxt(false), 2000);
    } catch {}
  };

  if (isLoading) {
    return (
      <div className="p-10 text-center text-slate-400 text-xs font-bold">
        গুগল অ্যাডস ও অ্যাডমব সেটিংস লোড হচ্ছে...
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center text-amber-400 shrink-0">
            <Megaphone className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-white">
              Google AdSense ও AdMob কন্ট্রোল প্যানেল
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              ক্রোম ও ওয়েব ব্রাউজারে Google AdSense · Google Play Store অ্যাপে Google AdMob (একই প্লেসমেন্টে স্বয়ংক্রিয় সুইচ)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="w-full md:w-auto px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {isSaving ? (
            <>
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>সংরক্ষণ হচ্ছে...</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>সেটিংস সংরক্ষণ করুন</span>
            </>
          )}
        </button>
      </div>

      {/* Production Test Mode Alert */}
      {settings.isAdsEnabled && (Boolean(settings.adTestMode) || Boolean(settings.admobTestMode)) && (
        <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-xs sm:text-sm font-black text-amber-200">
                সতর্কতা: বর্তমানে টেস্ট মোড (Test Mode) চালু রয়েছে!
              </h3>
              <p className="text-[11px] text-amber-100/80 mt-0.5">
                {settings.adTestMode && settings.admobTestMode
                  ? 'AdSense এবং AdMob উভয় Test Mode চালু থাকায় লাইভ অ্যাড থেকে আয় হবে না।'
                  : settings.adTestMode
                  ? 'AdSense Test Mode চালু থাকায় ক্রোম ব্রাউজারে শুধুমাত্র টেস্ট অ্যাড দেখাবে (আয় হবে না)।'
                  : 'AdMob Test Mode চালু থাকায় Play Store অ্যাপে শুধুমাত্র টেস্ট অ্যাড দেখাবে।'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setSettings((prev) => ({
                ...prev,
                adTestMode: false,
                admobTestMode: false,
              }))
            }
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs cursor-pointer shrink-0 whitespace-nowrap"
          >
            লাইভ মোডে সুইচ করুন
          </button>
        </div>
      )}

      {/* Master Switch & Platform Delivery Mode */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border ${
                settings.isAdsEnabled
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
              }`}
            >
              {settings.isAdsEnabled ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertTriangle className="w-6 h-6" />
              )}
            </div>

            <div>
              <h3 className="text-sm sm:text-base font-black text-white">
                মাস্টার বিজ্ঞাপন সুইচ · {settings.isAdsEnabled ? 'চালু (Active)' : 'বন্ধ (Paused)'}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                বর্তমান ডিভাইস মোড: {detectedPlayStoreRuntime ? 'Google Play Store / Android App (AdMob)' : 'Web Browser / Chrome (AdSense)'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettings((prev) => ({ ...prev, isAdsEnabled: !prev.isAdsEnabled }))}
            className={`w-full md:w-auto px-5 py-2.5 rounded-xl font-bold text-xs transition cursor-pointer whitespace-nowrap shrink-0 ${
              settings.isAdsEnabled
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {settings.isAdsEnabled ? 'বিজ্ঞাপন বন্ধ করুন' : 'বিজ্ঞাপন চালু করুন'}
          </button>
        </div>

        {/* Interactive Mode Switcher */}
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="text-xs font-bold text-slate-300">অ্যাড ডেলিভারি মোড নির্বাচন করুন</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              {
                id: 'hybrid' as const,
                title: 'হাইব্রিড (প্রস্তাবিত)',
                desc: 'ক্রোম/ওয়েবে AdSense · প্লে-স্টোরে AdMob',
              },
              {
                id: 'google_adsense' as const,
                title: 'শুধু Google AdSense',
                desc: 'সকল ব্রাউজারে AdSense দেখাবে',
              },
              {
                id: 'admob' as const,
                title: 'শুধু Google AdMob',
                desc: 'অ্যাপ মোডে AdMob দেখাবে',
              },
            ].map((opt) => {
              const active = settings.adProvider === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSettings((prev) => ({ ...prev, adProvider: opt.id }))}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                    active
                      ? 'bg-emerald-600/20 border-emerald-500 text-white'
                      : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.title}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dual Platform Credentials Grid: Web (AdSense) + Play Store (AdMob) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Google AdSense Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-400" />
              <span>Google AdSense · ক্রোম ও ওয়েব ব্রাউজার</span>
            </h3>
            <span className="text-[11px] font-semibold text-slate-400">Web / Chrome</span>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-300 block mb-1.5">
              AdSense Publisher ID (ca-pub-xxxxxxxxxxxxxxxx)
            </label>
            <input
              type="text"
              value={settings.adsensePublisherId || ''}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, adsensePublisherId: e.target.value }))
              }
              placeholder="ca-pub-1234567890123456"
              className={`w-full px-3.5 py-2.5 bg-slate-950 rounded-xl border text-white text-xs font-mono focus:outline-none ${
                isPubIdValid
                  ? 'border-slate-800 focus:border-emerald-500'
                  : 'border-rose-500 focus:border-rose-400'
              }`}
            />
            {!isPubIdValid && (
              <p className="text-[11px] text-rose-400 mt-1 font-semibold">
                সঠিক ফরম্যাট: ca-pub- এবং ১৬ সংখ্যার আইডি
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1.5">
                AdSense Banner Slot 1 (ব্যানারের নিচে)
              </label>
              <input
                type="text"
                value={settings.cardAdSlotId || ''}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, cardAdSlotId: e.target.value }))
                }
                placeholder="4378626379"
                className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1.5">
                AdSense Banner Slot 2 (সেবার উপরে)
              </label>
              <input
                type="text"
                value={settings.footerAdSlotId || ''}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, footerAdSlotId: e.target.value }))
                }
                placeholder="6701537382"
                className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1.5">Ad Format</label>
              <select
                value={settings.adFormat || 'horizontal'}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    adFormat: e.target.value as 'auto' | 'horizontal' | 'rectangle',
                  }))
                }
                className="w-full px-3.5 py-2.5 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-bold focus:border-emerald-500 focus:outline-none"
              >
                <option value="horizontal">হরিজন্টাল ব্যানার (কমপ্যাক্ট সাইজ - প্রস্তাবিত)</option>
                <option value="auto">কম্প্যাক্ট রেসপন্সিভ ব্যানার</option>
                <option value="rectangle">লিডারবোর্ড ব্যানার (৯০px উচ্চতা)</option>
              </select>
            </div>

            <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer self-end">
              <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                Auto Ads সক্রিয়
              </span>
              <input
                type="checkbox"
                checked={settings.enableAutoAds !== false}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, enableAutoAds: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-emerald-500"
              />
            </label>
          </div>

          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
            <div className="pr-3">
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5" />
                AdSense Test Mode (data-adtest=&quot;on&quot;)
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                ডেভেলপমেন্ট ও টেস্টিংয়ের সময় চালু রাখলে ইনভ্যালিড ক্লিক হবে না
              </p>
            </div>
            <input
              type="checkbox"
              checked={Boolean(settings.adTestMode)}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, adTestMode: e.target.checked }))
              }
              className="w-4 h-4 rounded accent-amber-500 shrink-0"
            />
          </label>
        </div>

        {/* 2. Google AdMob Card */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-sky-400" />
              <span>Google AdMob · Google Play Store অ্যাপ</span>
            </h3>
            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-300">
              <span>সক্রিয়</span>
              <input
                type="checkbox"
                checked={settings.admobEnabled !== false}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, admobEnabled: e.target.checked }))
                }
                className="w-4 h-4 rounded accent-sky-500"
              />
            </label>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-300 block mb-1.5">
              AdMob App ID (ca-app-pub-xxxxxxxxxxxxxxxx~xxxxxxxxxx)
            </label>
            <input
              type="text"
              value={settings.admobAppId || ''}
              onChange={(e) => setSettings((prev) => ({ ...prev, admobAppId: e.target.value }))}
              placeholder="ca-app-pub-1234567890123456~1234567890"
              className={`w-full px-3.5 py-2.5 bg-slate-950 rounded-xl border text-white text-xs font-mono focus:outline-none ${
                isAdMobAppValid
                  ? 'border-slate-800 focus:border-sky-500'
                  : 'border-rose-500 focus:border-rose-400'
              }`}
            />
            {!isAdMobAppValid && (
              <p className="text-[11px] text-rose-400 mt-1 font-semibold">
                সঠিক ফরম্যাট: ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1.5">
                AdMob Banner ID 1 (ব্যানারের নিচে)
              </label>
              <input
                type="text"
                value={settings.admobBannerUnitId || ''}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, admobBannerUnitId: e.target.value }))
                }
                placeholder="ca-app-pub-1234.../1111..."
                className={`w-full px-3 py-2 bg-slate-950 rounded-xl border text-white text-xs font-mono focus:outline-none ${
                  isAdMobBannerValid
                    ? 'border-slate-800 focus:border-sky-500'
                    : 'border-rose-500 focus:border-rose-400'
                }`}
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1.5">
                AdMob Banner ID 2 (সেবার উপরে)
              </label>
              <input
                type="text"
                value={settings.admobFooterBannerUnitId || ''}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, admobFooterBannerUnitId: e.target.value }))
                }
                placeholder="খালি রাখলে ID 1 ব্যবহৃত হবে"
                className={`w-full px-3 py-2 bg-slate-950 rounded-xl border text-white text-xs font-mono focus:outline-none ${
                  isAdMobFooterValid
                    ? 'border-slate-800 focus:border-sky-500'
                    : 'border-rose-500 focus:border-rose-400'
                }`}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-300 block mb-1.5">
              AdMob Interstitial Ad Unit ID (ঐচ্ছিক ফুল-স্ক্রিন অ্যাড)
            </label>
            <input
              type="text"
              value={settings.admobInterstitialUnitId || ''}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, admobInterstitialUnitId: e.target.value }))
              }
              placeholder="ca-app-pub-1234567890123456/2222222222"
              className={`w-full px-3.5 py-2 bg-slate-950 rounded-xl border text-white text-xs font-mono focus:outline-none ${
                isAdMobInterstitialValid
                  ? 'border-slate-800 focus:border-sky-500'
                  : 'border-rose-500 focus:border-rose-400'
              }`}
            />
          </div>

          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
            <div className="pr-3">
              <span className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5" />
                AdMob Test Mode (গুগল টেস্ট ইউনিট)
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Play Store রিলিজের আগে পরীক্ষার সময় Google-এর অফিশিয়াল টেস্ট অ্যাড ইউনিট ব্যবহার করবে
              </p>
            </div>
            <input
              type="checkbox"
              checked={Boolean(settings.admobTestMode)}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, admobTestMode: e.target.checked }))
              }
              className="w-4 h-4 rounded accent-sky-500 shrink-0"
            />
          </label>
        </div>
      </div>

      {/* Placement Visibility Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-400" />
            <span>ড্যাশবোর্ড অ্যাড প্লেসমেন্ট (AdSense ও AdMob উভয় জায়গাতেই একসাথে কাজ করবে)</span>
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-slate-200">
                ১) ড্যাশবোর্ড ব্যানারের নিচে (স্লিম ব্যানার)
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                ক্রোমে AdSense Slot 1 এবং প্লে-স্টোর অ্যাপে AdMob Banner 1 দেখাবে
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  dashboardCardAdEnabled: !prev.dashboardCardAdEnabled,
                }))
              }
              className={`w-12 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                settings.dashboardCardAdEnabled ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.dashboardCardAdEnabled ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-bold text-slate-200">
                ২) প্রয়োজনীয় সেবার উপরে (স্লিম ব্যানার)
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                ক্রোমে AdSense Slot 2 এবং প্লে-স্টোর অ্যাপে AdMob Banner 2 দেখাবে
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  footerBannerAdEnabled: !prev.footerBannerAdEnabled,
                }))
              }
              className={`w-12 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                settings.footerBannerAdEnabled ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.footerBannerAdEnabled ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Live /ads.txt & /app-ads.txt Verification Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span>স্বয়ংক্রিয় /ads.txt ও /app-ads.txt ভেরিফিকেশন</span>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </h3>
              <p className="text-[11px] text-slate-400">
                সেভ করলে আপনার ডোমেইনের <code className="text-emerald-300">/ads.txt</code> (AdSense) এবং <code className="text-sky-300">/app-ads.txt</code> (Play Store AdMob) অটোমেটিক আপডেট হবে
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyAdsTxt}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedAdsTxt ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAdsTxt ? 'কপি হয়েছে' : 'কপি করুন'}</span>
            </button>
            <a
              href="/ads.txt"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <span>/ads.txt</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="/app-ads.txt"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <span>/app-ads.txt</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <pre className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-emerald-300 text-xs font-mono overflow-x-auto tabular-nums">
          {adsTxtContent}
        </pre>
      </div>

      {/* Standalone Subdomain Downloader (save.twinghisabi.site) — Adsterra / Monetag */}
      <DownloaderSettingsCard onShowToast={onShowToast} />
    </div>
  );
};
