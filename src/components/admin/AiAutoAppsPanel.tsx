import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Play,
  Power,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { StoreAppPlatform } from '../../types/adminTypes';

interface AiAppsLogEntry {
  at: number;
  generated: number;
  iconsFound: number;
  status: 'ok' | 'partial' | 'error' | 'missing_api_key';
  message: string;
  names: string[];
}

interface AiAppsConfigState {
  enabled: boolean;
  dailyCount: number;
  autoPublish: boolean;
  fetchIcons: boolean;
  platforms: StoreAppPlatform[];
  categories: string[];
  scheduleMode: 'spread' | 'batch';
  lastRunAt: number;
  lastRunDateBd: string;
  todayGeneratedCount: number;
  todayByPlatform: Record<string, number>;
  lastVersionCheckAt?: number;
  totalVersionUpdates?: number;
  lastStatus: 'idle' | 'ok' | 'partial' | 'error' | 'missing_api_key';
  lastMessage: string;
  recentLogs: AiAppsLogEntry[];
}

interface AiAutoAppsPanelProps {
  availableCategories: string[];
  getAuthHeaders: () => Record<string, string>;
  onShowToast: (msg: string) => void;
  onAppsGenerated: () => void;
}

const PLATFORM_OPTIONS: Array<{ value: StoreAppPlatform; label: string }> = [
  { value: 'android', label: 'Android' },
  { value: 'windows', label: 'Windows' },
  { value: 'mac', label: 'macOS' },
  { value: 'linux', label: 'Linux' },
  { value: 'web', label: 'Web App' },
];

export const AiAutoAppsPanel: React.FC<AiAutoAppsPanelProps> = ({
  availableCategories,
  getAuthHeaders,
  onShowToast,
  onAppsGenerated,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [geminiReady, setGeminiReady] = useState(true);
  const [expanded, setExpanded] = useState(true);
  const [config, setConfig] = useState<AiAppsConfigState>({
    enabled: false,
    dailyCount: 5,
    autoPublish: true,
    fetchIcons: true,
    platforms: ['android', 'windows', 'mac', 'linux', 'web'],
    categories: availableCategories,
    scheduleMode: 'spread',
    lastRunAt: 0,
    lastRunDateBd: '',
    todayGeneratedCount: 0,
    todayByPlatform: {},
    lastVersionCheckAt: 0,
    totalVersionUpdates: 0,
    lastStatus: 'idle',
    lastMessage: '',
    recentLogs: [],
  });

  const [topicHint, setTopicHint] = useState('');
  const [manualPlatform, setManualPlatform] = useState<'all' | StoreAppPlatform>('all');
  const [manualCategory, setManualCategory] = useState('all');
  const [manualCount, setManualCount] = useState(2);
  const [lastBatchResult, setLastBatchResult] = useState<{
    message: string;
    apps: Array<{
      id: string;
      slug: string;
      name: string;
      platform: StoreAppPlatform;
      category: string;
      downloadUrl: string;
      linkSource: string;
      hasIcon: boolean;
      storeUrl: string;
    }>;
  } | null>(null);
  const [lastUpdateResult, setLastUpdateResult] = useState<{
    message: string;
    updates: Array<{
      id: string;
      name: string;
      platform: StoreAppPlatform;
      oldVersion: string;
      newVersion: string;
      downloadUrl: string;
      source: 'github' | 'ai_search';
    }>;
  } | null>(null);

  const authHeadersRef = useRef(getAuthHeaders);
  authHeadersRef.current = getAuthHeaders;
  const hasLoadedOnceRef = useRef(false);

  const loadConfig = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const res = await fetch('/api/admin/apps/ai-config', { headers: authHeadersRef.current() });
      const data = await res.json();
      if (res.ok && data.config) {
        setConfig(data.config);
        setGeminiReady(Boolean(data.geminiKeyConfigured));
      }
    } catch {
      // silent
    } finally {
      hasLoadedOnceRef.current = true;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSave = async (overridePatch?: Partial<AiAppsConfigState>) => {
    setSaving(true);
    try {
      const payload = { ...config, ...(overridePatch || {}) };
      const res = await fetch('/api/admin/apps/ai-config', {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          enabled: payload.enabled,
          dailyCount: payload.dailyCount,
          autoPublish: payload.autoPublish,
          fetchIcons: payload.fetchIcons,
          platforms: payload.platforms,
          scheduleMode: payload.scheduleMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'সংরক্ষণ করা যায়নি।');
      setConfig(data.config);
      setGeminiReady(Boolean(data.geminiKeyConfigured));
      onShowToast(data.message || '✅ AI অটো-অ্যাপ সেটিংস সেভ হয়েছে!');
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'সেটিংস সেভ করতে সমস্যা হয়েছে।'}`);
    } finally {
      setSaving(false);
    }
  };

  const togglePlatform = (plat: StoreAppPlatform) => {
    setConfig((prev) => {
      const exists = prev.platforms.includes(plat);
      if (exists && prev.platforms.length <= 1) return prev;
      return {
        ...prev,
        platforms: exists ? prev.platforms.filter((p) => p !== plat) : [...prev.platforms, plat],
      };
    });
  };

  const handleGenerateNow = async () => {
    setGenerating(true);
    setLastBatchResult(null);
    onShowToast(`🤖 AI এখন ${manualCount}টি ফ্রি ও অফিসিয়াল অ্যাপ খুঁজে লিংক যাচাই করছে...`);
    try {
      const res = await fetch('/api/admin/apps/ai-generate', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          count: manualCount,
          platform: manualPlatform,
          category: manualCategory !== 'all' ? manualCategory : undefined,
          topicHint: topicHint.trim() || undefined,
          autoPublish: config.autoPublish,
          fetchIcons: config.fetchIcons,
        }),
      });
      const data = await res.json();
      if (data.config) setConfig(data.config);
      if (typeof data.geminiKeyConfigured === 'boolean') setGeminiReady(data.geminiKeyConfigured);
      if (!res.ok || !data.ok) {
        onShowToast(`⚠️ ${data?.message || data?.error || 'নতুন অ্যাপ খোঁজা যায়নি।'}`);
        return;
      }
      setLastBatchResult({
        message: data.message,
        apps: Array.isArray(data.apps) ? data.apps : [],
      });
      setTopicHint('');
      onShowToast(data.message || `✅ ${data.generatedCount}টি নতুন অ্যাপ যোগ হয়েছে!`);
      onAppsGenerated();
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'নেটওয়ার্ক সমস্যা হয়েছে।'}`);
    } finally {
      setGenerating(false);
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    setLastUpdateResult(null);
    onShowToast('🔄 প্রকাশিত অ্যাপগুলোর নতুন ভার্সন চেক করা হচ্ছে...');
    try {
      const res = await fetch('/api/admin/apps/ai-check-updates', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ limit: 5 }),
      });
      const data = await res.json();
      if (data.config) setConfig(data.config);
      if (typeof data.geminiKeyConfigured === 'boolean') setGeminiReady(data.geminiKeyConfigured);
      if (!res.ok || !data.ok) {
        onShowToast(`⚠️ ${data?.message || data?.error || 'ভার্সন চেক করা যায়নি।'}`);
        return;
      }
      setLastUpdateResult({
        message: data.message,
        updates: Array.isArray(data.updates) ? data.updates : [],
      });
      onShowToast(data.message || '✅ ভার্সন চেক সম্পন্ন হয়েছে!');
      if (data.updatedCount > 0) {
        onAppsGenerated();
      }
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'নেটওয়ার্ক সমস্যা হয়েছে।'}`);
    } finally {
      setCheckingUpdates(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-slate-900 via-teal-950/40 to-slate-900 border border-teal-500/30 rounded-2xl overflow-hidden">
      {/* Header Row */}
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-white">
                AI অটো-অ্যাপ পাবলিশার (সম্পূর্ণ ফ্রি ও অফিসিয়াল)
              </h3>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  config.enabled
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                {config.enabled ? 'স্বয়ংক্রিয় চালু' : 'বন্ধ'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Android, Windows, Mac, Linux ও Web-এর জনপ্রিয় ফ্রি সফটওয়্যার (নো ওয়াটারমার্ক) স্থায়ীভাবে ইংলিশে যোগ করবে এবং নতুন ভার্সন এলে নিজেই আপডেট করবে
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={saving || loading}
            onClick={() => handleSave({ enabled: !config.enabled })}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              config.enabled
                ? 'bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{config.enabled ? 'বন্ধ করুন' : 'চালু করুন'}</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
          >
            {expanded ? 'লুকান' : 'সেটিংস'}
          </button>
        </div>
      </div>

      {!geminiReady && (
        <div className="mx-4 sm:mx-5 mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            অটোমেটিক অ্যাপ পাবলিশ চালু করতে Render-এর Environment Variables-এ ফ্রি AI কী যুক্ত করুন।
          </div>
        </div>
      )}

      {config.lastMessage && (config.lastStatus === 'error' || config.lastStatus === 'partial' || config.lastStatus === 'missing_api_key') && (
        <div className="mx-4 sm:mx-5 mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 flex items-start gap-2.5 text-xs text-rose-200">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="break-words min-w-0">{config.lastMessage}</div>
        </div>
      )}

      {expanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {loading ? (
            <div className="flex items-center gap-2 text-xs text-slate-400 py-4">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>AI অটো-অ্যাপ তথ্য লোড হচ্ছে...</span>
            </div>
          ) : (
            <>
              {/* Progress / Daily Target / Options */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-semibold">
                    <span>আজকের প্রগ্রেস</span>
                    <select
                      value={config.dailyCount}
                      onChange={(e) => setConfig((prev) => ({ ...prev, dailyCount: Number(e.target.value) }))}
                      className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] font-bold text-teal-300"
                    >
                      {[1, 2, 3, 5, 8, 10, 12].map((n) => (
                        <option key={n} value={n}>
                          টার্গেট: {n}/দিন
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="text-xl font-black text-white mt-1 tabular-nums">
                    {config.todayGeneratedCount} / {config.dailyCount}
                  </div>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
                    <div
                      className="h-full bg-teal-500 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((config.todayGeneratedCount / Math.max(1, config.dailyCount)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                <label className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 block">
                  <span className="text-[11px] text-slate-400 font-semibold flex items-center gap-1 mb-1">
                    <Clock className="w-3.5 h-3.5 text-sky-400" />
                    খোঁজার সময়সূচি
                  </span>
                  <select
                    value={config.scheduleMode}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        scheduleMode: e.target.value === 'batch' ? 'batch' : 'spread',
                      }))
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-teal-500"
                  >
                    <option value="spread">সারা দিনে ভাগ করে (৪৫ মিনিট পরপর)</option>
                    <option value="batch">দ্রুত ব্যাচ (২০ মিনিট পরপর ২টি করে)</option>
                  </select>
                </label>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-center gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.fetchIcons}
                      onChange={(e) => setConfig((prev) => ({ ...prev, fetchIcons: e.target.checked }))}
                      className="rounded accent-teal-500"
                    />
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                    <span>অটো অফিসিয়াল আইকন (ফ্রি)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.autoPublish}
                      onChange={(e) => setConfig((prev) => ({ ...prev, autoPublish: e.target.checked }))}
                      className="rounded accent-emerald-500"
                    />
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>সরাসরি প্রকাশ ও অটো-SEO</span>
                  </label>
                </div>
              </div>

              {/* Platforms Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-300 mr-1">প্ল্যাটফর্মসমূহ:</span>
                  {PLATFORM_OPTIONS.map((p) => {
                    const active = config.platforms.includes(p.value);
                    const done = config.todayByPlatform?.[p.value] || 0;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => togglePlatform(p.value)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-teal-500/20 text-teal-200 border-teal-400/50'
                            : 'bg-slate-950/60 text-slate-500 border-slate-800 hover:text-slate-300'
                        }`}
                      >
                        {p.label} {done > 0 ? `(${done})` : ''}
                      </button>
                    );
                  })}
                </div>
                <span className="text-[11px] text-emerald-300/90 inline-flex items-center gap-1 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  স্থায়ী ইংলিশ · অটো-ভার্সন আপডেট · নো-ওয়াটারমার্ক
                </span>
              </div>

              {/* Instant Run Bar */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center gap-3">
                <input
                  type="text"
                  value={topicHint}
                  onChange={(e) => setTopicHint(e.target.value)}
                  placeholder="ঐচ্ছিক: যে ধরনের ফ্রি অ্যাপ চান লিখুন (যেমন: video editor no watermark, PDF reader)..."
                  className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
                />
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={manualPlatform}
                    onChange={(e) => setManualPlatform(e.target.value as any)}
                    className="px-2.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  >
                    <option value="all">সব প্ল্যাটফর্ম</option>
                    {PLATFORM_OPTIONS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                    className="px-2.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white max-w-[150px]"
                  >
                    <option value="all">সব ক্যাটাগরি</option>
                    {availableCategories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={manualCount}
                    onChange={(e) => setManualCount(Number(e.target.value))}
                    className="px-2.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  >
                    <option value={1}>১টি</option>
                    <option value={2}>২টি</option>
                    <option value={3}>৩টি</option>
                    <option value={5}>৫টি</option>
                  </select>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleGenerateNow}
                    className="px-4 py-2.5 rounded-lg bg-teal-500 hover:bg-teal-400 disabled:bg-slate-700 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{generating ? 'খুঁজছে...' : 'এখনই খুঁজুন ও যোগ করুন'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={checkingUpdates || generating}
                    onClick={handleCheckUpdates}
                    className="px-3.5 py-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-60 text-sky-200 border border-sky-400/40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {checkingUpdates ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{checkingUpdates ? 'চেক হচ্ছে...' : 'ভার্সন আপডেট চেক'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave()}
                    className="px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>সেভ</span>
                  </button>
                  <button
                    type="button"
                    onClick={loadConfig}
                    title="রিফ্রেশ"
                    className="p-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Last Batch Result Preview */}
              {lastBatchResult && (
                <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-bold text-emerald-300">{lastBatchResult.message}</div>
                  {lastBatchResult.apps.length > 0 && (
                    <ul className="space-y-1.5">
                      {lastBatchResult.apps.map((a) => (
                        <li
                          key={a.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200 bg-slate-900/70 rounded-lg px-3 py-2"
                        >
                          <span className="font-semibold">
                            {a.hasIcon ? '✅ ' : '📦 '}
                            [{a.platform.toUpperCase()}] {a.name}{' '}
                            <span className="text-slate-400 font-normal">· {a.category} · {a.linkSource}</span>
                          </span>
                          <a
                            href={a.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-teal-300 hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <span>লিংক যাচাই</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Last Version Update Check Preview */}
              {lastUpdateResult && (
                <div className="bg-sky-950/30 border border-sky-500/30 rounded-xl p-3.5 space-y-2">
                  <div className="text-xs font-bold text-sky-300">{lastUpdateResult.message}</div>
                  {lastUpdateResult.updates.length > 0 && (
                    <ul className="space-y-1.5">
                      {lastUpdateResult.updates.map((u) => (
                        <li
                          key={u.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200 bg-slate-900/70 rounded-lg px-3 py-2"
                        >
                          <span className="font-semibold">
                            🔄 [{u.platform.toUpperCase()}] {u.name}:{' '}
                            <span className="text-slate-400">v{u.oldVersion}</span> →{' '}
                            <span className="text-emerald-300">v{u.newVersion}</span>
                            <span className="text-slate-500 font-normal ml-1.5">
                              ({u.source === 'github' ? 'GitHub' : 'Official'})
                            </span>
                          </span>
                          <a
                            href={u.downloadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-300 hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <span>লিংক</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Last Status Note */}
              <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Play className="w-3 h-3 text-teal-400 shrink-0" />
                  <span>{config.lastMessage || 'প্রস্তুত আছে।'}</span>
                </div>
                {(config.totalVersionUpdates || 0) > 0 && (
                  <span className="text-sky-300/90 font-semibold">
                    মোট অটো-ভার্সন আপডেট: {config.totalVersionUpdates}টি
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
