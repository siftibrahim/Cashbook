import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Clock,
  ExternalLink,
  Globe,
  HardDrive,
  History,
  Info,
  Laptop,
  Loader2,
  Monitor,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Terminal,
  X,
} from 'lucide-react';
import type { StoreAppItem, StoreAppPlatform } from '../../types/adminTypes';
import { SafeAdSlot } from './SafeAdSlot';

export interface AppsStoreAdConfig {
  adsEnabled: boolean;
  adNetwork: 'adsterra' | 'monetag' | 'custom' | 'none';
  topBannerHtml: string;
  nativeBannerHtml: string;
}

interface AppsStoreViewProps {
  lang: 'bn' | 'en';
  countdownSec: number;
  onCountdownLoaded?: (sec: number) => void;
  onRequestDownload: (app: StoreAppItem) => void;
  downloadingAppId?: string | null;
  adConfig?: AppsStoreAdConfig | null;
  isStandalone?: boolean;
}

const PLATFORM_META: Array<{
  key: 'all' | StoreAppPlatform;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { key: 'all', label: 'All Apps', icon: Sparkles },
  { key: 'android', label: 'Android', icon: Smartphone },
  { key: 'windows', label: 'Windows', icon: Monitor },
  { key: 'mac', label: 'macOS', icon: Laptop },
  { key: 'linux', label: 'Linux', icon: Terminal },
  { key: 'web', label: 'Web Apps', icon: Globe },
];

const PLATFORM_BADGE_STYLE: Record<StoreAppPlatform, string> = {
  android: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  windows: 'bg-sky-50 text-sky-800 border-sky-200',
  mac: 'bg-slate-100 text-slate-800 border-slate-200',
  linux: 'bg-amber-50 text-amber-800 border-amber-200',
  web: 'bg-indigo-50 text-indigo-800 border-indigo-200',
};

const ICON_GRADIENTS: Record<StoreAppPlatform, string> = {
  android: 'from-emerald-500 to-teal-700',
  windows: 'from-sky-500 to-blue-700',
  mac: 'from-slate-700 to-slate-900',
  linux: 'from-amber-500 to-orange-700',
  web: 'from-indigo-500 to-violet-700',
};

function isSafeImageUrl(raw?: string): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (/^data:image\/(webp|png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function getSafeHostname(raw?: string): string {
  if (!raw) return '';
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' ? u.hostname.replace(/^www\./i, '') : '';
  } catch {
    return '';
  }
}

function formatDownloads(count: number): string {
  if (!count || count <= 0) return '0';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

function formatUpdatedDate(ts?: number): string {
  if (!ts || !Number.isFinite(ts) || ts <= 0) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

const SafeScreenshotImg: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const [hidden, setHidden] = useState(false);
  if (hidden || !isSafeImageUrl(src)) return null;
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHidden(true)}
      className="h-44 w-auto rounded-xl border border-slate-200 object-cover shrink-0 bg-slate-100"
    />
  );
};

const AppIcon: React.FC<{ app: StoreAppItem; size?: 'sm' | 'md' | 'lg' }> = ({ app, size = 'md' }) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    setBroken(false);
  }, [app.iconUrl]);

  const dim =
    size === 'lg'
      ? 'w-20 h-20 rounded-2xl text-3xl'
      : size === 'sm'
      ? 'w-12 h-12 rounded-xl text-lg'
      : 'w-14 h-14 rounded-2xl text-xl';

  if (app.iconUrl && isSafeImageUrl(app.iconUrl) && !broken) {
    return (
      <img
        src={app.iconUrl}
        alt={app.name}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`${dim} object-cover bg-slate-100 border border-slate-200/80 shrink-0 shadow-xs`}
      />
    );
  }

  const initial = (app.name || 'A').trim().charAt(0).toUpperCase();
  return (
    <div
      className={`${dim} bg-gradient-to-br ${ICON_GRADIENTS[app.platform] || ICON_GRADIENTS.android} text-white font-extrabold flex items-center justify-center shrink-0 shadow-xs`}
    >
      {initial}
    </div>
  );
};

export const AppsStoreView: React.FC<AppsStoreViewProps> = ({
  countdownSec,
  onCountdownLoaded,
  onRequestDownload,
  downloadingAppId,
  adConfig,
  isStandalone = false,
}) => {
  const [apps, setApps] = useState<StoreAppItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [platform, setPlatform] = useState<'all' | StoreAppPlatform>('all');
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedApp, setSelectedApp] = useState<StoreAppItem | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg('');

    fetch('/api/apps')
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || 'Failed to load apps');
        return data;
      })
      .then((data) => {
        if (!active) return;
        const list: StoreAppItem[] = Array.isArray(data?.apps) ? data.apps : [];
        setApps(list);
        setCategories(Array.isArray(data?.categories) ? data.categories : []);
        if (typeof data?.countdownSec === 'number' && onCountdownLoaded) {
          onCountdownLoaded(data.countdownSec);
        }
        // Auto-open app detail modal when user lands directly on /apps/:slug from Google Search
        if (typeof window !== 'undefined') {
          const m = /^\/apps\/([^/]+)\/?$/i.exec(window.location.pathname);
          if (m && m[1]) {
            const targetKey = decodeURIComponent(m[1]).toLowerCase();
            const found = list.find(
              (a) => a.slug.toLowerCase() === targetKey || a.id.toLowerCase() === targetKey
            );
            if (found) {
              setSelectedApp(found);
              document.title = `${found.name} - Free Download | TwingHisabi Apps`;
            }
          }
        }
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg('Could not load apps right now. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reloadTick]);

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return apps.filter((a) => {
      if (platform !== 'all' && a.platform !== platform) return false;
      if (category !== 'all' && a.category.toLowerCase() !== category.toLowerCase()) return false;
      if (q) {
        const hay = `${a.name} ${a.developer} ${a.category} ${a.shortDescription} ${a.platform}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [apps, platform, category, search]);

  const featuredApp = useMemo(() => {
    if (platform !== 'all' || category !== 'all' || search.trim()) return null;
    return apps.find((a) => a.isFeatured) || null;
  }, [apps, platform, category, search]);

  const regularApps = useMemo(() => {
    if (!featuredApp) return filteredApps;
    return filteredApps.filter((a) => a.id !== featuredApp.id);
  }, [filteredApps, featuredApp]);

  // Group apps by category so apps of the same type stay together like Google Play Store
  const groupedSections = useMemo(() => {
    const map = new Map<string, { label: string; items: StoreAppItem[] }>();
    for (const app of regularApps) {
      const label = (app.category || 'Tools & Utilities').trim();
      const key = label.toLowerCase();
      if (!map.has(key)) map.set(key, { label, items: [] });
      map.get(key)!.items.push(app);
    }
    const ordered: Array<{ label: string; items: StoreAppItem[] }> = [];
    const pushed = new Set<string>();
    for (const cat of categories) {
      const key = cat.toLowerCase();
      if (map.has(key)) {
        ordered.push(map.get(key)!);
        pushed.add(key);
      }
    }
    for (const [key, entry] of map.entries()) {
      if (!pushed.has(key)) ordered.push(entry);
    }
    return ordered;
  }, [regularApps, categories]);

  const shouldGroupView = category === 'all' && !search.trim() && groupedSections.length > 0;

  const openAppDetails = (app: StoreAppItem) => {
    setSelectedApp(app);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      const target = `/apps/${encodeURIComponent(app.slug || app.id)}`;
      if (window.location.pathname !== target) {
        window.history.pushState({}, '', target);
      }
      document.title = `${app.name} - Free Download | TwingHisabi Apps`;
    }
  };

  const closeAppDetails = () => {
    setSelectedApp(null);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      if (window.location.pathname !== '/apps') {
        window.history.pushState({}, '', '/apps');
      }
      document.title = 'TwingHisabi Apps: Free Android & PC Software Store';
    }
  };

  const renderAppCard = (app: StoreAppItem) => (
    <article
      key={app.id}
      role="button"
      tabIndex={0}
      onClick={() => openAppDetails(app)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openAppDetails(app);
        }
      }}
      className="bg-white rounded-2xl border border-slate-200/90 hover:border-teal-600/60 hover:shadow-md transition-all p-4 flex flex-col justify-between gap-4 cursor-pointer text-left focus:outline-none focus:ring-2 focus:ring-teal-600/40"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <AppIcon app={app} size="md" />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-bold text-slate-900 truncate leading-snug">
            {app.name}
          </h3>
          <p className="text-xs text-slate-500 truncate mt-0.5">{app.developer}</p>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <span
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wide ${
                PLATFORM_BADGE_STYLE[app.platform] || PLATFORM_BADGE_STYLE.android
              }`}
            >
              {app.platform}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold truncate max-w-[130px]">
              {app.category}
            </span>
            <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-700 tabular-nums">
              <Star className="w-3 h-3 text-amber-500 fill-amber-400" />
              {app.rating.toFixed(1)}
            </span>
            {app.fileSize && (
              <span className="text-[11px] text-slate-400 tabular-nums">· {app.fileSize}</span>
            )}
          </div>
        </div>
      </div>

      {app.shortDescription && (
        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
          {app.shortDescription}
        </p>
      )}

      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
        <div className="min-w-0 text-[11px] text-slate-500 truncate tabular-nums">
          <span className="font-semibold text-slate-700">{app.linkSource}</span>
          <span> · {formatDownloads(app.downloadsCount)} DL</span>
        </div>
        <span className="text-xs font-bold text-teal-700 whitespace-nowrap shrink-0">
          Details →
        </span>
      </div>
    </article>
  );

  const handleDownloadTrigger = (app: StoreAppItem) => {
    // Update optimistic download counter locally so UI responds immediately
    setApps((prev) =>
      prev.map((item) =>
        item.id === app.id ? { ...item, downloadsCount: (item.downloadsCount || 0) + 1 } : item
      )
    );
    if (selectedApp?.id === app.id) {
      setSelectedApp((prev) =>
        prev ? { ...prev, downloadsCount: (prev.downloadsCount || 0) + 1 } : null
      );
    }
    onRequestDownload(app);
  };

  return (
    <div className="bg-[#f8fafc]">
      {/* Clean Play Store-style Hero Search Header */}
      <section className="bg-white border-b border-slate-200/80 py-8 sm:py-11 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5 mb-6">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-700 mb-2">
                <ShieldCheck className="w-4 h-4" />
                <span>Verified Free App &amp; Software Store</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight">
                Apps &amp; Software Store
              </h1>
              <p className="text-sm sm:text-base text-slate-600 mt-1.5 max-w-xl">
                Browse Android APKs, Windows software, macOS tools, Linux packages, and web apps with direct official download links — always free, no watermark.
              </p>
            </div>

            {/* Search bar */}
            <div className="w-full md:w-96 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search apps & software..."
                className="w-full h-11 pl-10 pr-9 rounded-xl bg-slate-50 border border-slate-300 focus:border-teal-700 focus:bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none transition-colors"
                aria-label="Search apps"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="w-7 h-7 rounded-lg hover:bg-slate-200 flex items-center justify-center text-slate-500 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Platform filter tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {PLATFORM_META.map((item) => {
              const Icon = item.icon;
              const active = platform === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setPlatform(item.key)}
                  className={`h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                    active
                      ? 'bg-[#0f172a] text-white border-[#0f172a]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Category sub-chips */}
          {categories.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setCategory('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  category === 'all'
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                All Categories
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    category.toLowerCase() === cat.toLowerCase()
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Non-intrusive Top Compact Display Banner (320x50, auto-collapses when unfilled) */}
      {adConfig?.adsEnabled && adConfig.adNetwork !== 'none' && adConfig.topBannerHtml && (
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5">
          <SafeAdSlot
            slotKey="top"
            htmlSnippet={adConfig.topBannerHtml}
            slotLabel="Sponsored"
            minHeight={54}
            maxWidth={340}
            eager
            isStandalone={isStandalone}
            renderMode="iframe"
          />
        </div>
      )}

      {/* Main Catalog Area */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
            <span className="text-sm font-medium">Loading apps catalog...</span>
          </div>
        ) : errorMsg ? (
          <div className="max-w-lg mx-auto bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3">
            <p className="text-sm text-rose-700 font-medium">{errorMsg}</p>
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : filteredApps.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 py-16 px-6 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
              <Smartphone className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              {apps.length === 0 ? 'No apps published yet' : 'No matching apps found'}
            </h2>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              {apps.length === 0
                ? 'New Android, Windows, macOS, and Linux releases will appear here automatically.'
                : 'Try clearing your search or switching platform filters.'}
            </p>
            {(platform !== 'all' || category !== 'all' || search) && (
              <button
                type="button"
                onClick={() => {
                  setPlatform('all');
                  setCategory('all');
                  setSearch('');
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer hover:bg-slate-800"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Featured Spotlight Card */}
            {featuredApp && (
              <div className="bg-gradient-to-br from-[#0f172a] via-slate-900 to-teal-950 text-white rounded-3xl p-5 sm:p-8 shadow-sm overflow-hidden">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="flex items-start gap-4 sm:gap-5 min-w-0">
                    <AppIcon app={featuredApp} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold">
                          <Sparkles className="w-3 h-3" />
                          Featured
                        </span>
                        <span className="text-xs font-semibold text-teal-300 uppercase tracking-wide">
                          {featuredApp.platform} · {featuredApp.category}
                        </span>
                      </div>
                      <h2 className="text-xl sm:text-3xl font-extrabold tracking-tight leading-snug">
                        {featuredApp.name}
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-300 mt-0.5">{featuredApp.developer}</p>
                      {featuredApp.shortDescription && (
                        <p className="text-sm text-slate-200/90 mt-2.5 max-w-2xl line-clamp-2">
                          {featuredApp.shortDescription}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 mt-3 tabular-nums">
                        <span className="inline-flex items-center gap-1 text-amber-300 font-bold">
                          <Star className="w-3.5 h-3.5 fill-amber-300" />
                          {featuredApp.rating.toFixed(1)}
                        </span>
                        <span>{formatDownloads(featuredApp.downloadsCount)} downloads</span>
                        {featuredApp.fileSize && <span>{featuredApp.fileSize}</span>}
                        {featuredApp.version && <span>v{featuredApp.version}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openAppDetails(featuredApp)}
                      className="h-11 px-5 rounded-xl bg-teal-400 hover:bg-teal-300 text-slate-950 text-xs sm:text-sm font-extrabold flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <span>View Details →</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* App Catalog — Grouped by Category Sections (Play Store style) or Filtered Grid */}
            {shouldGroupView ? (
              <div className="space-y-9">
                {groupedSections.map((section, idx) => (
                  <React.Fragment key={section.label}>
                    <div>
                      <div className="flex items-center justify-between gap-3 mb-4 pb-2 border-b border-slate-200/80">
                        <div className="flex items-center gap-2 min-w-0">
                          <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                            {section.label}
                          </h2>
                          <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-bold tabular-nums shrink-0">
                            {section.items.length}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCategory(section.label)}
                          className="text-xs sm:text-sm font-bold text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          See all →
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {section.items.map(renderAppCard)}
                      </div>
                    </div>

                    {/* Single clean In-Feed Native Banner after the first category section */}
                    {idx === 0 &&
                      adConfig?.adsEnabled &&
                      adConfig.adNetwork !== 'none' &&
                      adConfig.nativeBannerHtml && (
                        <SafeAdSlot
                          slotKey="native"
                          htmlSnippet={adConfig.nativeBannerHtml}
                          slotLabel="Sponsored"
                          minHeight={110}
                          maxWidth={960}
                          isStandalone={isStandalone}
                          renderMode={isStandalone ? 'inline-native' : 'iframe'}
                          className="pt-2"
                        />
                      )}
                  </React.Fragment>
                ))}
              </div>
            ) : (
              <div className="space-y-8">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                      {category !== 'all'
                        ? `${category} (${filteredApps.length})`
                        : `Results (${filteredApps.length})`}
                    </h2>
                    <span className="text-xs text-slate-500">
                      Direct links · {countdownSec}s sponsor
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {regularApps.map(renderAppCard)}
                  </div>
                </div>

                {adConfig?.adsEnabled &&
                  adConfig.adNetwork !== 'none' &&
                  adConfig.nativeBannerHtml && (
                    <SafeAdSlot
                      slotKey="native"
                      htmlSnippet={adConfig.nativeBannerHtml}
                      slotLabel="Sponsored"
                      minHeight={110}
                      maxWidth={960}
                      isStandalone={isStandalone}
                      renderMode={isStandalone ? 'inline-native' : 'iframe'}
                    />
                  )}
              </div>
            )}
          </div>
        )}

        {/* Copyright & External Link Disclaimer */}
        <div className="mt-10 rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
            <Info className="w-4 h-4" />
          </div>
          <div className="text-xs sm:text-[13px] text-slate-600 leading-relaxed space-y-1">
            <p className="font-bold text-slate-800">Copyright &amp; Disclaimer Notice</p>
            <p>
              We do not own, develop, or host any of the apps or software listed here, and no APK or EXE files are stored on our servers. All listings point to external official or trusted websites; clicking the Download button redirects you directly to that website to complete the download.
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500">
              All app names, logos, and trademarks belong strictly to their respective developers and copyright owners. For removal requests, please reach out via the DMCA notice.
            </p>
          </div>
        </div>
      </section>

      {/* Play Store-Style App Details Modal */}
      {selectedApp && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeAppDetails}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wide">
                <HardDrive className="w-4 h-4 text-teal-700" />
                <span>{selectedApp.category}</span>
              </div>
              <button
                type="button"
                onClick={closeAppDetails}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                aria-label="Close app details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="overflow-y-auto p-5 sm:p-6 space-y-6">
              <div className="flex items-start gap-4">
                <AppIcon app={selectedApp} size="lg" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
                    {selectedApp.name}
                  </h2>
                  <p className="text-sm font-semibold text-teal-700 mt-0.5">{selectedApp.developer}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase ${
                        PLATFORM_BADGE_STYLE[selectedApp.platform] || PLATFORM_BADGE_STYLE.android
                      }`}
                    >
                      {selectedApp.platform}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <ExternalLink className="w-3 h-3" />
                      {selectedApp.linkSource}
                    </span>
                    {selectedApp.updatedAt > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <Clock className="w-3 h-3" />
                        Updated {formatUpdatedDate(selectedApp.updatedAt)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Stats strip (Play Store style) */}
              <div className="grid grid-cols-4 divide-x divide-slate-200 bg-slate-50 rounded-2xl border border-slate-200/80 py-3 text-center">
                <div className="px-2">
                  <div className="text-sm font-extrabold text-slate-900 flex items-center justify-center gap-1 tabular-nums">
                    <span>{selectedApp.rating.toFixed(1)}</span>
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Rating</div>
                </div>
                <div className="px-2">
                  <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                    {formatDownloads(selectedApp.downloadsCount)}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Downloads</div>
                </div>
                <div className="px-2">
                  <div className="text-sm font-extrabold text-slate-900 tabular-nums truncate">
                    {selectedApp.fileSize || '—'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Size</div>
                </div>
                <div className="px-2">
                  <div className="text-sm font-extrabold text-slate-900 tabular-nums truncate">
                    v{selectedApp.version || '1.0'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Version</div>
                </div>
              </div>

              {/* Primary Download Button */}
              <button
                type="button"
                disabled={downloadingAppId === selectedApp.id}
                onClick={() => handleDownloadTrigger(selectedApp)}
                className="w-full h-12 rounded-2xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm sm:text-base font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
              >
                {downloadingAppId === selectedApp.id ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ArrowDownToLine className="w-5 h-5" />
                )}
                <span>Download Latest (v{selectedApp.version || '1.0'})</span>
              </button>

              {/* Non-intrusive Sponsor Banner inside App Rating/Details Modal */}
              {adConfig?.adsEnabled && adConfig.adNetwork !== 'none' && adConfig.topBannerHtml && (
                <SafeAdSlot
                  slotKey="result"
                  htmlSnippet={adConfig.topBannerHtml}
                  slotLabel="Sponsored"
                  minHeight={54}
                  maxWidth={340}
                  eager
                  isStandalone={isStandalone}
                  renderMode="iframe"
                />
              )}

              {/* What's New (Release Notes) */}
              {selectedApp.releaseNotes && (
                <div className="rounded-2xl bg-teal-50/70 border border-teal-200/80 p-4">
                  <h3 className="text-sm font-bold text-teal-900 mb-1 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-teal-700" />
                    <span>What&apos;s New in v{selectedApp.version || '1.0'}</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-teal-900/90 leading-relaxed whitespace-pre-line">
                    {selectedApp.releaseNotes}
                  </p>
                </div>
              )}

              {/* Screenshots Gallery */}
              {selectedApp.screenshotUrls && selectedApp.screenshotUrls.length > 0 && (
                <div>
                  <h3 className="text-sm font-bold text-slate-900 mb-2.5">Screenshots</h3>
                  <div className="flex gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
                    {selectedApp.screenshotUrls.filter(isSafeImageUrl).map((shot, idx) => (
                      <SafeScreenshotImg
                        key={idx}
                        src={shot}
                        alt={`${selectedApp.name} screenshot ${idx + 1}`}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* About section */}
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-2">About this app</h3>
                <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {selectedApp.fullDescription || selectedApp.shortDescription || 'Details coming soon.'}
                </p>
              </div>

              {/* Previous Versions History */}
              {selectedApp.versionHistory && selectedApp.versionHistory.length > 0 && (
                <div className="rounded-2xl border border-slate-200/90 bg-white overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-200/80 flex items-center gap-2">
                    <History className="w-4 h-4 text-slate-600" />
                    <h3 className="text-sm font-bold text-slate-900">Previous Versions</h3>
                    <span className="text-[11px] font-semibold text-slate-500 ml-auto">
                      {selectedApp.versionHistory.length} archived
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {selectedApp.versionHistory.map((ver, idx) => (
                      <div
                        key={`${ver.version}-${idx}`}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800">v{ver.version}</div>
                          {ver.updatedAt > 0 && (
                            <div className="text-[11px] text-slate-500">
                              {formatUpdatedDate(ver.updatedAt)}
                            </div>
                          )}
                        </div>
                        <a
                          href={ver.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold inline-flex items-center gap-1 shrink-0 transition-colors"
                        >
                          <ArrowDownToLine className="w-3.5 h-3.5" />
                          <span>Get</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quiet Copyright & External Link Notice */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
                <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  {`We do not own or host this app. Clicking Download takes you directly to the external website (${getSafeHostname(selectedApp.downloadUrl) || selectedApp.linkSource}) to download it there. All trademarks and copyrights belong to their respective owners.`}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
