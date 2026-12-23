import React, { useEffect, useState } from 'react';
import { ArrowDownToLine, ExternalLink, Loader2, Save, ShieldAlert } from 'lucide-react';
import { getAuthToken } from '../../services/apiService';

interface DownloaderAdminSettings {
  siteName: string;
  taglineEn: string;
  taglineBn: string;
  adsEnabled: boolean;
  downloadInterstitialEnabled: boolean;
  adNetwork: 'adsterra' | 'monetag' | 'custom' | 'none';
  topBannerHtml: string;
  bottomBannerHtml: string;
  nativeBannerHtml: string;
  facebookEnabled: boolean;
  tiktokEnabled: boolean;
  instagramEnabled: boolean;
  youtubeEnabled: boolean;
  hasRapidApiKey: boolean;
  rapidApiKeyLast4: string;
  rapidApiHost: string;
  cobaltApiUrl: string;
}

interface DownloaderSettingsCardProps {
  onShowToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const DownloaderSettingsCard: React.FC<DownloaderSettingsCardProps> = ({ onShowToast }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rapidApiKeyInput, setRapidApiKeyInput] = useState('');
  const [settings, setSettings] = useState<DownloaderAdminSettings>({
    siteName: 'TwingHisabi',
    taglineEn: 'Free HD video downloader — fast, clean, and no watermark.',
    taglineBn: 'যেকোনো পাবলিক ভিডিও ও রিলস ডাউনলোড করুন একদম ফ্রি ও ওয়াটারমার্ক ছাড়া।',
    adsEnabled: true,
    downloadInterstitialEnabled: true,
    adNetwork: 'adsterra',
    topBannerHtml: '',
    bottomBannerHtml: '',
    nativeBannerHtml: '',
    facebookEnabled: true,
    tiktokEnabled: true,
    instagramEnabled: true,
    youtubeEnabled: false,
    hasRapidApiKey: false,
    rapidApiKeyLast4: '',
    rapidApiHost: '',
    cobaltApiUrl: '',
  });

  useEffect(() => {
    const token = getAuthToken();
    fetch('/api/admin/downloader-settings', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.settings) {
          setSettings((prev) => ({ ...prev, ...data.settings }));
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = getAuthToken();
      const payload: Record<string, any> = {
        ...settings,
      };
      if (rapidApiKeyInput.trim()) {
        payload.rapidApiKey = rapidApiKeyInput.trim();
      }
      const res = await fetch('/api/admin/downloader-settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onShowToast?.(data?.error || 'সেটিংস সেভ করা যায়নি', 'error');
        return;
      }
      if (data?.settings) {
        setSettings((prev) => ({ ...prev, ...data.settings }));
      }
      setRapidApiKeyInput('');
      onShowToast?.('TwingHisabi (twinghisabi.site/downloader) সেটিংস সফলভাবে সেভ হয়েছে!', 'success');
    } catch {
      onShowToast?.('নেটওয়ার্ক সমস্যা হয়েছে', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex items-center gap-2 text-xs text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>TwingHisabi ভিডিও ডাউনলোডার সেটিংস লোড হচ্ছে...</span>
      </div>
    );
  }

  return (
    <div className="bg-slate-900 border border-teal-700/40 rounded-2xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center shrink-0">
            <ArrowDownToLine className="w-5 h-5 text-teal-400" />
          </div>
          <div>
            <h3 className="text-sm font-black text-white">
              TwingHisabi ভিডিও ডাউনলোডার (twinghisabi.site/downloader)
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
              মূল ডোমেইন twinghisabi.site-এর পাবলিক ডাউনলোডার ও অ্যাড সেটিংস · এখানে শুধু Adsterra / Monetag ব্যানার চলে
            </p>
          </div>
        </div>
        <a
          href="/save"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
        >
          <span>প্রিভিউ দেখুন</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Warning banner about keeping safe banner ads only */}
      <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-amber-200 leading-relaxed">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>
          নিরাপত্তার জন্য <strong>Popunder বা Redirect</strong> অ্যাড কোড কখনো দেবেন না। শুধুমাত্র Adsterra / Monetag-এর <strong>Display Banner বা Native Banner</strong> কোড এখানে বসান—সব কোড নিরাপদ sandboxed ফ্রেমে চলে।
        </span>
      </div>

      {/* Ad Network & Toggle */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-bold text-slate-300 block mb-1.5">
            অ্যাড নেটওয়ার্ক (সাবডোমেনের জন্য)
          </label>
          <select
            value={settings.adNetwork}
            onChange={(e) =>
              setSettings((prev) => ({
                ...prev,
                adNetwork: e.target.value as DownloaderAdminSettings['adNetwork'],
              }))
            }
            className="w-full px-3.5 py-2.5 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs focus:outline-none focus:border-teal-500"
          >
            <option value="adsterra">Adsterra (Display / Native)</option>
            <option value="monetag">Monetag (Banner / MultiTag)</option>
            <option value="custom">Custom HTML Banner</option>
            <option value="none">None (অ্যাড বন্ধ)</option>
          </select>
        </div>

        <label className="flex items-center justify-between p-3 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
          <span className="text-xs font-bold text-slate-200">
            সাবডোমেন অ্যাড চালু রাখুন
          </span>
          <input
            type="checkbox"
            checked={settings.adsEnabled}
            onChange={(e) => setSettings((prev) => ({ ...prev, adsEnabled: e.target.checked }))}
            className="w-4 h-4 rounded accent-teal-500"
          />
        </label>
      </div>

      <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer">
        <div>
          <span className="text-xs font-bold text-slate-200 block">
            “সেভ করুন” ক্লিকে ৫ সেকেন্ডের Skip-able অ্যাড পপ-আপ
          </span>
          <span className="text-[11px] text-slate-400 block mt-0.5">
            অ্যাড আগে থেকে লোড থাকলেই শুধু দেখাবে; লোড না থাকলে সরাসরি ডাউনলোড শুরু হবে
          </span>
        </div>
        <input
          type="checkbox"
          checked={settings.downloadInterstitialEnabled}
          onChange={(e) =>
            setSettings((prev) => ({ ...prev, downloadInterstitialEnabled: e.target.checked }))
          }
          className="w-4 h-4 rounded accent-teal-500 shrink-0"
        />
      </label>

      {/* Banner HTML Snippets */}
      <div className="space-y-3">
        <div>
          <label className="text-xs font-bold text-slate-300 block mb-1.5">
            ব্যানার কোড ১ — সার্চ বক্সের নিচে (320×50 মোবাইল বা 728×90 ডেস্কটপ)
          </label>
          <textarea
            rows={3}
            value={settings.topBannerHtml}
            onChange={(e) => setSettings((prev) => ({ ...prev, topBannerHtml: e.target.value }))}
            placeholder="Adsterra / Monetag থেকে পাওয়া 320x50 বা 728x90 Banner কোড এখানে পেস্ট করুন..."
            className="w-full px-3.5 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:outline-none focus:border-teal-500"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-slate-300 block mb-1.5">
            ব্যানার কোড ২ — ডাউনলোড রেজাল্টের নিচে (Native Banner — সবচেয়ে ভালো আয়)
          </label>
          <textarea
            rows={3}
            value={settings.nativeBannerHtml}
            onChange={(e) => setSettings((prev) => ({ ...prev, nativeBannerHtml: e.target.value }))}
            placeholder="Adsterra Native Banner কোড এখানে পেস্ট করুন..."
            className="w-full px-3.5 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:outline-none focus:border-teal-500"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-slate-300 block mb-1.5">
            ব্যানার কোড ৩ — ফুটারের ঠিক উপরে (300×250 Rectangle Banner)
          </label>
          <textarea
            rows={3}
            value={settings.bottomBannerHtml}
            onChange={(e) => setSettings((prev) => ({ ...prev, bottomBannerHtml: e.target.value }))}
            placeholder="Adsterra / Monetag 300x250 Display Banner কোড এখানে পেস্ট করুন..."
            className="w-full px-3.5 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:outline-none focus:border-teal-500"
          />
        </div>
      </div>

      {/* Platform Toggles */}
      <div className="border-t border-slate-800 pt-4 space-y-2.5">
        <div className="text-xs font-bold text-slate-300">কোন কোন প্ল্যাটফর্ম চালু থাকবে</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { key: 'facebookEnabled' as const, label: 'Facebook' },
            { key: 'tiktokEnabled' as const, label: 'TikTok (No WM)' },
            { key: 'instagramEnabled' as const, label: 'Instagram' },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <span className="truncate">{item.label}</span>
              <input
                type="checkbox"
                checked={settings[item.key]}
                onChange={(e) => setSettings((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                className="w-4 h-4 rounded accent-teal-500 shrink-0"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Optional External API for 100% reliable FB/IG Extraction */}
      <div className="border-t border-slate-800 pt-4 space-y-3">
        <div>
          <div className="text-xs font-bold text-slate-300">
            ঐচ্ছিক: Facebook / Instagram নির্ভরযোগ্য API (TikTok এখন থেকেই ফ্রি চলে)
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Facebook ও Instagram অনেক সময় ডাইরেক্ট লিংক ব্লক করে; RapidAPI কী অথবা Cobalt API URL দিলে সবসময় ১০০% কাজ করবে।
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">
              RapidAPI Key {settings.hasRapidApiKey ? `(সংরক্ষিত: ****${settings.rapidApiKeyLast4})` : ''}
            </label>
            <input
              type="password"
              value={rapidApiKeyInput}
              onChange={(e) => setRapidApiKeyInput(e.target.value)}
              placeholder={settings.hasRapidApiKey ? 'পরিবর্তন করতে নতুন কী দিন' : 'ঐচ্ছিক RapidAPI Key'}
              className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:outline-none focus:border-teal-500"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">
              RapidAPI Host
            </label>
            <input
              type="text"
              value={settings.rapidApiHost}
              onChange={(e) => setSettings((prev) => ({ ...prev, rapidApiHost: e.target.value }))}
              placeholder="social-download-all-in-one.p.rapidapi.com"
              className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:outline-none focus:border-teal-500"
            />
          </div>
        </div>

        <div>
          <label className="text-[11px] font-bold text-slate-400 block mb-1">
            অথবা নিজের Cobalt API URL (HTTPS)
          </label>
          <input
            type="url"
            value={settings.cobaltApiUrl}
            onChange={(e) => setSettings((prev) => ({ ...prev, cobaltApiUrl: e.target.value }))}
            placeholder="https://your-cobalt-instance.example.com"
            className="w-full px-3 py-2 bg-slate-950 rounded-xl border border-slate-800 text-white text-xs font-mono focus:outline-none focus:border-teal-500"
          />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:bg-slate-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>ডাউনলোডার সেটিংস সেভ করুন</span>
        </button>
      </div>
    </div>
  );
};
