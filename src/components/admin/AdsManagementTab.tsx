import React, { useState, useEffect } from 'react';
import { SystemAdSettings } from '../../types/adminTypes';
import { adminApi } from '../../services/apiService';
import {
  extractPubNumericId,
  isValidAdSensePublisherId,
  normalizeAdSensePublisherId,
} from '../../utils/googleAdsLoader';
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
  adProvider: 'google_adsense',
  adsensePublisherId: 'ca-pub-1640120163217778',
  bannerAdSlotId: '',
  cardAdSlotId: '',
  footerAdSlotId: '',
  adFormat: 'auto',
  enableAutoAds: true,
  adTestMode: false,
  admobAppId: '',
  admobBannerUnitId: '',
  admobInterstitialUnitId: '',
  bannerAdEnabled: true,
  dashboardCardAdEnabled: true,
  footerBannerAdEnabled: true,
  updatedAt: Date.now(),
};

export const AdsManagementTab: React.FC<AdsManagementTabProps> = ({ onShowToast }) => {
  const [settings, setSettings] = useState<SystemAdSettings>(DEFAULT_AD_SETTINGS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedAdsTxt, setCopiedAdsTxt] = useState(false);
  const [showAdmobSection, setShowAdmobSection] = useState(false);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    setIsLoading(true);
    try {
      const data = await adminApi.getAdSettings();
      if (data) {
        setSettings({
          ...DEFAULT_AD_SETTINGS,
          ...data,
          adProvider: data.adProvider === 'admob' ? 'admob' : 'google_adsense',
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
  const pubNumericId = extractPubNumericId(normalizedPubId);
  const adsTxtContent = pubNumericId
    ? `google.com, ${pubNumericId}, DIRECT, f08c47fec0942fa0`
    : 'google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0';

  const handleSave = async () => {
    const cleanPubId = normalizeAdSensePublisherId(settings.adsensePublisherId);

    if (settings.isAdsEnabled && !isValidAdSensePublisherId(cleanPubId)) {
      onShowToast('❌ সঠিক Google AdSense Publisher ID লিখুন (যেমন: ca-pub-1234567890123456)');
      return;
    }

    setIsSaving(true);
    try {
      const payload: SystemAdSettings = {
        ...settings,
        adProvider: 'google_adsense',
        adsensePublisherId: cleanPubId,
        bannerAdSlotId: (settings.bannerAdSlotId || '').trim(),
        cardAdSlotId: (settings.cardAdSlotId || '').trim(),
        footerAdSlotId: (settings.footerAdSlotId || '').trim(),
        updatedAt: Date.now(),
      };
      await adminApi.saveAdSettings(payload);
      setSettings(payload);

      try {
        window.dispatchEvent(new CustomEvent('twing_ad_settings_updated', { detail: payload }));
      } catch {}

      onShowToast('✅ গুগল অ্যাডস (Google AdSense) সেটিংস ক্লাউডে সংরক্ষিত হয়েছে!');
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
      onShowToast('📋 ads.txt লাইন কপি করা হয়েছে!');
      setTimeout(() => setCopiedAdsTxt(false), 2000);
    } catch {}
  };

  if (isLoading) {
    return (
      <div className="p-10 text-center text-slate-400 text-xs font-bold">
        গুগল অ্যাডস সেটিংস লোড হচ্ছে...
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="p-5 rounded-3xl bg-gradient-to-r from-[#0F172A] via-[#131E36] to-[#0F172A] border border-slate-800 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 via-emerald-500 to-amber-500 p-0.5 shadow-lg flex items-center justify-center text-white shrink-0">
            <div className="w-full h-full bg-slate-950/85 rounded-[14px] flex items-center justify-center">
              <Megaphone className="w-6 h-6 text-amber-400" />
            </div>
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2 flex-wrap">
              <span>Google Ads (AdSense) কন্ট্রোল প্যানেল</span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[11px] font-bold border border-emerald-500/30">
                Google Ads Only
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              অ্যাপে শুধুমাত্র অফিশিয়াল Google AdSense বিজ্ঞাপন চলবে — Publisher ID, Ad Slot ও /ads.txt এখান থেকে সেট করুন
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="w-full md:w-auto px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-black text-xs shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 cursor-pointer transition active:scale-95 disabled:opacity-50 shrink-0"
        >
          {isSaving ? (
            <>
              <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              <span>সংরক্ষণ হচ্ছে...</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>গুগল অ্যাড সেটিংস সেভ করুন</span>
            </>
          )}
        </button>
      </div>

      {/* Master Google Ads Switch */}
      <div
        className={`p-5 rounded-3xl border transition-all duration-300 shadow-xl ${
          settings.isAdsEnabled
            ? 'bg-gradient-to-r from-emerald-950/40 via-slate-900 to-slate-900 border-emerald-500/40'
            : 'bg-gradient-to-r from-rose-950/40 via-slate-900 to-slate-900 border-rose-500/40'
        }`}
      >
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-lg ${
                settings.isAdsEnabled
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
              }`}
            >
              {settings.isAdsEnabled ? (
                <CheckCircle2 className="w-7 h-7" />
              ) : (
                <AlertTriangle className="w-7 h-7" />
              )}
            </div>

            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-base font-black text-white">
                  মাস্টার গুগল অ্যাডস সুইচ
                </h3>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-black tracking-wide border ${
                    settings.isAdsEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                      : 'bg-rose-500/20 text-rose-300 border-rose-500/30'
                  }`}
                >
                  {settings.isAdsEnabled ? '🟢 Google Ads চালু (ON)' : '🔴 Google Ads বন্ধ (OFF)'}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1.5 leading-relaxed max-w-2xl">
                {settings.isAdsEnabled
                  ? 'চালু আছে: নির্ধারিত AdSense Publisher ID এবং Slot ID অনুযায়ী অ্যাপে গুগল অ্যাডস প্রদর্শিত হবে।'
                  : 'বন্ধ আছে: কোনো বিজ্ঞাপন লোড হবে না। আপনার AdSense ca-pub আইডি ও স্লট বসিয়ে এটি চালু করুন।'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSettings((prev) => ({ ...prev, isAdsEnabled: !prev.isAdsEnabled }))}
            className={`w-full md:w-auto px-6 py-3 rounded-2xl font-black text-xs transition-all cursor-pointer shadow-lg active:scale-95 ${
              settings.isAdsEnabled
                ? 'bg-rose-600/90 hover:bg-rose-500 text-white border border-rose-400/30'
                : 'bg-emerald-600/90 hover:bg-emerald-500 text-white border border-emerald-400/30'
            }`}
          >
            {settings.isAdsEnabled ? 'বিজ্ঞাপন বন্ধ করুন (Turn OFF)' : 'বিজ্ঞাপন চালু করুন (Turn ON)'}
          </button>
        </div>
      </div>

      {/* Main Grid: Credentials & Placement Switches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Google AdSense Credentials Card */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-400" />
              <span>Google AdSense অ্যাকাউন্ট তথ্য</span>
            </h3>
            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30">
              Web / PWA Ready
            </span>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-300 block mb-1.5">
              AdSense Publisher ID (ca-pub-xxxxxxxxxxxxxxxx) *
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
                  ? 'border-slate-800 focus:border-blue-500'
                  : 'border-rose-500 focus:border-rose-400'
              }`}
            />
            {!isPubIdValid && (
              <p className="text-[11px] text-rose-400 mt-1 font-semibold">
                সঠিক ফরম্যাট: ca-pub- এবং ১৬ সংখ্যার আইডি (যেমন: ca-pub-1234567890123456)
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-300 block mb-1.5">
                Ad Format (সাইজ ও ধরন)
              </label>
              <select
                value={settings.adFormat || 'auto'}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    adFormat: e.target.value as 'auto' | 'horizontal' | 'rectangle',
                  }))
                }
                className="w-full px-3.5 py-2.5 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-bold focus:border-blue-500 focus:outline-none"
              >
                <option value="auto">Auto Responsive (প্রস্তাবিত)</option>
                <option value="horizontal">Horizontal Banner</option>
                <option value="rectangle">Rectangle Card</option>
              </select>
            </div>

            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
                <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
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
          </div>

          <label className="flex items-center justify-between p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 cursor-pointer">
            <div className="pr-3">
              <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5" />
                Test Mode (data-adtest=&quot;on&quot;)
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                লোকাল বা টেস্টিংয়ের সময় চালু রাখুন যাতে আপনার AdSense অ্যাকাউন্টে ইনভ্যালিড ক্লিক না পড়ে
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

        {/* Placement Toggles + Dedicated Slot IDs */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-amber-400" />
              <span>বিজ্ঞাপনের প্লেসমেন্ট ও Ad Slot ID</span>
            </h3>
            <span className="text-[11px] text-slate-400">প্রতি জায়গার আলাদা স্লট</span>
          </div>

          {/* 1. Dashboard Card Slot */}
          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-black text-slate-200">
                  ১) ড্যাশবোর্ড রেস্পন্সিভ অ্যাড কার্ড
                </h4>
                <p className="text-[11px] text-slate-400">ড্যাশবোর্ডের সারসংক্ষেপের নিচে দেখাবে</p>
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
            <input
              type="text"
              value={settings.cardAdSlotId || ''}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, cardAdSlotId: e.target.value }))
              }
              placeholder="Card Ad Slot ID (যেমন: 1234567890)"
              className="w-full px-3 py-2 bg-slate-900 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* 2. Top Banner Slot */}
          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-black text-slate-200">
                  ২) টপ হেডার ব্যানার বিজ্ঞাপন
                </h4>
                <p className="text-[11px] text-slate-400">উপরের ন্যাভবারের ঠিক নিচে দেখাবে</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    bannerAdEnabled: !prev.bannerAdEnabled,
                  }))
                }
                className={`w-12 h-6 rounded-full transition-colors cursor-pointer shrink-0 ${
                  settings.bannerAdEnabled ? 'bg-emerald-500' : 'bg-slate-700'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                    settings.bannerAdEnabled ? 'translate-x-7' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            <input
              type="text"
              value={settings.bannerAdSlotId || ''}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, bannerAdSlotId: e.target.value }))
              }
              placeholder="Top Banner Slot ID (যেমন: 2345678901)"
              className="w-full px-3 py-2 bg-slate-900 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {/* 3. Footer Banner Slot */}
          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-black text-slate-200">
                  ৩) ফুটার বটম ব্যানার বিজ্ঞাপন
                </h4>
                <p className="text-[11px] text-slate-400">নিচের বটম নেভিগেশনের উপরে দেখাবে</p>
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
            <input
              type="text"
              value={settings.footerAdSlotId || ''}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, footerAdSlotId: e.target.value }))
              }
              placeholder="Footer Banner Slot ID (যেমন: 3456789012)"
              className="w-full px-3 py-2 bg-slate-900 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Live /ads.txt Verification Card */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span>স্বয়ংক্রিয় /ads.txt ভেরিফিকেশন</span>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </h3>
              <p className="text-[11px] text-slate-400">
                সেটিংস সেভ করার সাথে সাথে সার্ভার আপনার ডোমেইনের <code className="text-emerald-300">/ads.txt</code> রুটে এই লাইনটি অটোমেটিক লাইভ করে দেবে
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyAdsTxt}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedAdsTxt ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAdsTxt ? 'কপি হয়েছে' : 'কপি করুন'}</span>
            </button>
            <a
              href="/ads.txt"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 text-xs font-bold flex items-center gap-1"
            >
              <span>/ads.txt দেখুন</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <pre className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800 text-emerald-300 text-xs font-mono overflow-x-auto">
          {adsTxtContent}
        </pre>
      </div>

      {/* Optional Mobile AdMob Credentials (Collapsible) */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-5 shadow-xl space-y-3">
        <button
          type="button"
          onClick={() => setShowAdmobSection((v) => !v)}
          className="w-full flex items-center justify-between text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-4 h-4 text-slate-400" />
            <div>
              <h3 className="text-xs font-black text-slate-200">
                Android AdMob আইডি (ঐচ্ছিক — শুধুমাত্র APK / মোবাইল অ্যাপের জন্য)
              </h3>
              <p className="text-[11px] text-slate-400">
                ওয়েব ও ব্রাউজারে Google AdSense চলবে; নেটিভ মোবাইল অ্যাপে ব্যবহারের জন্য চাইলে AdMob আইডি সংরক্ষণ করতে পারেন
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-indigo-400">
            {showAdmobSection ? 'লুকান ▲' : 'দেখুন ▼'}
          </span>
        </button>

        {showAdmobSection && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-800">
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">AdMob App ID:</label>
              <input
                type="text"
                value={settings.admobAppId || ''}
                onChange={(e) => setSettings((prev) => ({ ...prev, admobAppId: e.target.value }))}
                placeholder="ca-app-pub-xxxxxxxxxxxxxxxx~xxxxxxxxxx"
                className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">AdMob Banner Unit ID:</label>
              <input
                type="text"
                value={settings.admobBannerUnitId || ''}
                onChange={(e) => setSettings((prev) => ({ ...prev, admobBannerUnitId: e.target.value }))}
                placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/xxxxxxxxxx"
                className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-300 block mb-1">AdMob Interstitial ID:</label>
              <input
                type="text"
                value={settings.admobInterstitialUnitId || ''}
                onChange={(e) => setSettings((prev) => ({ ...prev, admobInterstitialUnitId: e.target.value }))}
                placeholder="ca-app-pub-xxxxxxxxxxxxxxxx/xxxxxxxxxx"
                className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
