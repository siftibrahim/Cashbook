import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Copy,
  Disc3,
  ExternalLink,
  Loader2,
  Music,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { SafeAdSlot } from './SafeAdSlot';

export interface SongLyricItem {
  id: string;
  slug: string;
  title: string;
  artist: string;
  lyricist: string;
  album: string;
  genre: string;
  releaseYear: string;
  coverArtUrl: string;
  officialUrl?: string;
  isPublicDomain: boolean;
  isAutoDiscovered?: boolean;
  summary: string;
  lyrics: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

interface LyricsHubAdConfig {
  adsEnabled: boolean;
  adNetwork: string;
  topBannerHtml?: string;
  nativeBannerHtml?: string;
  wideBannerHtml?: string;
  bottomBannerHtml?: string;
}

interface LyricsHubViewProps {
  adConfig?: LyricsHubAdConfig | null;
  isStandalone?: boolean;
}

const DEFAULT_GENRES = [
  'সব',
  'রবীন্দ্রসঙ্গীত',
  'নজরুলগীতি',
  'লোকগান',
  'আধুনিক',
  'ব্যান্ড',
  'চলচ্চিত্র',
];

const LYRICS_CACHE_KEY = 'twing_cache_lyrics_v1';
const LYRICS_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
let memoryLyricsCache: { songs: SongLyricItem[]; genres: string[]; at: number } | null = null;

function readLyricsCache(): { songs: SongLyricItem[]; genres: string[] } | null {
  if (memoryLyricsCache && memoryLyricsCache.songs.length > 0) {
    return { songs: memoryLyricsCache.songs, genres: memoryLyricsCache.genres };
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LYRICS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.songs) || parsed.songs.length === 0) return null;
    if (Date.now() - Number(parsed.at || 0) > LYRICS_CACHE_MAX_AGE_MS) return null;
    const genres = Array.isArray(parsed.genres) && parsed.genres.length > 0 ? parsed.genres : DEFAULT_GENRES;
    memoryLyricsCache = { songs: parsed.songs, genres, at: Number(parsed.at || Date.now()) };
    return { songs: parsed.songs, genres };
  } catch {
    return null;
  }
}

function writeLyricsCache(songs: SongLyricItem[], genres: string[]) {
  if (songs.length === 0) return;
  const payload = { songs: songs.slice(0, 100), genres, at: Date.now() };
  memoryLyricsCache = payload;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LYRICS_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function normalizeBn(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/য়/g, 'য়')
    .replace(/ড়/g, 'ড়')
    .replace(/ঢ়/g, 'ঢ়');
}

export const LyricsHubView: React.FC<LyricsHubViewProps> = ({ adConfig, isStandalone = false }) => {
  const initialCache = useMemo(() => readLyricsCache(), []);
  const [songs, setSongs] = useState<SongLyricItem[]>(() => initialCache?.songs || []);
  const [genres, setGenres] = useState<string[]>(() => initialCache?.genres || DEFAULT_GENRES);
  const [selectedGenre, setSelectedGenre] = useState<string>('সব');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveResults, setLiveResults] = useState<SongLyricItem[] | null>(null);
  const [searchingLive, setSearchingLive] = useState(false);
  const [activeSong, setActiveSong] = useState<SongLyricItem | null>(null);
  const [relatedSongs, setRelatedSongs] = useState<SongLyricItem[]>([]);
  const [loading, setLoading] = useState(() => !initialCache);
  const [loadError, setLoadError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [copiedKey, setCopiedKey] = useState('');

  const showAds = Boolean(adConfig?.adsEnabled && adConfig?.adNetwork && adConfig.adNetwork !== 'none');

  // Parse initial slug from /lyrics/:slug and refresh cache gently in background
  useEffect(() => {
    let alive = true;
    const loadInitial = async () => {
      if (songs.length === 0) setLoading(true);
      setLoadError(false);
      try {
        const res = await fetch('/api/lyrics?limit=100');
        if (!res.ok) throw new Error('Lyrics fetch failed');
        const data = await res.json();
        if (!alive) return;
        const list: SongLyricItem[] = Array.isArray(data?.songs) ? data.songs : [];
        const nextGenres =
          Array.isArray(data?.genres) && data.genres.length > 0 ? data.genres : DEFAULT_GENRES;

        if (list.length > 0) {
          setSongs(list);
          setGenres(nextGenres);
          writeLyricsCache(list, nextGenres);
        }

        const effectiveList = list.length > 0 ? list : songs;
        if (typeof window !== 'undefined') {
          const m = window.location.pathname.match(/^\/lyrics\/([^/]+)/i);
          if (m && m[1]) {
            const slug = decodeURIComponent(m[1]).toLowerCase();
            const found = effectiveList.find(
              (s) => s.slug.toLowerCase() === slug || s.id.toLowerCase() === slug
            );
            if (found) {
              setActiveSong(found);
              setRelatedSongs(
                effectiveList
                  .filter((s) => s.id !== found.id && s.genre === found.genre)
                  .concat(effectiveList.filter((s) => s.id !== found.id && s.genre !== found.genre))
                  .slice(0, 6)
              );
            } else {
              // Fetch specific song (e.g. a live-searched track URL)
              fetch(`/api/lyrics/${encodeURIComponent(slug)}`)
                .then((r) => (r.ok ? r.json() : null))
                .then((d) => {
                  if (!alive || !d?.song) return;
                  setActiveSong(d.song);
                  setRelatedSongs(Array.isArray(d.related) ? d.related : []);
                })
                .catch(() => {});
            }
          }
        }
      } catch {
        if (!alive) return;
        // Keep cached songs intact — never wipe valid content on transient errors!
        if (songs.length === 0) setLoadError(true);
      } finally {
        if (alive) setLoading(false);
      }
    };
    loadInitial();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadTick]);

  // Sync SEO meta tags when browsing /lyrics or reading a specific song
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const setMeta = (sel: string, attr: string, val: string) => {
      const el = document.querySelector(sel);
      if (el) el.setAttribute(attr, val);
    };

    if (activeSong) {
      const title = `${activeSong.title} – ${activeSong.artist} | বাংলা গানের লিরিক | TwingHisabi`;
      const desc = activeSong.summary || `${activeSong.title} (${activeSong.artist}) — ${activeSong.genre} লিরিক ও রিলিজ তথ্য TwingHisabi-তে।`;
      const url = `${window.location.origin}/lyrics/${encodeURIComponent(activeSong.slug)}`;
      document.title = title;
      setMeta('meta[name="description"]', 'content', desc);
      setMeta('meta[property="og:title"]', 'content', title);
      setMeta('meta[property="og:description"]', 'content', desc);
      setMeta('meta[property="og:url"]', 'content', url);
      setMeta('link[rel="canonical"]', 'href', url);
    } else {
      const title = 'বাংলা গানের লিরিক ও নতুন রিলিজ ডিরেক্টরি | TwingHisabi Lyrics';
      const desc = 'রবীন্দ্রসঙ্গীত, নজরুলগীতি, লালনগীতি ও কালজয়ী বাংলা গানের সম্পূর্ণ লিরিক এবং নতুন বাংলাদেশি গান ও অ্যালবাম রিলিজের নিয়মিত আপডেট।';
      const url = `${window.location.origin}/lyrics`;
      document.title = title;
      setMeta('meta[name="description"]', 'content', desc);
      setMeta('meta[property="og:title"]', 'content', title);
      setMeta('meta[property="og:description"]', 'content', desc);
      setMeta('meta[property="og:url"]', 'content', url);
      setMeta('link[rel="canonical"]', 'href', url);
    }
  }, [activeSong]);

  const localFilteredSongs = useMemo(() => {
    const q = normalizeBn(searchQuery.trim());
    return songs.filter((s) => {
      const matchGenre =
        selectedGenre === 'সব' || s.genre.toLowerCase() === selectedGenre.toLowerCase();
      if (!matchGenre) return false;
      if (!q) return true;
      return normalizeBn(`${s.title} ${s.artist} ${s.lyricist} ${s.album} ${s.genre} ${s.tags.join(' ')}`).includes(q);
    });
  }, [songs, selectedGenre, searchQuery]);

  // Debounced live artist/song lookup when local filter has fewer than 3 matches
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || trimmed.length < 2) {
      setLiveResults(null);
      setSearchingLive(false);
      return;
    }
    if (localFilteredSongs.length >= 3) {
      setLiveResults(null);
      setSearchingLive(false);
      return;
    }

    let alive = true;
    setSearchingLive(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: trimmed, limit: '30' });
        const res = await fetch(`/api/lyrics?${params.toString()}`);
        if (!res.ok) throw new Error('search failed');
        const data = await res.json();
        if (!alive) return;
        const found: SongLyricItem[] = Array.isArray(data?.songs) ? data.songs : [];
        setLiveResults(found);
      } catch {
        if (!alive) return;
        setLiveResults([]);
      } finally {
        if (alive) setSearchingLive(false);
      }
    }, 400);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [searchQuery, localFilteredSongs.length]);

  const filteredSongs = useMemo(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed || liveResults === null) return localFilteredSongs;
    const seen = new Set(localFilteredSongs.map((s) => s.slug.toLowerCase()));
    const merged = [...localFilteredSongs];
    for (const item of liveResults) {
      if (!seen.has(item.slug.toLowerCase())) {
        merged.push(item);
        seen.add(item.slug.toLowerCase());
      }
    }
    return merged;
  }, [searchQuery, localFilteredSongs, liveResults]);

  const openSong = (song: SongLyricItem) => {
    setActiveSong(song);
    setRelatedSongs(
      songs
        .filter((s) => s.id !== song.id && s.genre === song.genre)
        .concat(songs.filter((s) => s.id !== song.id && s.genre !== song.genre))
        .slice(0, 6)
    );
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({}, '', `/lyrics/${encodeURIComponent(song.slug)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const backToList = () => {
    setActiveSong(null);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({}, '', '/lyrics');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  if (activeSong) {
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/lyrics/${encodeURIComponent(activeSong.slug)}`
        : `https://twinghisabi.site/lyrics/${activeSong.slug}`;

    return (
      <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <button
          type="button"
          onClick={backToList}
          className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-indigo-700 mb-5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>সব গানে ফিরে যান</span>
        </button>

        {/* Top subtle Sponsored ad */}
        {showAds && adConfig?.topBannerHtml && (
          <div className="mb-5">
            <SafeAdSlot
              slotKey="top"
              htmlSnippet={adConfig.topBannerHtml}
              slotLabel="Sponsored"
              minHeight={60}
              isStandalone={isStandalone}
            />
          </div>
        )}

        <article className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          {/* Header Hero */}
          <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-8 flex flex-col sm:flex-row gap-5 items-start sm:items-center">
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden shrink-0 bg-indigo-900/60 border border-white/15 flex items-center justify-center shadow-md">
              {activeSong.coverArtUrl ? (
                <img
                  src={activeSong.coverArtUrl}
                  alt={activeSong.title}
                  className="w-full h-full object-cover"
                  loading="eager"
                />
              ) : (
                <Music className="w-10 h-10 text-amber-300" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="px-2.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-bold">
                  {activeSong.genre}
                </span>
                {activeSong.isPublicDomain ? (
                  <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    সম্পূর্ণ লিরিক
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-200 text-xs font-bold inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    রিলিজ আপডেট
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold leading-snug text-white">
                {activeSong.title}
              </h1>

              <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-300">
                <span className="inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-amber-300" />
                  {activeSong.artist}
                </span>
                {activeSong.album && (
                  <span className="inline-flex items-center gap-1">
                    <Disc3 className="w-3.5 h-3.5 text-indigo-300" />
                    {activeSong.album}
                  </span>
                )}
                {activeSong.releaseYear && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-300" />
                    {activeSong.releaseYear}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="px-5 sm:px-8 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">
              {activeSong.lyricist ? `গীতিকার: ${activeSong.lyricist}` : 'TwingHisabi Lyrics Desk'}
            </span>
            <div className="flex items-center gap-2">
              {activeSong.lyrics && (
                <button
                  type="button"
                  onClick={() => handleCopy(`${activeSong.title}\n${activeSong.artist}\n\n${activeSong.lyrics}`, 'lyrics')}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedKey === 'lyrics' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'lyrics' ? 'কপি হয়েছে' : 'লিরিক কপি'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy(shareUrl, 'share')}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'share' ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                <span>{copiedKey === 'share' ? 'লিংক কপি' : 'শেয়ার'}</span>
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="p-5 sm:p-8 space-y-6">
            {activeSong.summary && (
              <p className="text-sm sm:text-base text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl p-4 leading-relaxed">
                {activeSong.summary}
              </p>
            )}

            {activeSong.lyrics ? (
              <div className="rounded-xl bg-[#fcfcfa] border border-amber-200/70 px-5 sm:px-8 py-6 sm:py-8">
                <pre className="whitespace-pre-wrap font-sans text-base sm:text-lg leading-[2.05] text-slate-900 font-medium">
                  {activeSong.lyrics}
                </pre>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 flex flex-wrap items-center gap-3">
                {activeSong.officialUrl && (
                  <a
                    href={activeSong.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-bold shadow-xs"
                  >
                    <span>অফিসিয়াল প্ল্যাটফর্মে শুনুন</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
                <a
                  href={`https://www.google.com/search?q=${encodeURIComponent(`${activeSong.title} ${activeSong.artist} lyrics`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-slate-300 hover:border-indigo-400 text-slate-800 text-sm font-bold"
                >
                  <Search className="w-4 h-4 text-indigo-600" />
                  <span>অফিসিয়াল লিরিক দেখুন</span>
                </a>
              </div>
            )}

            {/* Mid-article subtle Sponsored ad */}
            {showAds && (adConfig?.nativeBannerHtml || adConfig?.wideBannerHtml) && (
              <div className="pt-2">
                <SafeAdSlot
                  slotKey={adConfig.nativeBannerHtml ? 'native' : 'wide'}
                  htmlSnippet={adConfig.nativeBannerHtml || adConfig.wideBannerHtml || ''}
                  slotLabel="Sponsored"
                  minHeight={80}
                  isStandalone={isStandalone}
                  renderMode={adConfig.nativeBannerHtml && isStandalone ? 'inline-native' : 'iframe'}
                />
              </div>
            )}
          </div>
        </article>

        {/* Related songs */}
        {relatedSongs.length > 0 && (
          <section className="mt-8">
            <h2 className="text-lg font-extrabold text-slate-900 mb-4">আরও বাংলা গান</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {relatedSongs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openSong(item)}
                  className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-xl p-3.5 flex items-center gap-3 transition-all cursor-pointer shadow-2xs hover:shadow-xs"
                >
                  <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-indigo-50 flex items-center justify-center">
                    {item.coverArtUrl ? (
                      <img src={item.coverArtUrl} alt={item.title} loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <Music className="w-5 h-5 text-indigo-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 truncate">{item.title}</div>
                    <div className="text-xs text-slate-500 truncate">{item.artist}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Clean Hero Header */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-8 mb-6 border border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 text-amber-300 text-xs font-bold mb-2">
              <Music className="w-4 h-4" />
              <span>বাংলা সংগীত ও লিরিক আর্কাইভ</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">
              বাংলা গানের লিরিক ও নতুন রিলিজ
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm mt-1.5 max-w-2xl">
              রবীন্দ্রসঙ্গীত, নজরুলগীতি ও লালনগীতির কালজয়ী সম্পূর্ণ লিরিক এবং বাংলাদেশের নতুন গান ও অ্যালবাম রিলিজের স্বয়ংক্রিয় আপডেট।
            </p>
          </div>

          <div className="relative w-full md:w-80 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="গান, শিল্পী বা অ্যালবাম খুঁজুন..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/10 border border-white/20 text-sm text-white placeholder:text-slate-300 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>
      </div>

      {/* Top subtle Sponsored ad */}
      {showAds && adConfig?.topBannerHtml && (
        <div className="mb-6">
          <SafeAdSlot
            slotKey="top"
            htmlSnippet={adConfig.topBannerHtml}
            slotLabel="Sponsored"
            minHeight={60}
            isStandalone={isStandalone}
          />
        </div>
      )}

      {/* Genre Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {genres.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setSelectedGenre(g)}
            className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              selectedGenre === g
                ? 'bg-indigo-700 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:border-indigo-300'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {loading && songs.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="h-28 rounded-xl bg-slate-200/70 animate-pulse" />
          ))}
        </div>
      ) : searchingLive && filteredSongs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center flex flex-col items-center gap-2.5">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
          <p className="text-slate-700 font-bold text-sm">
            “{searchQuery.trim()}” শিল্পী বা গান খোঁজা হচ্ছে...
          </p>
        </div>
      ) : loadError && songs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Music className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-slate-700 font-bold text-sm">গান লোড করতে সাময়িক সমস্যা হয়েছে।</p>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>আবার চেষ্টা করুন</span>
          </button>
        </div>
      ) : filteredSongs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-3">
          <Music className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-slate-700 font-bold text-sm">
            {searchQuery.trim()
              ? `“${searchQuery.trim()}” সরাসরি তালিকায় পাওয়া যায়নি।`
              : 'এই বিভাগে এখনো কোনো গান নেই।'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {searchQuery.trim() && (
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(`${searchQuery.trim()} bangla song lyrics`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold"
              >
                <Search className="w-3.5 h-3.5" />
                <span>অফিসিয়াল গান ও লিরিক খুঁজুন</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedGenre('সব');
              }}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
            >
              সব গান দেখুন
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {searchingLive && (
            <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 px-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>আরও গান খোঁজা হচ্ছে...</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSongs.map((song, idx) => (
            <React.Fragment key={song.id}>
              <button
                type="button"
                onClick={() => openSong(song)}
                className="text-left bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl p-4 flex items-start gap-3.5 transition-all cursor-pointer shadow-2xs hover:shadow-sm group"
              >
                <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-gradient-to-br from-indigo-900 to-slate-900 flex items-center justify-center border border-slate-100">
                  {song.coverArtUrl ? (
                    <img
                      src={song.coverArtUrl}
                      alt={song.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <Music className="w-7 h-7 text-amber-300" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                      {song.genre}
                    </span>
                    {song.isPublicDomain ? (
                      <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                        সম্পূর্ণ লিরিক
                      </span>
                    ) : (
                      <span className="text-[10.5px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                        রিলিজ তথ্য
                      </span>
                    )}
                  </div>
                  <h2 className="font-extrabold text-sm sm:text-[15px] text-slate-900 line-clamp-1 group-hover:text-indigo-700">
                    {song.title}
                  </h2>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {song.artist}
                    {song.releaseYear ? ` • ${song.releaseYear}` : ''}
                  </p>
                </div>
              </button>

              {/* Single gentle in-feed Sponsored slot after 6th card */}
              {showAds && idx === 5 && (adConfig?.nativeBannerHtml || adConfig?.wideBannerHtml) && (
                <div className="sm:col-span-2 lg:col-span-3 my-1">
                  <SafeAdSlot
                    slotKey={adConfig.nativeBannerHtml ? 'native' : 'wide'}
                    htmlSnippet={adConfig.nativeBannerHtml || adConfig.wideBannerHtml || ''}
                    slotLabel="Sponsored"
                    minHeight={80}
                    isStandalone={isStandalone}
                    renderMode={adConfig.nativeBannerHtml && isStandalone ? 'inline-native' : 'iframe'}
                  />
                </div>
              )}
            </React.Fragment>
          ))}
          </div>
        </div>
      )}

      {/* Bottom subtle Sponsored slot */}
      {showAds && adConfig?.bottomBannerHtml && (
        <div className="mt-8">
          <SafeAdSlot
            slotKey="bottom"
            htmlSnippet={adConfig.bottomBannerHtml}
            slotLabel="Sponsored"
            minHeight={70}
            isStandalone={isStandalone}
          />
        </div>
      )}
    </div>
  );
};
