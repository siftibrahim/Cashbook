import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Loader2,
  Play,
  Power,
  RefreshCw,
  Save,
  Sparkles,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';

interface AiNewsLogEntry {
  at: number;
  generated: number;
  imagesCreated: number;
  status: 'ok' | 'partial' | 'error' | 'missing_api_key';
  message: string;
  titles: string[];
}

interface AiNewsConfigState {
  enabled: boolean;
  dailyCount: number;
  autoPublish: boolean;
  generateImages: boolean;
  categories: string[];
  categoryQuotas: Record<string, number>;
  scheduleMode: 'spread' | 'morning_batch';
  lastRunAt: number;
  lastRunDateBd: string;
  todayGeneratedCount: number;
  todayByCategory: Record<string, number>;
  lastStatus: 'idle' | 'ok' | 'partial' | 'error' | 'missing_api_key';
  lastMessage: string;
  recentLogs: AiNewsLogEntry[];
}

interface AiAutoNewsPanelProps {
  availableCategories: string[];
  getAuthHeaders: () => Record<string, string>;
  onShowToast: (msg: string) => void;
  onNewsGenerated: () => void;
}

const HIGH_PRIORITY_CATS = new Set(['বাংলাদেশ', 'আন্তর্জাতিক', 'প্রযুক্তি']);

function defaultQuotaFor(cat: string): number {
  return HIGH_PRIORITY_CATS.has(cat.trim()) ? 4 : 2;
}

function buildDefaultQuotas(cats: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of cats) {
    const clean = String(c || '').trim();
    if (!clean) continue;
    out[clean] = defaultQuotaFor(clean);
  }
  return out;
}

const FALLBACK_CATEGORIES = [
  'বাংলাদেশ',
  'আন্তর্জাতিক',
  'প্রযুক্তি',
  'ব্যবসা ও অর্থনীতি',
  'খেলা',
  'বিনোদন',
  'জীবনযাপন',
  'মতামত',
  'টিপস ও টিউটোরিয়াল',
  'চাকরি',
];

export const AiAutoNewsPanel: React.FC<AiAutoNewsPanelProps> = ({
  availableCategories,
  getAuthHeaders,
  onShowToast,
  onNewsGenerated,
}) => {
  const allCats = useMemo(
    () => Array.from(new Set([...FALLBACK_CATEGORIES, ...availableCategories])),
    [availableCategories]
  );

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [geminiReady, setGeminiReady] = useState<boolean>(true);
  const [config, setConfig] = useState<AiNewsConfigState>(() => {
    const q = buildDefaultQuotas(FALLBACK_CATEGORIES);
    const total = Object.values(q).reduce((a, b) => a + b, 0);
    return {
      enabled: false,
      dailyCount: total,
      autoPublish: true,
      generateImages: true,
      categories: FALLBACK_CATEGORIES,
      categoryQuotas: q,
      scheduleMode: 'spread',
      lastRunAt: 0,
      lastRunDateBd: '',
      todayGeneratedCount: 0,
      todayByCategory: {},
      lastStatus: 'idle',
      lastMessage: '',
      recentLogs: [],
    };
  });
  const [topicHint, setTopicHint] = useState('');
  const [manualCategory, setManualCategory] = useState('all');
  const [manualCount, setManualCount] = useState(2);
  const [lastBatchResult, setLastBatchResult] = useState<{
    message: string;
    posts: Array<{ id: string; slug: string; title: string; category: string; shareUrl: string; hasImage: boolean }>;
    sources: Array<{ url: string; title: string }>;
  } | null>(null);
  const [expanded, setExpanded] = useState(true);

  const authHeadersRef = useRef(getAuthHeaders);
  authHeadersRef.current = getAuthHeaders;
  const hasLoadedOnceRef = useRef(false);

  const loadConfig = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setLoading(true);
    }
    try {
      const res = await fetch('/api/admin/news/ai-config', { headers: authHeadersRef.current() });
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

  const totalQuota = useMemo(
    () => allCats.reduce((sum, c) => sum + (config.categoryQuotas?.[c] ?? defaultQuotaFor(c)), 0),
    [allCats, config.categoryQuotas]
  );

  const handleSave = async (overridePatch?: Partial<AiNewsConfigState>) => {
    setSaving(true);
    try {
      const payload = { ...config, ...(overridePatch || {}) };
      const res = await fetch('/api/admin/news/ai-config', {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          enabled: payload.enabled,
          autoPublish: payload.autoPublish,
          generateImages: payload.generateImages,
          categoryQuotas: payload.categoryQuotas,
          scheduleMode: payload.scheduleMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'সংরক্ষণ করা যায়নি।');
      setConfig(data.config);
      setGeminiReady(Boolean(data.geminiKeyConfigured));
      onShowToast(data.message || '✅ AI অটো-নিউজ সেটিংস সেভ হয়েছে!');
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'সেটিংস সেভ করতে সমস্যা হয়েছে।'}`);
    } finally {
      setSaving(false);
    }
  };

  const updateCategoryQuota = (cat: string, nextVal: number) => {
    setConfig((prev) => {
      const nextQuotas = {
        ...prev.categoryQuotas,
        [cat]: Math.min(8, Math.max(0, Math.round(nextVal))),
      };
      const total = Object.values(nextQuotas).reduce((a, b) => a + b, 0);
      return { ...prev, categoryQuotas: nextQuotas, dailyCount: total || 1 };
    });
  };

  const handleGenerateNow = async (count: number) => {
    setGenerating(true);
    setLastBatchResult(null);
    onShowToast(`🤖 AI এখন ${count}টি তাজা ভাইরাল খবর খুঁজে লিখছে...`);
    try {
      const res = await fetch('/api/admin/news/ai-generate', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          count,
          category: manualCategory !== 'all' ? manualCategory : undefined,
          topicHint: topicHint.trim() || undefined,
          autoPublish: config.autoPublish,
          generateImages: config.generateImages,
        }),
      });
      const data = await res.json();
      if (data.config) setConfig(data.config);
      if (typeof data.geminiKeyConfigured === 'boolean') setGeminiReady(data.geminiKeyConfigured);
      if (!res.ok || !data.ok) {
        onShowToast(`⚠️ ${data?.message || data?.error || 'AI নিউজ তৈরি করতে সমস্যা হয়েছে।'}`);
        return;
      }
      setLastBatchResult({
        message: data.message,
        posts: Array.isArray(data.posts) ? data.posts : [],
        sources: Array.isArray(data.sources) ? data.sources : [],
      });
      setTopicHint('');
      onShowToast(data.message || `✅ ${data.generatedCount}টি AI সংবাদ তৈরি হয়েছে!`);
      onNewsGenerated();
    } catch (err: any) {
      onShowToast(`⚠️ ${err?.message || 'নেটওয়ার্ক সমস্যা হয়েছে।'}`);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-slate-900 via-indigo-950/40 to-slate-900 border border-indigo-500/30 rounded-2xl overflow-hidden">
      {/* Header Row */}
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-white">
                AI অটো-নিউজ রাইটার (ক্যাটাগরি-ভিত্তিক)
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
              বাংলাদেশ, আন্তর্জাতিক ও প্রযুক্তিতে প্রতিদিন ৪টি করে (মোট ১২টি) এবং বাকি প্রতিটি ক্যাটাগরিতে ২টি করে স্বয়ংক্রিয় পোস্ট হবে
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
            অটোমেটিক নিউজ চালু করতে Render-এর Environment Variables-এ ফ্রি AI কী যুক্ত করুন।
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
              <span>AI অটো-নিউজ তথ্য লোড হচ্ছে...</span>
            </div>
          ) : (
            <>
              {/* Today Progress & Schedule Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  <div className="text-[11px] text-slate-400 font-semibold">আজকের মোট প্রগ্রেস</div>
                  <div className="text-xl font-black text-white mt-0.5">
                    {config.todayGeneratedCount} / {totalQuota}
                  </div>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
                    <div
                      className="h-full bg-indigo-500 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((config.todayGeneratedCount / Math.max(1, totalQuota)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                <label className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 block">
                  <span className="text-[11px] text-slate-400 font-semibold flex items-center gap-1 mb-1">
                    <Clock className="w-3.5 h-3.5 text-sky-400" />
                    প্রকাশের সময়সূচি
                  </span>
                  <select
                    value={config.scheduleMode}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        scheduleMode: e.target.value === 'morning_batch' ? 'morning_batch' : 'spread',
                      }))
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="spread">সারা দিনে ভাগ করে (১৫ মিনিট পরপর)</option>
                    <option value="morning_batch">সকাল ৯টা থেকে দ্রুত ব্যাচ</option>
                  </select>
                </label>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col justify-center gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.generateImages}
                      onChange={(e) => setConfig((prev) => ({ ...prev, generateImages: e.target.checked }))}
                      className="rounded accent-indigo-500"
                    />
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                    <span>অটো কভার ছবি (ফ্রি)</span>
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

              {/* Per-Category Daily Quota Grid */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-bold text-slate-300">
                    প্রতিদিনের ক্যাটাগরি-ভিত্তিক টার্গেট (মোট {totalQuota}টি/দিন):
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const defaults = buildDefaultQuotas(allCats);
                      const sum = Object.values(defaults).reduce((a, b) => a + b, 0);
                      setConfig((prev) => ({ ...prev, categoryQuotas: defaults, dailyCount: sum }));
                    }}
                    className="text-[10px] font-bold text-indigo-300 hover:text-indigo-200 cursor-pointer"
                  >
                    ডিফল্ট রিসেট (৪/২)
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {allCats.map((cat) => {
                    const quota = config.categoryQuotas?.[cat] ?? defaultQuotaFor(cat);
                    const done = config.todayByCategory?.[cat] ?? 0;
                    const isHigh = HIGH_PRIORITY_CATS.has(cat);
                    return (
                      <div
                        key={cat}
                        className={`rounded-xl p-2.5 border flex items-center justify-between gap-2 ${
                          isHigh
                            ? 'bg-indigo-950/50 border-indigo-500/40'
                            : 'bg-slate-950/70 border-slate-800'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{cat}</div>
                          <div className="text-[10px] text-slate-400 tabular-nums">
                            আজ: {done}/{quota}
                          </div>
                        </div>
                        <select
                          value={quota}
                          onChange={(e) => updateCategoryQuota(cat, Number(e.target.value))}
                          className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-xs font-bold text-white shrink-0"
                        >
                          {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Instant Run Bar */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center gap-3">
                <input
                  type="text"
                  value={topicHint}
                  onChange={(e) => setTopicHint(e.target.value)}
                  placeholder="ঐচ্ছিক: নির্দিষ্ট কোনো বিষয় লিখুন (ফাঁকা রাখলে আজকের তাজা খবর খুঁজবে)..."
                  className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                    className="px-2.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs font-bold text-white"
                  >
                    <option value="all">সব ক্যাটাগরি</option>
                    {allCats.map((c) => (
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
                    <option value={4}>৪টি</option>
                    <option value={5}>৫টি</option>
                  </select>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => handleGenerateNow(manualCount)}
                    className="px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    <span>{generating ? 'AI লিখছে...' : 'এখনই তৈরি করুন'}</span>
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
                <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-emerald-300">{lastBatchResult.message}</div>
                  {lastBatchResult.posts.length > 0 && (
                    <ul className="space-y-1.5">
                      {lastBatchResult.posts.map((p) => (
                        <li
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200 bg-slate-900/70 rounded-lg px-3 py-2"
                        >
                          <span className="font-semibold">
                            {p.hasImage ? '🖼️ ' : '📝 '}
                            [{p.category}] {p.title}
                          </span>
                          <a
                            href={p.shareUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-teal-300 hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <span>দেখুন</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                  {lastBatchResult.sources.length > 0 && (
                    <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                      <span className="font-semibold text-slate-300">তথ্যসূত্র:</span>
                      {lastBatchResult.sources.slice(0, 4).map((s) => (
                        <a
                          key={s.url}
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-400 hover:underline truncate max-w-[200px]"
                        >
                          {s.title || s.url}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Last Status Note */}
              {config.lastMessage && (
                <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                  <Play className="w-3 h-3 text-indigo-400 shrink-0" />
                  <span>{config.lastMessage}</span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
