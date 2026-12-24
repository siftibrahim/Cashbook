import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Instagram,
  Loader2,
  MessageCircle,
  Newspaper,
  RefreshCw,
  Search,
  Send,
  Share2,
  X,
  Zap,
} from 'lucide-react';
import { SafeAdSlot } from './SafeAdSlot';
import { NewsPhotoCard, TwingNewsBadge, getBrandedNewsImageUrl } from './NewsPhotoCard';
import { trackPageVisit } from '../../utils/visitorTracker';

const MiniNewsThumb: React.FC<{ story: NewsPost }> = ({ story }) => {
  const [cleanFailed, setCleanFailed] = useState(false);
  const useClean = Boolean(
    story.cleanImageUrl &&
      /^https:\/\//i.test(story.cleanImageUrl) &&
      !story.cleanImageUrl.toLowerCase().includes('/og-image/') &&
      !cleanFailed
  );
  const src = useClean
    ? story.cleanImageUrl!
    : getBrandedNewsImageUrl(story.coverImageUrl, 'tl', 'thumb', story.category, story.title);

  return (
    <div className="relative w-24 sm:w-28 aspect-[3/2] rounded overflow-hidden bg-slate-900 shrink-0">
      <img
        src={src}
        alt={story.title}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          if (useClean) setCleanFailed(true);
        }}
        className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
      />
      {useClean && (
        <div className="absolute top-1 left-1 z-10 scale-[0.72] origin-top-left pointer-events-none">
          <TwingNewsBadge compact />
        </div>
      )}
    </div>
  );
};

interface NewsPost {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  content: string;
  coverImageUrl: string;
  cleanImageUrl?: string;
  imageCaption: string;
  author: string;
  tags: string[];
  isFeatured: boolean;
  isBreaking: boolean;
  sourceCitations?: Array<{ url: string; title: string }>;
  viewsCount: number;
  publishedAt: number;
  updatedAt: number;
}

interface NewsAdConfig {
  adsEnabled: boolean;
  adNetwork: string;
  topBannerHtml?: string;
  nativeBannerHtml?: string;
  wideBannerHtml?: string;
  bottomBannerHtml?: string;
}

interface NewsPortalViewProps {
  isStandalone: boolean;
  adConfig: NewsAdConfig | null;
  onGoDownloader: () => void;
  onGoApps: () => void;
}

function formatBanglaDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('bn-BD', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function formatRelativeTime(ts: number): string {
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'এইমাত্র';
  if (diffMin < 60) return `${diffMin} মিনিট আগে`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} ঘণ্টা আগে`;
  return formatBanglaDate(ts);
}

function estimateReadMinutes(text: string): number {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}

function getSlugFromPathname(): string | null {
  if (typeof window === 'undefined') return null;
  const m = /^\/news\/([^/]+)\/?$/i.exec(window.location.pathname || '');
  return m ? decodeURIComponent(m[1]) : null;
}

function getCanonicalArticleUrl(slug: string): string {
  if (typeof window === 'undefined') return `https://twinghisabi.site/news/${encodeURIComponent(slug)}`;
  return `${window.location.origin}/news/${encodeURIComponent(slug)}`;
}

const NEWS_CACHE_KEY = 'twing_cache_news_v1';
const NEWS_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
interface CachedNewsSnapshot {
  posts: NewsPost[];
  breakingPosts: NewsPost[];
  trendingPosts: NewsPost[];
  categories: string[];
  at: number;
}
let memoryNewsCache: CachedNewsSnapshot | null = null;

function readNewsCache(): CachedNewsSnapshot | null {
  if (memoryNewsCache && memoryNewsCache.posts.length > 0) return memoryNewsCache;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(NEWS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.posts) || parsed.posts.length === 0) return null;
    if (Date.now() - Number(parsed.at || 0) > NEWS_CACHE_MAX_AGE_MS) return null;
    memoryNewsCache = parsed;
    return parsed;
  } catch {
    return null;
  }
}

function writeNewsCache(snapshot: Omit<CachedNewsSnapshot, 'at'>) {
  if (snapshot.posts.length === 0) return;
  const full: CachedNewsSnapshot = {
    posts: snapshot.posts.slice(0, 40),
    breakingPosts: snapshot.breakingPosts.slice(0, 8),
    trendingPosts: snapshot.trendingPosts.slice(0, 6),
    categories: snapshot.categories,
    at: Date.now(),
  };
  memoryNewsCache = full;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify(full));
  } catch {
    // ignore storage quota errors
  }
}

export const NewsPortalView: React.FC<NewsPortalViewProps> = ({
  isStandalone,
  adConfig,
  onGoDownloader,
  onGoApps,
}) => {
  const initialNewsCache = useMemo(() => readNewsCache(), []);
  const [posts, setPosts] = useState<NewsPost[]>(() => initialNewsCache?.posts || []);
  const [breakingPosts, setBreakingPosts] = useState<NewsPost[]>(() => initialNewsCache?.breakingPosts || []);
  const [trendingPosts, setTrendingPosts] = useState<NewsPost[]>(() => initialNewsCache?.trendingPosts || []);
  const [categories, setCategories] = useState<string[]>(() => initialNewsCache?.categories || []);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');
  const [loading, setLoading] = useState(() => !initialNewsCache);
  const [errorMsg, setErrorMsg] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const [activeSlug, setActiveSlug] = useState<string | null>(() => getSlugFromPathname());
  const [article, setArticle] = useState<NewsPost | null>(null);
  const [relatedPosts, setRelatedPosts] = useState<NewsPost[]>([]);
  const [articleLoading, setArticleLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [shareToast, setShareToast] = useState('');

  const showToast = (msg: string) => {
    setShareToast(msg);
    setTimeout(() => setShareToast(''), 2600);
  };

  const adsReady = Boolean(adConfig?.adsEnabled && adConfig.adNetwork !== 'none');

  // Keep popstate synced for back/forward navigation inside /news and /news/:slug
  useEffect(() => {
    const onPop = () => {
      setActiveSlug(getSlugFromPathname());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Load news feed with stale-while-revalidate protection
  useEffect(() => {
    let alive = true;
    const isDefaultFeed = selectedCategory === 'all' && !activeSearch;
    const params = new URLSearchParams();
    if (selectedCategory !== 'all') params.set('category', selectedCategory);
    if (activeSearch) params.set('q', activeSearch);
    params.set('limit', '60');

    // Only block UI with spinner if we don't already have cached articles to show
    if (!isDefaultFeed || posts.length === 0) {
      setLoading(true);
    }
    setErrorMsg('');

    fetch(`/api/news?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('খবর লোড করা যায়নি।'))))
      .then((data) => {
        if (!alive) return;
        const nextPosts: NewsPost[] = Array.isArray(data.posts) ? data.posts : [];
        const nextBreaking: NewsPost[] = Array.isArray(data.breakingPosts) ? data.breakingPosts : [];
        const nextTrending: NewsPost[] = Array.isArray(data.trendingPosts) ? data.trendingPosts : [];
        const cats: string[] = Array.isArray(data.allCategories) && data.allCategories.length > 0
          ? data.allCategories
          : Array.isArray(data.categories)
            ? data.categories
            : [];

        // Never overwrite valid default feed cache with an unexpectedly empty response
        if (isDefaultFeed && nextPosts.length === 0 && posts.length > 0) {
          return;
        }
        setPosts(nextPosts);
        if (nextBreaking.length > 0 || !isDefaultFeed) setBreakingPosts(nextBreaking);
        if (nextTrending.length > 0 || !isDefaultFeed) setTrendingPosts(nextTrending);
        if (cats.length > 0) setCategories(cats);
        if (isDefaultFeed && nextPosts.length > 0) {
          writeNewsCache({
            posts: nextPosts,
            breakingPosts: nextBreaking,
            trendingPosts: nextTrending,
            categories: cats,
          });
        }
      })
      .catch((err) => {
        if (!alive) return;
        // Preserve already-rendered stories during transient network errors
        if (posts.length === 0 || !isDefaultFeed) {
          setErrorMsg(err?.message || 'খবর লোড করতে সমস্যা হয়েছে।');
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, activeSearch, reloadTick]);

  // Load single article when activeSlug is set
  useEffect(() => {
    if (!activeSlug) {
      setArticle(null);
      setRelatedPosts([]);
      return;
    }
    let alive = true;
    setArticleLoading(true);
    setErrorMsg('');
    fetch(`/api/news/${encodeURIComponent(activeSlug)}`)
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data?.error || 'সংবাদটি পাওয়া যায়নি।');
        return data;
      })
      .then((data) => {
        if (!alive) return;
        setArticle(data.post || null);
        setRelatedPosts(Array.isArray(data.related) ? data.related : []);
        if (data.post?.title) {
          document.title = `${data.post.title} | TwingHisabi নিউজ`;
          const setMeta = (sel: string, attr: string, val: string) => {
            const el = document.querySelector(sel);
            if (el) el.setAttribute(attr, val);
          };
          const url = getCanonicalArticleUrl(data.post.slug);
          setMeta('meta[name="description"]', 'content', data.post.excerpt || data.post.title);
          setMeta('meta[property="og:title"]', 'content', data.post.title);
          setMeta('meta[property="og:description"]', 'content', data.post.excerpt || data.post.title);
          setMeta('meta[property="og:url"]', 'content', url);
          setMeta('link[rel="canonical"]', 'href', url);
        }
      })
      .catch((err) => {
        if (!alive) return;
        setArticle(null);
        setErrorMsg(err?.message || 'সংবাদটি লোড করতে সমস্যা হয়েছে।');
      })
      .finally(() => {
        if (alive) setArticleLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [activeSlug]);

  const openArticle = (post: NewsPost) => {
    setActiveSlug(post.slug);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({}, '', `/news/${encodeURIComponent(post.slug)}`);
    }
    trackPageVisit('twingsave', `/news/${post.slug}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const backToHome = (cat = 'all') => {
    setActiveSlug(null);
    setArticle(null);
    setSelectedCategory(cat);
    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({}, '', '/news');
    }
    document.title = 'TwingHisabi নিউজ — বাংলা ও বিশ্বের সর্বশেষ খবর';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const copyShare = async (text: string, key: string, msg = '✅ লিংক কপি হয়েছে — যেকোনো জায়গায় পেস্ট করুন!') => {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopiedKey(key);
      showToast(msg);
      setTimeout(() => setCopiedKey(''), 2200);
    } else {
      showToast('⚠️ কপি করা যায়নি, অনুগ্রহ করে ব্রাউজারের অ্যাড্রেস বার থেকে লিংক কপি করুন।');
    }
  };

  const renderShareBar = (post: NewsPost, compact = false) => {
    const shareUrl = getCanonicalArticleUrl(post.slug);
    const encUrl = encodeURIComponent(shareUrl);
    const encTitle = encodeURIComponent(post.title);
    const waText = encodeURIComponent(`${post.title}\n\n${post.excerpt || ''}\n\nপড়ুন: ${shareUrl}`);
    const caption = `📰 ${post.title}\n\n${post.excerpt || ''}\n\n👉 বিস্তারিত পড়ুন: ${shareUrl}\n\n#${(post.category || 'News').replace(/\s+/g, '_')} #TwingHisabiNews`;

    const btnSize = compact ? 'w-9 h-9 min-h-[36px] min-w-[36px]' : 'px-3 py-2 min-h-[40px] text-xs font-bold gap-1.5';

    return (
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <a
          href={`https://www.facebook.com/sharer/sharer.php?u=${encUrl}`}
          target="_blank"
          rel="noopener noreferrer"
          title="Facebook-এ শেয়ার করুন"
          className={`${btnSize} rounded-lg bg-[#1877F2] hover:opacity-90 text-white inline-flex items-center justify-center transition-opacity`}
        >
          <Globe className="w-4 h-4 shrink-0" />
          {!compact && <span>Facebook</span>}
        </a>
        <button
          type="button"
          onClick={() => copyShare(caption, `insta_${post.id}`, '✅ Instagram ক্যাপশন, হ্যাশট্যাগ ও লিংক কপি হয়েছে!')}
          title="Instagram ক্যাপশন ও লিংক কপি করুন"
          className={`${btnSize} rounded-lg bg-gradient-to-r from-[#833AB4] via-[#E1306C] to-[#F77737] hover:opacity-90 text-white inline-flex items-center justify-center cursor-pointer transition-opacity`}
        >
          {copiedKey === `insta_${post.id}` ? <Check className="w-4 h-4 shrink-0" /> : <Instagram className="w-4 h-4 shrink-0" />}
          {!compact && <span>{copiedKey === `insta_${post.id}` ? 'কপি হয়েছে!' : 'Instagram'}</span>}
        </button>
        <a
          href={`https://wa.me/?text=${waText}`}
          target="_blank"
          rel="noopener noreferrer"
          title="WhatsApp-এ শেয়ার করুন"
          className={`${btnSize} rounded-lg bg-[#25D366] hover:opacity-90 text-slate-950 inline-flex items-center justify-center transition-opacity`}
        >
          <MessageCircle className="w-4 h-4 shrink-0" />
          {!compact && <span>WhatsApp</span>}
        </a>
        <a
          href={`https://t.me/share/url?url=${encUrl}&text=${encTitle}`}
          target="_blank"
          rel="noopener noreferrer"
          title="Telegram-এ শেয়ার করুন"
          className={`${btnSize} rounded-lg bg-[#229ED9] hover:opacity-90 text-white inline-flex items-center justify-center transition-opacity`}
        >
          <Send className="w-4 h-4 shrink-0" />
          {!compact && <span>Telegram</span>}
        </a>
        <a
          href={`https://twitter.com/intent/tweet?url=${encUrl}&text=${encTitle}`}
          target="_blank"
          rel="noopener noreferrer"
          title="X (Twitter)-এ শেয়ার করুন"
          className={`${btnSize} rounded-lg bg-slate-900 hover:bg-slate-800 text-white inline-flex items-center justify-center transition-colors`}
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          {!compact && <span>X</span>}
        </a>
        {!compact && (
          <a
            href={`https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            title="LinkedIn-এ শেয়ার করুন"
            className={`${btnSize} rounded-lg bg-[#0A66C2] hover:opacity-90 text-white inline-flex items-center justify-center transition-opacity`}
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span>LinkedIn</span>
          </a>
        )}
        <button
          type="button"
          onClick={() => copyShare(shareUrl, `link_${post.id}`, '✅ সংবাদের সরাসরি লিংক কপি হয়েছে!')}
          title="লিংক কপি করুন"
          className={`${btnSize} rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 inline-flex items-center justify-center cursor-pointer transition-colors`}
        >
          {copiedKey === `link_${post.id}` ? <Check className="w-4 h-4 text-emerald-600 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
          {!compact && <span>{copiedKey === `link_${post.id}` ? 'কপি!' : 'লিংক কপি'}</span>}
        </button>
        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button
            type="button"
            onClick={() => navigator.share({ title: post.title, text: post.excerpt || post.title, url: shareUrl }).catch(() => {})}
            title="অন্য অ্যাপে শেয়ার করুন"
            className={`${btnSize} rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 inline-flex items-center justify-center cursor-pointer`}
          >
            <Share2 className="w-4 h-4 shrink-0" />
            {!compact && <span>আরও</span>}
          </button>
        )}
      </div>
    );
  };

  // Determine hero lead story + side stories (auto-rotates away from featured stories older than 8 hours)
  const leadStory = useMemo(() => {
    if (posts.length === 0) return null;
    const now = Date.now();
    const freshFeatured = posts.find((p) => p.isFeatured && now - p.publishedAt <= 8 * 60 * 60 * 1000);
    return freshFeatured || posts[0];
  }, [posts]);

  const sideStories = useMemo(() => {
    if (!leadStory) return [];
    return posts.filter((p) => p.id !== leadStory.id).slice(0, 4);
  }, [posts, leadStory]);

  const restStories = useMemo(() => {
    const used = new Set([leadStory?.id, ...sideStories.map((s) => s.id)].filter(Boolean));
    return posts.filter((p) => !used.has(p.id));
  }, [posts, leadStory, sideStories]);

  const todayBangla = useMemo(() => formatBanglaDate(Date.now()), []);

  const articleParagraphs = useMemo(() => {
    if (!article?.content) return [];
    return article.content
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [article]);

  return (
    <div className="bg-white min-h-screen w-full overflow-x-hidden text-slate-900 border-t-[3px] border-[#cc0000]">
      {/* Copy/Share Confirmation Toast */}
      {shareToast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] px-4 py-2.5 rounded-xl bg-slate-950 text-white text-xs sm:text-sm font-bold shadow-xl border border-slate-700 text-center"
        >
          {shareToast}
        </div>
      )}

      {/* Newspaper Masthead (navigation lives in the unified top header) */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-3 sm:pt-4 pb-3 border-b border-slate-200">
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs text-slate-500 hidden sm:block min-w-0">
            <div className="font-semibold text-slate-700">{todayBangla}</div>
            <div>বাংলা ও বিশ্বের সর্বশেষ সংবাদ</div>
          </div>

          <button
            type="button"
            onClick={() => backToHome('all')}
            className="flex flex-col items-start sm:items-center cursor-pointer group min-w-0"
          >
            <span className="font-news-serif text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-950 leading-none">
              TwingHisabi <span className="text-[#cc0000]">নিউজ</span>
            </span>
            <span className="text-[11px] text-slate-500 tracking-wide mt-1 sm:hidden">
              {todayBangla}
            </span>
            <span className="text-[11px] text-slate-500 tracking-wide mt-1 hidden sm:inline">
              সত্য, দ্রুত ও নির্ভুল সংবাদ
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="খবর খুঁজুন"
            className="px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span>খুঁজুন</span>
          </button>
        </div>

        {searchOpen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveSearch(searchInput.trim());
              setActiveSlug(null);
            }}
            className="mt-3 flex gap-2 max-w-xl sm:mx-auto"
          >
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="যেকোনো খবর, বিষয় বা লেখকের নাম লিখুন..."
              className="flex-1 min-w-0 px-3.5 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-[#cc0000]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#cc0000] hover:bg-red-700 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              খুঁজুন
            </button>
            {activeSearch && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setActiveSearch('');
                }}
                className="px-2.5 py-2 rounded-lg border border-slate-300 text-slate-600 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </form>
        )}
      </div>

      {/* Sticky Category Bar */}
      <nav className="sticky top-[98px] z-30 bg-white/95 backdrop-blur border-b-2 border-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => backToHome('all')}
            className={`px-3 py-3 text-sm font-bold whitespace-nowrap shrink-0 border-b-2 -mb-[2px] cursor-pointer transition-colors ${
              selectedCategory === 'all' && !activeSlug
                ? 'border-[#cc0000] text-[#cc0000]'
                : 'border-transparent text-slate-800 hover:text-[#cc0000]'
            }`}
          >
            সর্বশেষ
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => backToHome(cat)}
              className={`px-3 py-3 text-sm font-semibold whitespace-nowrap shrink-0 border-b-2 -mb-[2px] cursor-pointer transition-colors ${
                selectedCategory === cat && !activeSlug
                  ? 'border-[#cc0000] text-[#cc0000] font-bold'
                  : 'border-transparent text-slate-700 hover:text-[#cc0000]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </nav>

      {/* Breaking News Ticker */}
      {breakingPosts.length > 0 && !activeSlug && (
        <div className="bg-slate-950 text-white border-b border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-3 py-2 overflow-x-auto [scrollbar-width:none]">
            <span className="inline-flex items-center gap-1 bg-[#cc0000] text-white px-2.5 py-0.5 text-xs font-bold shrink-0">
              <Zap className="w-3 h-3" />
              <span>ব্রেকিং</span>
            </span>
            <div className="flex items-center gap-5 whitespace-nowrap">
              {breakingPosts.map((bp) => (
                <button
                  key={bp.id}
                  type="button"
                  onClick={() => openArticle(bp)}
                  className="text-xs sm:text-sm font-semibold text-slate-100 hover:text-amber-300 transition-colors cursor-pointer"
                >
                  {bp.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Ad Slot 1 — Top Leaderboard (Desktop 468x60 / Mobile 320x50) */}
      {adsReady && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4">
          {adConfig?.wideBannerHtml && (
            <div className="hidden sm:block">
              <SafeAdSlot
                slotKey="wide"
                htmlSnippet={adConfig.wideBannerHtml}
                slotLabel="Advertisement"
                minHeight={64}
                maxWidth={500}
                eager
                isStandalone={isStandalone}
                renderMode="iframe"
              />
            </div>
          )}
          {adConfig?.topBannerHtml && (
            <div className="sm:hidden">
              <SafeAdSlot
                slotKey="top"
                htmlSnippet={adConfig.topBannerHtml}
                slotLabel="Advertisement"
                minHeight={54}
                maxWidth={352}
                eager
                isStandalone={isStandalone}
                renderMode="iframe"
              />
            </div>
          )}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* ================= FULL ARTICLE READING VIEW ================= */}
        {activeSlug ? (
          articleLoading ? (
            <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#cc0000]" />
              <span className="text-sm font-semibold">সংবাদ লোড হচ্ছে...</span>
            </div>
          ) : !article ? (
            <div className="py-16 text-center max-w-md mx-auto">
              <Newspaper className="w-10 h-10 text-slate-400 mx-auto mb-3" />
              <h2 className="font-news-serif text-xl font-bold text-slate-900 mb-2">সংবাদটি পাওয়া যায়নি</h2>
              <p className="text-sm text-slate-600 mb-5">{errorMsg || 'এই লিংকটির সংবাদ মুছে ফেলা হয়েছে অথবা প্রকাশিত নয়।'}</p>
              <button
                type="button"
                onClick={() => backToHome('all')}
                className="px-5 py-2.5 rounded-lg bg-[#cc0000] text-white text-sm font-bold cursor-pointer"
              >
                সকল সংবাদ দেখুন
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <article className="lg:col-span-8 min-w-0">
                {/* Breadcrumb */}
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-4">
                  <button
                    type="button"
                    onClick={() => backToHome('all')}
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-[#cc0000] font-semibold cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>প্রচ্ছদ</span>
                  </button>
                  <span>/</span>
                  <button
                    type="button"
                    onClick={() => backToHome(article.category)}
                    className="text-[#cc0000] font-bold hover:underline cursor-pointer"
                  >
                    {article.category}
                  </button>
                </div>

                {/* Headline */}
                <h1 className="font-news-serif text-2xl sm:text-4xl font-extrabold text-slate-950 leading-[1.35] mb-3">
                  {article.title}
                </h1>

                {article.excerpt && (
                  <p className="text-base sm:text-lg text-slate-700 leading-relaxed mb-4 border-l-4 border-[#cc0000] pl-3.5">
                    {article.excerpt}
                  </p>
                )}

                {/* Author / Date / Views / Read time */}
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-600 pb-4 mb-4 border-b border-slate-200">
                  <span className="font-bold text-slate-900">{article.author || 'TwingHisabi ডেস্ক'}</span>
                  <span aria-hidden="true">·</span>
                  <span>প্রকাশ: {formatBanglaDate(article.publishedAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {estimateReadMinutes(article.content)} মিনিট পড়া
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                    {article.viewsCount || 1} পাঠক
                  </span>
                </div>

                {/* Top Share Bar */}
                <div className="mb-5">{renderShareBar(article)}</div>

                {/* Hero News Photocard — baked TWING NEWS logo (never cropped!) + golden headline banner */}
                <figure className="mb-6">
                  <NewsPhotoCard
                    title={article.title}
                    category={article.category}
                    imageUrl={article.coverImageUrl}
                    cleanImageUrl={article.cleanImageUrl}
                    variant="crimson"
                    size="lead"
                    headingTag="h2"
                    isBreaking={article.isBreaking}
                  />
                  {article.imageCaption && (
                    <figcaption className="mt-2 text-xs text-slate-500 border-b border-slate-100 pb-2">
                      {article.imageCaption}
                    </figcaption>
                  )}
                </figure>

                {/* In-Article Ad 1 — Right below hero photo */}
                {adsReady && adConfig?.topBannerHtml && (
                  <SafeAdSlot
                    slotKey="top"
                    htmlSnippet={adConfig.topBannerHtml}
                    slotLabel="Advertisement"
                    minHeight={54}
                    maxWidth={352}
                    eager
                    isStandalone={isStandalone}
                    renderMode="iframe"
                    className="my-5"
                  />
                )}

                {/* Article Body with one gentle in-article native ad after paragraph 2 */}
                <div className="space-y-5 text-[17px] leading-[1.9] text-slate-800 font-normal">
                  {articleParagraphs.map((para, idx) => (
                    <React.Fragment key={idx}>
                      <p>{para}</p>
                      {adsReady &&
                        idx === 1 &&
                        articleParagraphs.length >= 3 &&
                        adConfig?.nativeBannerHtml && (
                          <SafeAdSlot
                            slotKey="native"
                            htmlSnippet={adConfig.nativeBannerHtml}
                            slotLabel="Sponsored"
                            minHeight={100}
                            maxWidth={728}
                            isStandalone={isStandalone}
                            renderMode={isStandalone ? 'inline-native' : 'iframe'}
                            className="my-7"
                          />
                        )}
                    </React.Fragment>
                  ))}
                </div>

                {/* Tags (plain inline typography, zero pills) */}
                {article.tags && article.tags.length > 0 && (
                  <div className="mt-8 pt-4 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <span className="font-bold text-slate-900">বিষয়:</span>
                    {article.tags.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setSearchInput(t);
                          setActiveSearch(t);
                          backToHome('all');
                        }}
                        className="text-slate-700 hover:text-[#cc0000] hover:underline cursor-pointer"
                      >
                        #{t}
                      </button>
                    ))}
                  </div>
                )}

                {/* Grounded Source References (for AI-researched articles) */}
                {article.sourceCitations && article.sourceCitations.length > 0 && (
                  <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-600">
                    <span className="font-bold text-slate-800 mr-2">তথ্যসূত্র:</span>
                    <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
                      {article.sourceCitations.slice(0, 5).map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-700 hover:text-[#cc0000] hover:underline truncate max-w-[260px]"
                        >
                          {src.title || src.url}
                        </a>
                      ))}
                    </span>
                  </div>
                )}

                {/* Bottom Share Bar */}
                <div className="mt-6 pt-5 border-t border-slate-200">
                  <div className="text-sm font-bold text-slate-900 mb-3">খবরটি শেয়ার করুন:</div>
                  {renderShareBar(article)}
                </div>

                {/* End-of-Article Native Ad */}
                {adsReady && adConfig?.nativeBannerHtml && (
                  <SafeAdSlot
                    slotKey="native"
                    htmlSnippet={adConfig.nativeBannerHtml}
                    slotLabel="Sponsored"
                    minHeight={100}
                    maxWidth={728}
                    isStandalone={isStandalone}
                    renderMode={isStandalone ? 'inline-native' : 'iframe'}
                    className="my-8"
                  />
                )}

                {/* Related News */}
                {relatedPosts.length > 0 && (
                  <section className="mt-8 pt-6 border-t-2 border-slate-900">
                    <h2 className="font-news-serif text-xl font-bold text-slate-950 mb-4 flex items-center gap-2">
                      <span className="w-1.5 h-5 bg-[#cc0000] inline-block" />
                      <span>আরও পড়ুন</span>
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
                      {relatedPosts.map((rp, rpIdx) => (
                        <article
                          key={rp.id}
                          onClick={() => openArticle(rp)}
                          className="cursor-pointer group border-b sm:border-b-0 border-slate-200 pb-4 sm:pb-0"
                        >
                          <NewsPhotoCard
                            title={rp.title}
                            category={rp.category}
                            imageUrl={rp.coverImageUrl}
                            cleanImageUrl={rp.cleanImageUrl}
                            variant={rpIdx % 2 === 0 ? 'crimson' : 'overlay'}
                            size="related"
                            headingTag="h3"
                            isBreaking={rp.isBreaking}
                            className="mb-2"
                          />
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="font-bold text-[#cc0000]">{rp.category}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(rp.publishedAt)}</span>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}
              </article>

              {/* Article Sidebar — Most Read first, then one clean sponsored slot */}
              <aside className="lg:col-span-4 space-y-6">
                {trendingPosts.length > 0 && (
                  <div className="border-t-2 border-slate-900 pt-3">
                    <h3 className="font-news-serif text-lg font-bold text-slate-950 mb-3">সর্বাধিক পঠিত</h3>
                    <ol className="divide-y divide-slate-200">
                      {trendingPosts.map((tp, idx) => (
                        <li key={tp.id} className="py-3">
                          <button
                            type="button"
                            onClick={() => openArticle(tp)}
                            className="flex items-start gap-3 text-left w-full cursor-pointer group"
                          >
                            <span className="font-news-serif text-2xl font-extrabold text-slate-300 group-hover:text-[#cc0000] leading-none w-6 shrink-0">
                              {idx + 1}
                            </span>
                            <span className="font-news-serif text-sm font-bold text-slate-900 group-hover:text-[#cc0000] leading-snug">
                              {tp.title}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                {adsReady && adConfig?.bottomBannerHtml && (
                  <div className="lg:sticky lg:top-20">
                    <SafeAdSlot
                      slotKey="bottom"
                      htmlSnippet={adConfig.bottomBannerHtml}
                      slotLabel="Sponsored"
                      minHeight={254}
                      maxWidth={336}
                      isStandalone={isStandalone}
                      renderMode="iframe"
                    />
                  </div>
                )}
              </aside>
            </div>
          )
        ) : (
          /* ================= FRONT PAGE (PROTHOM ALO–STYLE GRID) ================= */
          <>
            {activeSearch && (
              <div className="mb-5 pb-3 border-b border-slate-200 flex items-center justify-between">
                <p className="text-sm text-slate-700">
                  “<span className="font-bold text-slate-950">{activeSearch}</span>” অনুসন্ধানের ফলাফল ({posts.length}টি)
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setActiveSearch('');
                  }}
                  className="text-xs font-bold text-[#cc0000] hover:underline cursor-pointer"
                >
                  ফিল্টার মুছুন
                </button>
              </div>
            )}

            {loading && posts.length === 0 ? (
              <div className="py-20 flex flex-col items-center justify-center text-slate-500 gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-[#cc0000]" />
                <span className="text-sm font-semibold">সর্বশেষ খবর লোড হচ্ছে...</span>
              </div>
            ) : errorMsg && posts.length === 0 ? (
              <div className="py-16 text-center max-w-md mx-auto space-y-3">
                <Newspaper className="w-12 h-12 text-slate-300 mx-auto" />
                <h2 className="font-news-serif text-xl font-bold text-slate-900">
                  খবর লোড করতে সাময়িক সমস্যা হয়েছে
                </h2>
                <p className="text-sm text-slate-600">{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => setReloadTick((t) => t + 1)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#cc0000] hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>আবার চেষ্টা করুন</span>
                </button>
              </div>
            ) : posts.length === 0 ? (
              <div className="py-16 text-center max-w-md mx-auto space-y-3">
                <Newspaper className="w-12 h-12 text-slate-300 mx-auto" />
                <h2 className="font-news-serif text-xl font-bold text-slate-900">
                  {activeSearch || selectedCategory !== 'all'
                    ? 'এই বিভাগ বা সার্চে কোনো খবর পাওয়া যায়নি'
                    : 'নতুন সংবাদ প্রস্তুত হচ্ছে'}
                </h2>
                <p className="text-sm text-slate-600">
                  {activeSearch || selectedCategory !== 'all'
                    ? 'সব খবর দেখতে ফিল্টার মুছে ফেলুন।'
                    : 'একটু পর আবার চেষ্টা করুন।'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSearchInput('');
                    setActiveSearch('');
                    setReloadTick((t) => t + 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{activeSearch || selectedCategory !== 'all' ? 'সব খবর দেখুন' : 'রিফ্রেশ করুন'}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-8">
                {/* Lead Story + Side Headlines */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-8 border-b border-slate-200">
                  {leadStory && (
                    <article
                      onClick={() => openArticle(leadStory)}
                      className="lg:col-span-7 cursor-pointer group lg:border-r lg:border-slate-200 lg:pr-6"
                    >
                      <NewsPhotoCard
                        title={leadStory.title}
                        category={leadStory.category}
                        imageUrl={leadStory.coverImageUrl}
                        cleanImageUrl={leadStory.cleanImageUrl}
                        variant="crimson"
                        size="lead"
                        headingTag="h1"
                        isBreaking={leadStory.isBreaking && Date.now() - leadStory.publishedAt <= 6 * 60 * 60 * 1000}
                        className="mb-3"
                      />
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
                        <span className="font-bold text-[#cc0000]">{leadStory.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(leadStory.publishedAt)}</span>
                      </div>
                      <p className="text-sm sm:text-base text-slate-600 leading-relaxed line-clamp-3">
                        {leadStory.excerpt}
                      </p>
                    </article>
                  )}

                  {/* Stacked Side Headlines */}
                  <div className="lg:col-span-5 divide-y divide-slate-200">
                    {sideStories.map((story) => (
                      <article
                        key={story.id}
                        onClick={() => openArticle(story)}
                        className="py-4 first:pt-0 last:pb-0 flex gap-3.5 cursor-pointer group"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="text-[11px] text-slate-500 mb-1">
                            <span className="font-bold text-[#cc0000]">{story.category}</span>
                            <span className="mx-1.5">·</span>
                            <span>{formatRelativeTime(story.publishedAt)}</span>
                          </div>
                          <h2 className="font-news-serif text-base sm:text-[17px] font-bold text-slate-900 group-hover:text-[#cc0000] leading-snug line-clamp-3">
                            {story.title}
                          </h2>
                        </div>
                        {(story.cleanImageUrl || story.coverImageUrl) && <MiniNewsThumb story={story} />}
                      </article>
                    ))}
                  </div>
                </section>

                {/* Ad Slot 2 — High-Visibility Native In-Feed Banner */}
                {adsReady && adConfig?.nativeBannerHtml && (
                  <SafeAdSlot
                    slotKey="native"
                    htmlSnippet={adConfig.nativeBannerHtml}
                    slotLabel="Sponsored"
                    minHeight={100}
                    maxWidth={728}
                    eager
                    isStandalone={isStandalone}
                    renderMode={isStandalone ? 'inline-native' : 'iframe'}
                  />
                )}

                {/* Main Grid + Most Read Sidebar */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  <div className="lg:col-span-8 space-y-8">
                    {restStories.length > 0 && (
                      <section>
                        <h2 className="font-news-serif text-xl font-bold text-slate-950 mb-4 pb-2 border-b-2 border-slate-900 flex items-center gap-2">
                          <span className="w-1.5 h-5 bg-[#cc0000] inline-block" />
                          <span>{selectedCategory === 'all' ? 'আরও সংবাদ' : selectedCategory}</span>
                        </h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                          {restStories.map((story, idx) => (
                            <React.Fragment key={story.id}>
                              <article
                                onClick={() => openArticle(story)}
                                className="cursor-pointer group border-b border-slate-200 pb-5"
                              >
                                <NewsPhotoCard
                                  title={story.title}
                                  category={story.category}
                                  imageUrl={story.coverImageUrl}
                                  cleanImageUrl={story.cleanImageUrl}
                                  variant={idx % 2 === 0 ? 'overlay' : 'crimson'}
                                  size="grid"
                                  headingTag="h3"
                                  isBreaking={story.isBreaking}
                                  className="mb-2.5"
                                />
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1">
                                  <span className="font-bold text-[#cc0000]">{story.category}</span>
                                  <span>·</span>
                                  <span>{formatRelativeTime(story.publishedAt)}</span>
                                </div>
                                <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 mb-2.5">
                                  {story.excerpt}
                                </p>
                                <div onClick={(e) => e.stopPropagation()}>
                                  {renderShareBar(story, true)}
                                </div>
                              </article>

                              {/* Gentle Mid-Feed Sponsored slot every 6 articles */}
                              {adsReady && (idx + 1) % 6 === 0 && (
                                <div className="sm:col-span-2 py-3">
                                  {adConfig?.wideBannerHtml ? (
                                    <SafeAdSlot
                                      slotKey="wide"
                                      htmlSnippet={adConfig.wideBannerHtml}
                                      slotLabel="Sponsored"
                                      minHeight={64}
                                      maxWidth={500}
                                      isStandalone={isStandalone}
                                      renderMode="iframe"
                                    />
                                  ) : adConfig?.topBannerHtml ? (
                                    <SafeAdSlot
                                      slotKey="top"
                                      htmlSnippet={adConfig.topBannerHtml}
                                      slotLabel="Sponsored"
                                      minHeight={54}
                                      maxWidth={352}
                                      isStandalone={isStandalone}
                                      renderMode="iframe"
                                    />
                                  ) : null}
                                </div>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      </section>
                    )}
                  </div>

                  {/* Sidebar — Most Read first, then one clean sticky sponsored slot */}
                  <aside className="lg:col-span-4 space-y-6">
                    {trendingPosts.length > 0 && (
                      <div className="border-t-2 border-slate-900 pt-3">
                        <h3 className="font-news-serif text-lg font-bold text-slate-950 mb-3 flex items-center gap-2">
                          <span className="w-1.5 h-4 bg-[#cc0000] inline-block" />
                          <span>সর্বাধিক পঠিত</span>
                        </h3>
                        <ol className="divide-y divide-slate-200">
                          {trendingPosts.map((tp, idx) => (
                            <li key={tp.id} className="py-3">
                              <button
                                type="button"
                                onClick={() => openArticle(tp)}
                                className="flex items-start gap-3 text-left w-full cursor-pointer group"
                              >
                                <span className="font-news-serif text-2xl font-extrabold text-slate-300 group-hover:text-[#cc0000] leading-none w-6 shrink-0">
                                  {idx + 1}
                                </span>
                                <span className="font-news-serif text-sm font-bold text-slate-900 group-hover:text-[#cc0000] leading-snug">
                                  {tp.title}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {adsReady && adConfig?.bottomBannerHtml && (
                      <div className="lg:sticky lg:top-20">
                        <SafeAdSlot
                          slotKey="bottom"
                          htmlSnippet={adConfig.bottomBannerHtml}
                          slotLabel="Sponsored"
                          minHeight={254}
                          maxWidth={336}
                          isStandalone={isStandalone}
                          renderMode="iframe"
                        />
                      </div>
                    )}
                  </aside>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Ad Banner before Footer */}
      {adsReady && adConfig?.bottomBannerHtml && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-8">
          <SafeAdSlot
            slotKey="bottom"
            htmlSnippet={adConfig.bottomBannerHtml}
            slotLabel="Advertisement"
            minHeight={254}
            maxWidth={336}
            isStandalone={isStandalone}
            renderMode="iframe"
          />
        </div>
      )}
    </div>
  );
};
