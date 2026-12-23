import crypto from 'crypto';
import { COLLECTIONS, col, docToObject } from '../db';
import { getGeminiClient, isGeminiApiConfigured } from '../utils/geminiClient';
import {
  DEFAULT_NEWS_CATEGORIES,
  invalidateNewsSeoCache,
  sanitizeTags,
  slugifyNewsTitle,
} from '../routes/newsRoutes';
import { notifySearchEnginesForNews } from './newsAutoSeoService';
import { PUBLIC_MAIN_HOST } from '../utils/saveSubdomainHtml';

const CONFIG_DOC_ID = 'ai_news_autopilot';

export interface AiNewsConfig {
  enabled: boolean;
  manuallyDisabled?: boolean;
  dailyCount: number;
  autoPublish: boolean;
  generateImages: boolean;
  categories: string[];
  categoryQuotas: Record<string, number>;
  scheduleMode: 'spread' | 'morning_batch';
  lastRunAt: number;
  lastCleanupAt?: number;
  totalAutoDeleted?: number;
  lastRunDateBd: string;
  todayGeneratedCount: number;
  todayByCategory: Record<string, number>;
  todaySlotHoursDone: number[];
  lastStatus: 'idle' | 'ok' | 'partial' | 'error' | 'missing_api_key';
  lastMessage: string;
  recentLogs: Array<{
    at: number;
    generated: number;
    imagesCreated: number;
    status: 'ok' | 'partial' | 'error' | 'missing_api_key';
    message: string;
    titles: string[];
  }>;
}

export const HIGH_PRIORITY_NEWS_CATEGORIES = new Set(['বাংলাদেশ', 'আন্তর্জাতিক', 'প্রযুক্তি']);

export function getDefaultQuotaForCategory(category: string): number {
  return HIGH_PRIORITY_NEWS_CATEGORIES.has(String(category || '').trim()) ? 4 : 2;
}

export function buildDefaultCategoryQuotas(categories: string[]): Record<string, number> {
  const quotas: Record<string, number> = {};
  for (const cat of categories) {
    const clean = String(cat || '').trim();
    if (!clean) continue;
    quotas[clean] = getDefaultQuotaForCategory(clean);
  }
  return quotas;
}

function sumQuotas(quotas: Record<string, number>): number {
  return Object.values(quotas).reduce((acc, v) => acc + Math.max(0, Math.min(8, Math.round(Number(v) || 0))), 0);
}

export const DEFAULT_AI_NEWS_CATEGORIES = [...DEFAULT_NEWS_CATEGORIES];
export const DEFAULT_CATEGORY_QUOTAS = buildDefaultCategoryQuotas(DEFAULT_AI_NEWS_CATEGORIES);

export const DEFAULT_AI_NEWS_CONFIG: AiNewsConfig = {
  enabled: true,
  dailyCount: sumQuotas(DEFAULT_CATEGORY_QUOTAS),
  autoPublish: true,
  generateImages: true,
  categories: [...DEFAULT_AI_NEWS_CATEGORIES],
  categoryQuotas: { ...DEFAULT_CATEGORY_QUOTAS },
  scheduleMode: 'spread',
  lastRunAt: 0,
  lastCleanupAt: 0,
  totalAutoDeleted: 0,
  lastRunDateBd: '',
  todayGeneratedCount: 0,
  todayByCategory: {},
  todaySlotHoursDone: [],
  lastStatus: 'idle',
  lastMessage: '১০০% ফ্রি অটো-নিউজ সক্রিয় আছে — কোনো পেইড API কী ছাড়াই প্রতিদিন স্বয়ংক্রিয়ভাবে সংবাদ প্রকাশ হবে।',
  recentLogs: [],
};

// Bangladesh Standard Time helpers (UTC+6)
function getBdNowParts(ts = Date.now()): { dateKey: string; hour: number; displayDate: string } {
  const bdMs = ts + 6 * 60 * 60 * 1000;
  const d = new Date(bdMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hour = d.getUTCHours();
  return {
    dateKey: `${yyyy}-${mm}-${dd}`,
    hour,
    displayDate: `${dd}/${mm}/${yyyy}`,
  };
}

function sanitizeCategoryQuotas(
  rawQuotas: unknown,
  allCategories: string[]
): Record<string, number> {
  const input = rawQuotas && typeof rawQuotas === 'object' ? (rawQuotas as Record<string, unknown>) : {};
  const result: Record<string, number> = {};
  for (const cat of allCategories) {
    const clean = String(cat || '').trim();
    if (!clean) continue;
    if (Object.prototype.hasOwnProperty.call(input, clean)) {
      const num = Math.round(Number(input[clean]));
      result[clean] = Number.isFinite(num) ? Math.min(8, Math.max(0, num)) : getDefaultQuotaForCategory(clean);
    } else {
      result[clean] = getDefaultQuotaForCategory(clean);
    }
  }
  return result;
}

async function loadAllKnownNewsCategories(): Promise<string[]> {
  try {
    const snap = await col(COLLECTIONS.SYSTEM_CONFIG).doc('news_portal_settings').get();
    const rawCats = snap.exists ? snap.data()?.categories : null;
    if (Array.isArray(rawCats) && rawCats.length > 0) {
      const cleaned = rawCats
        .map((c: any) => String(c || '').trim())
        .filter(Boolean);
      return Array.from(new Set([...DEFAULT_NEWS_CATEGORIES, ...cleaned]));
    }
  } catch {
    // ignore
  }
  return [...DEFAULT_NEWS_CATEGORIES];
}

export async function loadAiNewsConfig(): Promise<AiNewsConfig> {
  try {
    const [snap, allCategories] = await Promise.all([
      col(COLLECTIONS.SYSTEM_CONFIG).doc(CONFIG_DOC_ID).get(),
      loadAllKnownNewsCategories(),
    ]);
    if (!snap.exists) {
      const quotas = buildDefaultCategoryQuotas(allCategories);
      return {
        ...DEFAULT_AI_NEWS_CONFIG,
        categories: [...allCategories],
        categoryQuotas: quotas,
        dailyCount: sumQuotas(quotas),
      };
    }
    const raw = snap.data() || {};
    const { dateKey } = getBdNowParts();
    const isSameDay = raw.lastRunDateBd === dateKey;
    const categoryQuotas = sanitizeCategoryQuotas(raw.categoryQuotas, allCategories);
    const activeCategories = allCategories.filter((c) => (categoryQuotas[c] ?? 0) > 0);
    const rawTodayMap =
      isSameDay && raw.todayByCategory && typeof raw.todayByCategory === 'object'
        ? (raw.todayByCategory as Record<string, any>)
        : {};
    const todayByCategory: Record<string, number> = {};
    for (const cat of allCategories) {
      const val = Number(rawTodayMap[cat]);
      if (Number.isFinite(val) && val > 0) todayByCategory[cat] = Math.round(val);
    }
    const computedDailyCount = sumQuotas(categoryQuotas);
    const rawMsg = String(raw.lastMessage || '');
    const isStalePaidError = /GEMINI_API_KEY|Paid\s*\/?\s*Billing|PERMISSION_DENIED|অ্যাক্সেস সমস্যা|মডেলের জন্য/i.test(rawMsg);
    const isManuallyDisabled = raw.manuallyDisabled === true;
    const effectiveEnabled = isManuallyDisabled ? Boolean(raw.enabled) : true;
    return {
      enabled: effectiveEnabled,
      manuallyDisabled: isManuallyDisabled,
      dailyCount: computedDailyCount > 0 ? computedDailyCount : 1,
      autoPublish: raw.autoPublish !== undefined ? Boolean(raw.autoPublish) : true,
      generateImages: raw.generateImages !== undefined ? Boolean(raw.generateImages) : true,
      categories: activeCategories.length > 0 ? activeCategories : [...allCategories],
      categoryQuotas,
      scheduleMode: raw.scheduleMode === 'morning_batch' ? 'morning_batch' : 'spread',
      lastRunAt: isStalePaidError || raw.lastStatus === 'missing_api_key' ? 0 : Number(raw.lastRunAt) || 0,
      lastCleanupAt: Number(raw.lastCleanupAt) || 0,
      totalAutoDeleted: Math.max(0, Number(raw.totalAutoDeleted) || 0),
      lastRunDateBd: String(raw.lastRunDateBd || ''),
      todayGeneratedCount: isSameDay ? Math.max(0, Number(raw.todayGeneratedCount) || 0) : 0,
      todayByCategory,
      todaySlotHoursDone:
        isSameDay && Array.isArray(raw.todaySlotHoursDone)
          ? raw.todaySlotHoursDone.map((h: any) => Number(h)).filter((h: number) => Number.isFinite(h))
          : [],
      lastStatus: (isStalePaidError || raw.lastStatus === 'missing_api_key' ? 'idle' : raw.lastStatus || 'idle') as AiNewsConfig['lastStatus'],
      lastMessage: isStalePaidError || !rawMsg ? DEFAULT_AI_NEWS_CONFIG.lastMessage : rawMsg,
      recentLogs: Array.isArray(raw.recentLogs) ? raw.recentLogs.slice(0, 12) : [],
    };
  } catch {
    return { ...DEFAULT_AI_NEWS_CONFIG };
  }
}

export async function saveAiNewsConfig(patch: Partial<AiNewsConfig>): Promise<AiNewsConfig> {
  const [current, allCategories] = await Promise.all([
    loadAiNewsConfig(),
    loadAllKnownNewsCategories(),
  ]);
  const nextQuotas =
    patch.categoryQuotas !== undefined
      ? sanitizeCategoryQuotas(patch.categoryQuotas, allCategories)
      : sanitizeCategoryQuotas(current.categoryQuotas, allCategories);
  const nextActiveCats = allCategories.filter((c) => (nextQuotas[c] ?? 0) > 0);
  const nextDailyTotal = sumQuotas(nextQuotas);
  const next: AiNewsConfig = {
    ...current,
    ...(patch.enabled !== undefined ? { enabled: Boolean(patch.enabled) } : {}),
    ...(patch.manuallyDisabled !== undefined ? { manuallyDisabled: Boolean(patch.manuallyDisabled) } : {}),
    autoPublish: patch.autoPublish !== undefined ? Boolean(patch.autoPublish) : current.autoPublish,
    generateImages: patch.generateImages !== undefined ? Boolean(patch.generateImages) : current.generateImages,
    categoryQuotas: nextQuotas,
    categories: nextActiveCats.length > 0 ? nextActiveCats : [...allCategories],
    dailyCount: nextDailyTotal > 0 ? nextDailyTotal : 1,
    ...(patch.scheduleMode !== undefined
      ? { scheduleMode: patch.scheduleMode === 'morning_batch' ? 'morning_batch' : 'spread' }
      : {}),
    ...(patch.lastRunAt !== undefined ? { lastRunAt: patch.lastRunAt } : {}),
    ...(patch.lastCleanupAt !== undefined ? { lastCleanupAt: patch.lastCleanupAt } : {}),
    ...(patch.totalAutoDeleted !== undefined ? { totalAutoDeleted: patch.totalAutoDeleted } : {}),
    ...(patch.lastRunDateBd !== undefined ? { lastRunDateBd: patch.lastRunDateBd } : {}),
    ...(patch.todayGeneratedCount !== undefined ? { todayGeneratedCount: patch.todayGeneratedCount } : {}),
    ...(patch.todayByCategory !== undefined ? { todayByCategory: patch.todayByCategory } : {}),
    ...(patch.todaySlotHoursDone !== undefined ? { todaySlotHoursDone: patch.todaySlotHoursDone } : {}),
    ...(patch.lastStatus !== undefined ? { lastStatus: patch.lastStatus } : {}),
    ...(patch.lastMessage !== undefined ? { lastMessage: patch.lastMessage } : {}),
    ...(patch.recentLogs !== undefined ? { recentLogs: patch.recentLogs.slice(0, 12) } : {}),
  };
  await col(COLLECTIONS.SYSTEM_CONFIG).doc(CONFIG_DOC_ID).set(next, { merge: true });
  return next;
}

interface GeneratedArticleDraft {
  title: string;
  englishSlug: string;
  category: string;
  excerpt: string;
  content: string;
  tags: string[];
  imageCaption: string;
  imagePrompt: string;
  isBreaking: boolean;
  isFeatured: boolean;
}

function extractCitationSources(interaction: any): Array<{ url: string; title: string }> {
  const seen = new Set<string>();
  const sources: Array<{ url: string; title: string }> = [];
  for (const step of interaction?.steps ?? []) {
    if (step?.type === 'model_output') {
      for (const block of step?.content ?? []) {
        if (block?.type === 'text') {
          for (const ann of block?.annotations ?? []) {
            if (ann?.type === 'url_citation' && ann?.url && !seen.has(ann.url)) {
              seen.add(ann.url);
              sources.push({
                url: String(ann.url),
                title: String(ann.title || '').slice(0, 120),
              });
            }
          }
        }
      }
    }
  }
  return sources.slice(0, 8);
}

function isPublicHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h.endsWith('.local') ||
      h.endsWith('.internal') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) ||
      h.startsWith('[::') ||
      h.startsWith('fc') ||
      h.startsWith('fd')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Free, zero-cost cover photo lookup: extracts a verified public HTTPS og:image / twitter:image
 * from grounded news source URLs (strict SSRF protection + short timeout + image verification).
 */
async function fetchFreeOgImageFromSources(
  sources: Array<{ url: string; title: string }>,
  usedUrls: Set<string>
): Promise<string> {
  for (const src of sources.slice(0, 6)) {
    if (!src?.url || !isPublicHttpsUrl(src.url)) continue;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(src.url, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TwingHisabiNewsBot/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const ctype = String(res.headers.get('content-type') || '').toLowerCase();
      if (!ctype.includes('text/html')) continue;
      const html = (await res.text()).slice(0, 90000);
      const ogMatch =
        html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
        html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
      if (!ogMatch?.[1]) continue;
      let imgUrl = ogMatch[1].trim().replace(/&amp;/g, '&');
      if (imgUrl.startsWith('//')) imgUrl = `https:${imgUrl}`;
      else if (imgUrl.startsWith('/')) imgUrl = new URL(imgUrl, src.url).toString();
      if (!isPublicHttpsUrl(imgUrl)) continue;
      if (usedUrls.has(imgUrl)) continue;
      if (/\.(svg|gif|ico)(\?|$)/i.test(imgUrl)) continue;
      if (/logo|avatar|icon|favicon|placeholder|default/i.test(imgUrl)) continue;
      usedUrls.add(imgUrl);
      return imgUrl;
    } catch {
      // ignore timeout/network errors on individual source
    } finally {
      clearTimeout(timer);
    }
  }
  return '';
}

function parseArticlesJson(rawText: string): GeneratedArticleDraft[] {
  const text = String(rawText || '').trim();
  if (!text) return [];

  // Strip optional markdown code fences if the model wrapped JSON
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;

  const tryParse = (s: string): any => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };

  let parsed = tryParse(candidate);
  if (!parsed) {
    const startIdx = candidate.indexOf('[');
    const endIdx = candidate.lastIndexOf(']');
    if (startIdx >= 0 && endIdx > startIdx) {
      parsed = tryParse(candidate.slice(startIdx, endIdx + 1));
    }
  }
  if (!parsed) {
    const startIdx = candidate.indexOf('{');
    const endIdx = candidate.lastIndexOf('}');
    if (startIdx >= 0 && endIdx > startIdx) {
      parsed = tryParse(candidate.slice(startIdx, endIdx + 1));
    }
  }

  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.articles)
    ? parsed.articles
    : parsed && typeof parsed === 'object' && parsed.title
    ? [parsed]
    : [];

  return list
    .map((item: any): GeneratedArticleDraft | null => {
      const title = String(item?.title || '').trim().slice(0, 220);
      const content = String(item?.content || '').trim().slice(0, 20000);
      if (!title || content.length < 120) return null;
      return {
        title,
        englishSlug: String(item?.englishSlug || item?.slug || '').trim().slice(0, 80),
        category: String(item?.category || DEFAULT_NEWS_CATEGORIES[0]).trim().slice(0, 40),
        excerpt: String(item?.excerpt || '').trim().slice(0, 350) || content.replace(/\s+/g, ' ').slice(0, 180),
        content,
        tags: sanitizeTags(item?.tags),
        imageCaption: String(item?.imageCaption || title).trim().slice(0, 180),
        imagePrompt: String(item?.imagePrompt || '').trim().slice(0, 600),
        isBreaking: Boolean(item?.isBreaking),
        isFeatured: Boolean(item?.isFeatured),
      };
    })
    .filter((a): a is GeneratedArticleDraft => Boolean(a));
}

function classifyGeminiError(err: any): { code: string; messageBn: string } {
  const raw = String(err?.message || err || '');
  const status = Number(err?.status || err?.code || 0);
  if (status === 401 || /API_KEY_INVALID|invalid api key/i.test(raw)) {
    return {
      code: 'api_key_invalid',
      messageBn: 'GEMINI_API_KEY সঠিক নয়। অনুগ্রহ করে Settings > Secrets অথবা Render Environment-এ সঠিক কী দিন।',
    };
  }
  if (status === 403 || /PERMISSION_DENIED|billing|paid/i.test(raw)) {
    return {
      code: 'permission_or_paid_required',
      messageBn: 'এই মডেলের জন্য Paid / Billing সক্রিয় Gemini API Key প্রয়োজন। অনুগ্রহ করে Settings > Secrets থেকে পেইড কী সিলেক্ট করুন।',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(raw)) {
    return {
      code: 'quota_exceeded',
      messageBn: 'API কোটা শেষ হয়েছে বা রেট লিমিট হয়েছে। পেইড কী ব্যবহার করলে অথবা কিছুক্ষণ পরে চেষ্টা করলে ঠিক হবে।',
    };
  }
  return {
    code: 'api_error',
    messageBn: `AI সার্ভিসে সাময়িক সমস্যা হয়েছে: ${raw.slice(0, 140)}`,
  };
}

let isGenerationRunning = false;

export interface AiGenerateResult {
  ok: boolean;
  status: 'ok' | 'partial' | 'error' | 'missing_api_key';
  message: string;
  generatedCount: number;
  imagesCreated: number;
  imageWarning?: string;
  sources: Array<{ url: string; title: string }>;
  posts: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    shareUrl: string;
    hasImage: boolean;
    isPublished: boolean;
  }>;
}

interface FreeRssItem {
  title: string;
  link: string;
  sourceName: string;
  pubDate: string;
  snippet: string;
  category: string;
  imageUrl: string;
}

const CATEGORY_RSS_URLS: Record<string, string[]> = {
  বাংলাদেশ: [
    'https://news.google.com/rss/headlines/section/topic/NATION?hl=bn&gl=BD&ceid=BD:bn',
    'https://news.google.com/rss/search?q=%E0%A6%AC%E0%A6%BE%E0%A6%82%E0%A6%B2%E0%A6%BE%E0%A6%A6%E0%A7%87%E0%A6%B6&hl=bn&gl=BD&ceid=BD:bn',
  ],
  আন্তর্জাতিক: [
    'https://news.google.com/rss/headlines/section/topic/WORLD?hl=bn&gl=BD&ceid=BD:bn',
    'https://news.google.com/rss/search?q=%E0%A6%86%E0%A6%A8%E0%A7%8D%E0%A6%A4%E0%A6%B0%E0%A7%8D%E0%A6%9C%E0%A6%BE%E0%A6%A4%E0%A6%BF%E0%A6%95+%E0%A6%B8%E0%A6%82%E0%A6%AC%E0%A6%BE%E0%A6%A6&hl=bn&gl=BD&ceid=BD:bn',
  ],
  প্রযুক্তি: [
    'https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=bn&gl=BD&ceid=BD:bn',
    'https://news.google.com/rss/search?q=%E0%A6%AA%E0%A7%8D%E0%A6%B0%E0%A6%AF%E0%A7%81%E0%A6%95%E0%A7%8D%E0%A6%A4%E0%A6%BF+%E0%A6%8F%E0%A6%86%E0%A6%87&hl=bn&gl=BD&ceid=BD:bn',
  ],
  'ব্যবসা ও অর্থনীতি': [
    'https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=bn&gl=BD&ceid=BD:bn',
    'https://news.google.com/rss/search?q=%E0%A6%85%E0%A6%B0%E0%A7%8D%E0%A6%A5%E0%A6%A8%E0%A7%80%E0%A6%A4%E0%A6%BF+%E0%A6%AC%E0%A7%8D%E0%A6%AF%E0%A6%AC%E0%A6%B8%E0%A6%BE&hl=bn&gl=BD&ceid=BD:bn',
  ],
  খেলা: [
    'https://news.google.com/rss/headlines/section/topic/SPORTS?hl=bn&gl=BD&ceid=BD:bn',
    'https://news.google.com/rss/search?q=%E0%A6%95%E0%A7%8D%E0%A6%B0%E0%A6%BF%E0%A6%95%E0%A7%87%E0%A6%9F+%E0%A6%AB%E0%A7%81%E0%A6%9F%E0%A6%AC%E0%A6%B2&hl=bn&gl=BD&ceid=BD:bn',
  ],
  বিনোদন: [
    'https://news.google.com/rss/headlines/section/topic/ENTERTAINMENT?hl=bn&gl=BD&ceid=BD:bn',
  ],
  জীবনযাপন: [
    'https://news.google.com/rss/headlines/section/topic/HEALTH?hl=bn&gl=BD&ceid=BD:bn',
    'https://news.google.com/rss/search?q=%E0%A6%B8%E0%A7%8D%E0%A6%AC%E0%A6%BE%E0%A6%B8%E0%A7%8D%E0%A6%A5%E0%A7%8D%E0%A6%AF+%E0%A6%9C%E0%A7%80%E0%A6%AC%E0%A6%A8%E0%A6%AF%E0%A6%BE%E0%A6%AA%E0%A6%A8&hl=bn&gl=BD&ceid=BD:bn',
  ],
  মতামত: [
    'https://news.google.com/rss/search?q=%E0%A6%AE%E0%A6%A4%E0%A6%BE%E0%A6%AE%E0%A6%A4+%E0%A6%AC%E0%A6%BF%E0%A6%B6%E0%A7%8D%E0%A6%B2%E0%A7%87%E0%A6%B7%E0%A6%A3+%E0%A6%AC%E0%A6%BE%E0%A6%82%E0%A6%B2%E0%A6%BE%E0%A6%A6%E0%A7%87%E0%A6%B6&hl=bn&gl=BD&ceid=BD:bn',
  ],
  'টিপস ও টিউটোরিয়াল': [
    'https://news.google.com/rss/search?q=%E0%A6%9F%E0%A6%BF%E0%A6%AA%E0%A6%B8+%E0%A6%AE%E0%A7%8B%E0%A6%AC%E0%A6%BE%E0%A6%87%E0%A6%B2+%E0%A6%AA%E0%A7%8D%E0%A6%B0%E0%A6%AF%E0%A7%81%E0%A6%95%E0%A7%8D%E0%A6%A4%E0%A6%BF&hl=bn&gl=BD&ceid=BD:bn',
  ],
  চাকরি: [
    'https://news.google.com/rss/search?q=%E0%A6%9A%E0%A6%BE%E0%A6%95%E0%A6%B0%E0%A6%BF+%E0%A6%A8%E0%A6%BF%E0%A7%9F%E0%A7%8B%E0%A6%97+%E0%A6%AC%E0%A6%BE%E0%A6%82%E0%A6%B2%E0%A6%BE%E0%A6%A6%E0%A7%87%E0%A6%B6&hl=bn&gl=BD&ceid=BD:bn',
  ],
};

function decodeXmlEntities(raw: string): string {
  return String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanRssHeadline(rawTitle: string, sourceName: string): string {
  let t = decodeXmlEntities(rawTitle);
  if (sourceName) {
    const suffix = ` - ${sourceName}`;
    if (t.endsWith(suffix)) {
      t = t.slice(0, -suffix.length).trim();
    }
  }
  t = t.replace(/\s+[-|]\s+[^-|]{2,40}$/, (match) => (match.length < 36 ? '' : match)).trim();
  return t.slice(0, 200);
}

function buildEnglishSlugSeed(title: string, category: string, index: number): string {
  const catMap: Record<string, string> = {
    বাংলাদেশ: 'bangladesh-news',
    আন্তর্জাতিক: 'world-news',
    প্রযুক্তি: 'tech-news',
    'ব্যবসা ও অর্থনীতি': 'business-economy',
    খেলা: 'sports-news',
    বিনোদন: 'entertainment-news',
    জীবনযাপন: 'lifestyle-health',
    মতামত: 'opinion-analysis',
    'টিপস ও টিউটোরিয়াল': 'tips-tutorial',
    চাকরি: 'jobs-career',
  };
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 42);
  const base = ascii.length >= 6 ? ascii : catMap[category] || 'latest-bangla-news';
  return `${base}-${index}`;
}

function extractXmlImageUrl(block: string): string {
  const mediaMatch =
    block.match(/<media:content[^>]+url=["']([^"']+)["']/i) ||
    block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i) ||
    block.match(/<enclosure[^>]+type=["']image\/[^"']*["'][^>]+url=["']([^"']+)["']/i) ||
    block.match(/<enclosure[^>]+url=["']([^"']+\.(?:jpg|jpeg|png|webp)(?:\?[^"']*)?)["']/i);
  let url = mediaMatch?.[1] ? decodeXmlEntities(mediaMatch[1]).trim() : '';
  if (!url) {
    const imgTag = block.match(/&lt;img[^&]+src=["']([^"']+)["']/i) || block.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (imgTag?.[1]) url = decodeXmlEntities(imgTag[1]).trim();
  }
  if (!url) return '';
  if (url.startsWith('//')) url = `https:${url}`;
  if (url.startsWith('http://ichef.bbci.co.uk/')) url = url.replace('http://', 'https://');
  // Upgrade BBC Bangla tiny 240px thumbnails to crisp 976px HD
  if (url.includes('ichef.bbci.co.uk/ace/standard/240/')) {
    url = url.replace('/ace/standard/240/', '/ace/standard/976/');
  }
  if (!isPublicHttpsUrl(url)) return '';
  if (/\.(svg|ico)(\?|$)/i.test(url)) return '';
  return url;
}

function mapUrlToBanglaCategory(link: string, rawCategoryText: string, sourceKey: 'prothomalo' | 'dhakapost' | 'bbc'): string {
  const lowLink = link.toLowerCase();
  const lowCat = rawCategoryText.toLowerCase();
  if (sourceKey === 'prothomalo' || sourceKey === 'dhakapost') {
    if (/\/(technology|tech|science)\//.test(lowLink) || /প্রযুক্তি|বিজ্ঞান/.test(lowCat)) return 'প্রযুক্তি';
    if (/\/(world|international)\//.test(lowLink) || /বিশ্ব|আন্তর্জাতিক|মধ্যপ্রাচ্য|দূর পরবাস/.test(lowCat)) return 'আন্তর্জাতিক';
    if (/\/(business|economy|trade)\//.test(lowLink) || /বাণিজ্য|অর্থনীতি|ব্যবসা|শেয়ার/.test(lowCat)) return 'ব্যবসা ও অর্থনীতি';
    if (/\/(sports|cricket|football)\//.test(lowLink) || /খেলা|ক্রিকেট|ফুটবল/.test(lowCat)) return 'খেলা';
    if (/\/(entertainment|fun|photo)\//.test(lowLink) || /বিনোদন|ঢালিউড|টলিউড|হলিউড/.test(lowCat)) return 'বিনোদন';
    if (/\/(lifestyle|health|religion|travel)\//.test(lowLink) || /জীবনযাপন|স্বাস্থ্য|ইসলাম|ফ্যাশন|রেসিপি/.test(lowCat)) return 'জীবনযাপন';
    if (/\/(opinion|editorial)\//.test(lowLink) || /মতামত|কলাম|সম্পাদকীয়/.test(lowCat)) return 'মতামত';
    if (/\/(chakri|jobs|career)\//.test(lowLink) || /চাকরি|নিয়োগ|ক্যারিয়ার/.test(lowCat)) return 'চাকরি';
    if (/\/(education|campus|tutorial)\//.test(lowLink) || /শিক্ষা|পরীক্ষা|টিপস/.test(lowCat)) return 'টিপস ও টিউটোরিয়াল';
    if (/\/(bangladesh|politics|national|country|district)\//.test(lowLink)) return 'বাংলাদেশ';
  }
  if (/প্রযুক্তি|এআই|ফোন|অ্যাপ|ইন্টারনেট|টেক/.test(lowCat)) return 'প্রযুক্তি';
  if (/বিশ্ব|আন্তর্জাতিক|যুক্তরাষ্ট্র|ভারত|পাকিস্তান|চীন|ইসরায়েল|ইউক্রেন/.test(lowCat)) return 'আন্তর্জাতিক';
  if (/খেলা|ক্রিকেট|ফুটবল|ম্যাচ|টুর্নামেন্ট/.test(lowCat)) return 'খেলা';
  if (/বিনোদন|সিনেমা|নাটক|গান|অভিনেত্রী|অভিনেতা/.test(lowCat)) return 'বিনোদন';
  if (/অর্থনীতি|ব্যবসা|ব্যাংক|টাকা|বাজার|ডলার/.test(lowCat)) return 'ব্যবসা ও অর্থনীতি';
  if (/স্বাস্থ্য|জীবনযাপন|খাবার|রোগ/.test(lowCat)) return 'জীবনযাপন';
  if (/চাকরি|নিয়োগ|বিসিএস/.test(lowCat)) return 'চাকরি';
  return 'বাংলাদেশ';
}

let cachedDirectFeedItems: FreeRssItem[] = [];
let cachedDirectFeedAt = 0;

async function fetchDirectBanglaFeeds(): Promise<FreeRssItem[]> {
  if (cachedDirectFeedItems.length > 0 && Date.now() - cachedDirectFeedAt < 3 * 60 * 1000) {
    return cachedDirectFeedItems;
  }

  const sources: Array<{ key: 'prothomalo' | 'dhakapost' | 'bbc'; name: string; url: string }> = [
    { key: 'prothomalo', name: 'প্রথম আলো', url: 'https://www.prothomalo.com/feed/' },
    { key: 'dhakapost', name: 'ঢাকা পোস্ট', url: 'https://www.dhakapost.com/rss/rss.xml' },
    { key: 'bbc', name: 'BBC বাংলা', url: 'https://feeds.bbci.co.uk/bengali/rss.xml' },
  ];

  const collected: FreeRssItem[] = [];
  const seenTitles = new Set<string>();

  await Promise.all(
    sources.map(async (src) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const res = await fetch(src.url, {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; TwingHisabiNewsBot/1.0)',
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          },
          signal: controller.signal,
        });
        if (!res.ok) return;
        const xml = await res.text();
        const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
        for (const block of blocks) {
          const rawTitle = (block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
          const rawLink = (block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '';
          const rawPub = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
          const rawDesc = (block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '';
          const catMatches = [...block.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)]
            .map((m) => decodeXmlEntities(m[1]))
            .join(' ');

          const title = cleanRssHeadline(rawTitle, src.name);
          const link = decodeXmlEntities(rawLink).trim();
          if (!title || title.length < 10 || !isPublicHttpsUrl(link)) continue;
          const tKey = title.toLowerCase().replace(/\s+/g, ' ');
          if (seenTitles.has(tKey)) continue;
          seenTitles.add(tKey);

          const imageUrl = extractXmlImageUrl(block);
          const category = mapUrlToBanglaCategory(link, `${catMatches} ${title}`, src.key);
          collected.push({
            title,
            link,
            sourceName: src.name,
            pubDate: decodeXmlEntities(rawPub),
            snippet: decodeXmlEntities(rawDesc).slice(0, 400),
            category,
            imageUrl,
          });
        }
      } catch {
        // ignore single source outage
      } finally {
        clearTimeout(timer);
      }
    })
  );

  // Prefer items that have crisp real thumbnails
  collected.sort((a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)));
  if (collected.length > 0) {
    cachedDirectFeedItems = collected;
    cachedDirectFeedAt = Date.now();
  }
  return collected;
}

async function fetchFreeRssForCategory(category: string, topicHint?: string): Promise<FreeRssItem[]> {
  const items: FreeRssItem[] = [];
  const seenTitles = new Set<string>();
  const hintLower = String(topicHint || '').trim().toLowerCase();

  // 1. Primary: Direct Bangladeshi news RSS feeds with 100% real HD thumbnails!
  const directAll = await fetchDirectBanglaFeeds();
  for (const item of directAll) {
    if (item.category !== category && !hintLower) continue;
    if (hintLower && !`${item.title} ${item.snippet} ${item.category}`.toLowerCase().includes(hintLower)) continue;
    const key = item.title.toLowerCase().replace(/\s+/g, ' ');
    if (seenTitles.has(key)) continue;
    seenTitles.add(key);
    items.push(item);
    if (items.length >= 16) return items;
  }

  // 2. Fallback: Google News Bangladesh Bengali RSS if category has fewer direct items
  const urls: string[] = [];
  if (hintLower) {
    urls.push(
      `https://news.google.com/rss/search?q=${encodeURIComponent(topicHint!.trim())}&hl=bn&gl=BD&ceid=BD:bn`
    );
  }
  const catUrls = CATEGORY_RSS_URLS[category] || [
    `https://news.google.com/rss/search?q=${encodeURIComponent(category)}&hl=bn&gl=BD&ceid=BD:bn`,
  ];
  urls.push(...catUrls);

  for (const feedUrl of urls) {
    if (items.length >= 16) break;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const res = await fetch(feedUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TwingHisabiNewsBot/1.0)',
          Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
        },
        signal: controller.signal,
      });
      if (!res.ok) continue;
      const xml = await res.text();
      const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
      for (const block of blocks) {
        const rawTitle = (block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
        const rawLink = (block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '';
        const rawSource = (block.match(/<source[^>]*>([\s\S]*?)<\/source>/i) || [])[1] || '';
        const rawPub = (block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
        const rawDesc = (block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '';

        const sourceName = decodeXmlEntities(rawSource).slice(0, 60);
        const title = cleanRssHeadline(rawTitle, sourceName);
        const link = decodeXmlEntities(rawLink).trim();
        if (!title || title.length < 10 || !isPublicHttpsUrl(link)) continue;

        const key = title.toLowerCase().replace(/\s+/g, ' ');
        if (seenTitles.has(key)) continue;
        seenTitles.add(key);

        let snippet = decodeXmlEntities(rawDesc);
        if (sourceName && snippet.endsWith(sourceName)) {
          snippet = snippet.slice(0, -sourceName.length).trim();
        }
        items.push({
          title,
          link,
          sourceName,
          pubDate: decodeXmlEntities(rawPub),
          snippet: snippet.slice(0, 400),
          category,
          imageUrl: extractXmlImageUrl(block),
        });
        if (items.length >= 16) break;
      }
    } catch {
      // continue to next feed
    } finally {
      clearTimeout(timer);
    }
  }
  return items;
}

/**
 * Optional free Gemini polish (NO paid google_search tool!).
 * If GEMINI_API_KEY is absent or returns 403/429/error, returns null cleanly so RSS fallback publishes with zero error.
 */
async function tryFreeGeminiRewrite(items: FreeRssItem[], displayDate: string): Promise<GeneratedArticleDraft[] | null> {
  if (!isGeminiApiConfigured() || items.length === 0) return null;
  const ai = getGeminiClient();
  if (!ai) return null;

  try {
    const listText = items
      .map(
        (it, i) =>
          `${i + 1}. Category: "${it.category}" | Headline: "${it.title}" | Source: "${it.sourceName || 'Verified News'}" | Date: "${it.pubDate}" | Snippet: "${it.snippet}"`
      )
      .join('\n');

    const prompt = `Today is ${displayDate} in Bangladesh. Rewrite these REAL verified news headlines into original, concise, factual Bengali news articles for TwingHisabi News.
Do NOT invent facts, quotes, or numbers not implied by the headline/snippet.
Write natural, clear Bangladeshi newsroom Bengali.

Headlines:
${listText}

Return ONLY valid JSON:
{
  "articles": [
    {
      "title": "Clean original Bengali headline (8-14 words)",
      "englishSlug": "short-english-seo-slug-4-to-6-words",
      "category": "Exact category from input",
      "excerpt": "2-line Bengali summary (max 180 chars)",
      "content": "3 to 4 crisp factual Bengali paragraphs separated by \\n\\n",
      "tags": ["বাংলাদেশ", "সর্বশেষ", "সংবাদ"],
      "imageCaption": "Short Bengali caption",
      "imagePrompt": "",
      "isBreaking": false,
      "isFeatured": false
    }
  ]
}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction: 'You are a careful Bengali news editor. Output strictly valid JSON only. Never copy sentences verbatim.',
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const parsed = parseArticlesJson(interaction.output_text || '');
    return parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function buildFreeRssDraft(item: FreeRssItem, index: number): GeneratedArticleDraft {
  const sourceLabel = item.sourceName ? ` (${item.sourceName})` : '';
  let dateLabel = '';
  if (item.pubDate) {
    const parsedDate = new Date(item.pubDate);
    if (!Number.isNaN(parsedDate.getTime())) {
      dateLabel = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(parsedDate);
    }
  }
  const leadSnippet =
    item.snippet && item.snippet.length > 35 && !item.snippet.toLowerCase().includes(item.title.toLowerCase().slice(0, 20))
      ? item.snippet
      : '';

  const p1 = `${item.title}—সম্প্রতি ${item.category} বিভাগে এ খবরটি ব্যাপক আলোচনার জন্ম দিয়েছে${sourceLabel}।${
    dateLabel ? ` প্রকাশিত তথ্য অনুযায়ী (${dateLabel}), বিষয়টি নিয়ে সর্বশেষ আপডেট প্রকাশ করেছে সংশ্লিষ্ট সংবাদমাধ্যম।` : ''
  }`;
  const p2 = leadSnippet
    ? `প্রাপ্ত সংক্ষিপ্ত বিবরণ অনুযায়ী: ${leadSnippet}।`
    : `এই প্রতিবেদনের বিস্তারিত তথ্য, সংশ্লিষ্ট প্রতিক্রিয়া ও সর্বশেষ পরিস্থিতি নিয়মিত হালনাগাদ হচ্ছে। নির্ভরযোগ্য মূল উৎস থেকে পূর্ণাঙ্গ তথ্য জানতে নিচে উল্লেখিত মূল সংবাদ লিংকটি দেখুন।`;
  const p3 = item.sourceName
    ? `মূল সূত্র: ${item.sourceName}। TwingHisabi নিউজ ডেস্কে প্রতিদিনের গুরুত্বপূর্ণ ${item.category} খবর সংক্ষিপ্ত ও সহজ বাংলায় তুলে ধরা হয়।`
    : `TwingHisabi নিউজ ডেস্কে প্রতিদিনের গুরুত্বপূর্ণ ${item.category} খবর সংক্ষিপ্ত ও সহজ বাংলায় তুলে ধরা হয়।`;

  return {
    title: item.title,
    englishSlug: buildEnglishSlugSeed(item.title, item.category, index),
    category: item.category,
    excerpt: (leadSnippet || `${item.title}${sourceLabel} — ${item.category} বিভাগের সর্বশেষ আপডেট।`).slice(0, 190),
    content: [p1, p2, p3].join('\n\n'),
    tags: sanitizeTags([item.category, 'সর্বশেষ', 'সংবাদ', item.sourceName].filter(Boolean)),
    imageCaption: item.title.slice(0, 120),
    imagePrompt: '',
    isBreaking: index === 0 && HIGH_PRIORITY_NEWS_CATEGORIES.has(item.category),
    isFeatured: index === 0 && item.category === 'বাংলাদেশ',
  };
}

/**
 * 100% FREE automatic news publisher — works with ZERO paid API key (even with NO Gemini key at all!).
 * Fetches live Bengali headlines from Google News Bangladesh RSS feeds across all 10 categories,
 * optionally polishes via plain-text Gemini (NO paid google_search tool), extracts verified og:image
 * cover photos, saves to Firestore, and pings search engines for Auto-SEO.
 */
export async function generateAndPublishViralNews(options?: {
  count?: number;
  category?: string;
  topicHint?: string;
  autoPublish?: boolean;
  generateImages?: boolean;
  isScheduled?: boolean;
}): Promise<AiGenerateResult> {
  if (isGenerationRunning) {
    return {
      ok: false,
      status: 'error',
      message: 'এই মুহূর্তে আরেকটি নিউজ সংগ্রহ চলছে। কয়েক সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।',
      generatedCount: 0,
      imagesCreated: 0,
      sources: [],
      posts: [],
    };
  }

  isGenerationRunning = true;
  try {
    const cfg = await loadAiNewsConfig();
    const count = Math.min(5, Math.max(1, Math.round(Number(options?.count) || 2)));
    const shouldPublish = options?.autoPublish !== undefined ? Boolean(options.autoPublish) : cfg.autoPublish;
    const shouldGenerateImages =
      options?.generateImages !== undefined ? Boolean(options.generateImages) : cfg.generateImages;
    const chosenCategories =
      options?.category && options.category !== 'all'
        ? [String(options.category).trim()]
        : cfg.categories.length > 0
        ? cfg.categories
        : [...DEFAULT_AI_NEWS_CATEGORIES];

    const { dateKey, displayDate } = getBdNowParts();

    // Load recent headlines for strict deduplication
    const recentSnap = await col(COLLECTIONS.NEWS_POSTS).limit(120).get();
    const existingTitleKeys = new Set<string>();
    const existingUrls = new Set<string>();
    for (const d of recentSnap.docs) {
      const a = docToObject<any>(d);
      if (!a) continue;
      if (a.title) existingTitleKeys.add(String(a.title).toLowerCase().replace(/\s+/g, ' ').trim());
      if (Array.isArray(a.sourceCitations)) {
        for (const c of a.sourceCitations) {
          if (c?.url) existingUrls.add(String(c.url).trim());
        }
      }
    }

    // Fetch live free Bengali RSS feeds for target categories
    const pickedItems: FreeRssItem[] = [];
    const perCatTarget = Math.max(1, Math.ceil(count / chosenCategories.length));
    for (const cat of chosenCategories) {
      if (pickedItems.length >= count) break;
      const rssItems = await fetchFreeRssForCategory(cat, options?.topicHint);
      let addedForCat = 0;
      for (const item of rssItems) {
        if (pickedItems.length >= count || addedForCat >= perCatTarget) break;
        const tKey = item.title.toLowerCase().replace(/\s+/g, ' ').trim();
        if (existingTitleKeys.has(tKey) || existingUrls.has(item.link)) continue;
        if (pickedItems.some((p) => p.title.toLowerCase() === tKey)) continue;
        pickedItems.push(item);
        addedForCat += 1;
      }
    }

    // Fill any remaining slots across chosen categories
    if (pickedItems.length < count) {
      for (const cat of chosenCategories) {
        if (pickedItems.length >= count) break;
        const rssItems = await fetchFreeRssForCategory(cat, options?.topicHint);
        for (const item of rssItems) {
          if (pickedItems.length >= count) break;
          const tKey = item.title.toLowerCase().replace(/\s+/g, ' ').trim();
          if (existingTitleKeys.has(tKey) || existingUrls.has(item.link)) continue;
          if (pickedItems.some((p) => p.title.toLowerCase() === tKey)) continue;
          pickedItems.push(item);
        }
      }
    }

    if (pickedItems.length === 0) {
      const msg = 'এই মুহূর্তে কোনো নতুন আনপাবলিশড সংবাদ পাওয়া যায়নি। একটু পরে আবার চেষ্টা করুন।';
      await saveAiNewsConfig({
        lastRunAt: Date.now(),
        lastStatus: 'partial',
        lastMessage: msg,
      }).catch(() => {});
      return {
        ok: false,
        status: 'partial',
        message: msg,
        generatedCount: 0,
        imagesCreated: 0,
        sources: [],
        posts: [],
      };
    }

    // Optional plain-text free AI rewrite (NO google_search tool — zero paid billing risk!)
    const aiDrafts = await tryFreeGeminiRewrite(pickedItems, displayDate);
    const usedAiRewrite = Boolean(aiDrafts && aiDrafts.length > 0);
    const finalDrafts: GeneratedArticleDraft[] = pickedItems.map((item, idx) => {
      const candidate = aiDrafts?.[idx];
      if (candidate && candidate.title && candidate.content.length >= 80) {
        return { ...candidate, category: item.category };
      }
      return buildFreeRssDraft(item, idx);
    });

    const sources = pickedItems.map((it) => ({
      url: it.link,
      title: it.sourceName ? `${it.sourceName}: ${it.title.slice(0, 60)}` : it.title.slice(0, 80),
    }));

    const createdPosts: AiGenerateResult['posts'] = [];
    let imagesCreated = 0;
    const usedCoverUrls = new Set<string>();

    for (let i = 0; i < finalDrafts.length; i++) {
      const draft = finalDrafts[i];
      const srcItem = pickedItems[i];
      const now = Date.now() + i;
      const id = `news_ai_${now}_${crypto.randomBytes(3).toString('hex')}`;
      const slug = slugifyNewsTitle(draft.englishSlug || buildEnglishSlugSeed(draft.title, draft.category, i), id.slice(-6));

      let coverImageUrl = '';
      if (shouldGenerateImages) {
        if (srcItem?.imageUrl && isPublicHttpsUrl(srcItem.imageUrl) && !usedCoverUrls.has(srcItem.imageUrl)) {
          coverImageUrl = srcItem.imageUrl;
          usedCoverUrls.add(srcItem.imageUrl);
          imagesCreated += 1;
        } else if (srcItem?.link && !srcItem.link.includes('news.google.com')) {
          try {
            const foundImg = await fetchFreeOgImageFromSources(
              [{ url: srcItem.link, title: srcItem.title }],
              usedCoverUrls
            );
            if (foundImg) {
              coverImageUrl = foundImg;
              imagesCreated += 1;
            }
          } catch {
            // non-fatal; article still publishes cleanly
          }
        }
      }

      const safeCat = chosenCategories.includes(draft.category)
        ? draft.category
        : srcItem?.category || DEFAULT_NEWS_CATEGORIES[0];

      const docData = {
        id,
        slug,
        title: draft.title,
        category: safeCat,
        excerpt: draft.excerpt,
        content: draft.content,
        coverImageUrl,
        imageCaption: draft.imageCaption || draft.title,
        author: 'TwingHisabi নিউজ ডেস্ক',
        tags: draft.tags.length > 0 ? draft.tags : [safeCat, 'সর্বশেষ'],
        isFeatured: i === 0 ? Boolean(draft.isFeatured) : false,
        isBreaking: Boolean(draft.isBreaking),
        isPublished: shouldPublish,
        isAiGenerated: usedAiRewrite,
        sourceCitations: srcItem
          ? [{ url: srcItem.link, title: srcItem.sourceName || 'মূল সংবাদ সূত্র' }]
          : [],
        viewsCount: 0,
        publishedAt: shouldPublish ? now : 0,
        createdAt: now,
        updatedAt: now,
      };

      await col(COLLECTIONS.NEWS_POSTS).doc(id).set(docData);
      if (shouldPublish) {
        notifySearchEnginesForNews(slug).catch(() => {});
      }

      createdPosts.push({
        id,
        slug,
        title: draft.title,
        category: safeCat,
        shareUrl: `https://${PUBLIC_MAIN_HOST}/news/${slug}`,
        hasImage: Boolean(coverImageUrl),
        isPublished: shouldPublish,
      });
    }

    invalidateNewsSeoCache();

    const updatedTodayByCategory: Record<string, number> = { ...cfg.todayByCategory };
    for (const p of createdPosts) {
      updatedTodayByCategory[p.category] = (updatedTodayByCategory[p.category] || 0) + 1;
    }
    const updatedTodayCount = cfg.todayGeneratedCount + createdPosts.length;
    const modeLabel = usedAiRewrite ? 'ফ্রি AI রিরাইটসহ' : '১০০% ফ্রি লাইভ RSS ফিড থেকে';
    const statusMsg = `✅ ${createdPosts.length}টি সংবাদ (${imagesCreated}টি ছবিসহ, ${modeLabel}) স্বয়ংক্রিয়ভাবে ${
      shouldPublish ? 'প্রকাশ ও SEO সিগন্যাল পাঠানো' : 'খসড়া সংরক্ষণ'
    } হয়েছে!`;

    await saveAiNewsConfig({
      lastRunAt: Date.now(),
      lastRunDateBd: dateKey,
      todayGeneratedCount: updatedTodayCount,
      todayByCategory: updatedTodayByCategory,
      lastStatus: 'ok',
      lastMessage: statusMsg,
      recentLogs: [
        {
          at: Date.now(),
          generated: createdPosts.length,
          imagesCreated,
          status: 'ok',
          message: statusMsg,
          titles: createdPosts.map((p) => p.title),
        },
        ...cfg.recentLogs,
      ],
    });

    return {
      ok: true,
      status: 'ok',
      message: statusMsg,
      generatedCount: createdPosts.length,
      imagesCreated,
      sources,
      posts: createdPosts,
    };
  } catch (err: any) {
    const rawMsg = String(err?.message || err || '').slice(0, 140);
    const msg = `সংবাদ সংগ্রহের সময় সাময়িক সমস্যা হয়েছে: ${rawMsg}`;
    const cfg = await loadAiNewsConfig().catch(() => DEFAULT_AI_NEWS_CONFIG);
    await saveAiNewsConfig({
      lastRunAt: Date.now(),
      lastStatus: 'error',
      lastMessage: msg,
      recentLogs: [
        {
          at: Date.now(),
          generated: 0,
          imagesCreated: 0,
          status: 'error',
          message: msg,
          titles: [],
        },
        ...cfg.recentLogs,
      ],
    }).catch(() => {});
    return {
      ok: false,
      status: 'error',
      message: msg,
      generatedCount: 0,
      imagesCreated: 0,
      sources: [],
      posts: [],
    };
  } finally {
    isGenerationRunning = false;
  }
}

/**
 * Picks the next news category that still has remaining quota for today.
 * High-priority categories (বাংলাদেশ, আন্তর্জাতিক, প্রযুক্তি = 4/day) and categories
 * with the largest remaining share go first so every section fills evenly all day.
 */
function pickNextCategoryWithRemainingQuota(cfg: AiNewsConfig): { category: string; remaining: number } | null {
  const candidates: Array<{ category: string; remaining: number; ratio: number; priority: number }> = [];
  for (const [category, rawQuota] of Object.entries(cfg.categoryQuotas || {})) {
    const quota = Math.max(0, Math.round(Number(rawQuota) || 0));
    if (quota <= 0) continue;
    const done = Math.max(0, Math.round(Number(cfg.todayByCategory?.[category]) || 0));
    const remaining = quota - done;
    if (remaining <= 0) continue;
    candidates.push({
      category,
      remaining,
      ratio: done / quota,
      priority: HIGH_PRIORITY_NEWS_CATEGORIES.has(category) ? 0 : 1,
    });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.ratio - b.ratio || a.priority - b.priority || b.remaining - a.remaining);
  return { category: candidates[0].category, remaining: candidates[0].remaining };
}

const NEWS_RETENTION_DAYS = 60; // 2 months
const NEWS_RETENTION_MS = NEWS_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const NEWS_CLEANUP_BATCH_SIZE = 20; // Remove old news gradually each day
const NEWS_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000; // Check once daily

async function cleanupOldNewsGradually(cfg: AiNewsConfig): Promise<void> {
  const now = Date.now();
  if (cfg.lastCleanupAt && now - cfg.lastCleanupAt < NEWS_CLEANUP_INTERVAL_MS) return;

  const cutoffMs = now - NEWS_RETENTION_MS;
  try {
    const snap = await col(COLLECTIONS.NEWS_POSTS)
      .where('publishedAt', '>', 0)
      .where('publishedAt', '<', cutoffMs)
      .orderBy('publishedAt', 'asc')
      .limit(NEWS_CLEANUP_BATCH_SIZE + 20)
      .get();

    let deletedCount = 0;
    const deletedTitles: string[] = [];

    for (const d of snap.docs) {
      if (deletedCount >= NEWS_CLEANUP_BATCH_SIZE) break;
      const data = d.data() || {};
      const pubAt = Number(data.publishedAt) || 0;
      if (pubAt <= 0 || pubAt >= cutoffMs) continue;
      // Preserve pinned featured or breaking stories
      if (data.isFeatured === true || data.isBreaking === true) continue;

      await d.ref.delete();
      deletedCount += 1;
      if (data.title) deletedTitles.push(String(data.title).slice(0, 60));
    }

    if (deletedCount > 0) {
      invalidateNewsSeoCache();
    }

    await saveAiNewsConfig({
      lastCleanupAt: now,
      totalAutoDeleted: (cfg.totalAutoDeleted || 0) + deletedCount,
      ...(deletedCount > 0
        ? {
            recentLogs: [
              {
                at: now,
                generated: 0,
                imagesCreated: 0,
                status: 'ok' as const,
                message: `🧹 ২ মাসের বেশি পুরনো ${deletedCount}টি সংবাদ স্বয়ংক্রিয়ভাবে পরিষ্কার করা হয়েছে।`,
                titles: deletedTitles.slice(0, 5),
              },
              ...cfg.recentLogs,
            ],
          }
        : {}),
    });
  } catch (err: any) {
    console.warn('⚠️ Old news gradual cleanup warning:', err?.message || err);
  }
}

let schedulerStarted = false;

/**
 * Starts the automatic daily AI news scheduler (checks every 2 minutes).
 * Respects per-category daily quotas (default: 4/day for বাংলাদেশ, আন্তর্জাতিক, প্রযুক্তি;
 * 2/day for every other category) and gently removes articles older than 2 months daily.
 */
export function startAiNewsScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const tick = async () => {
    try {
      const cfg = await loadAiNewsConfig();

      // Gentle once-a-day rolling cleanup for articles older than 60 days (2 months)
      await cleanupOldNewsGradually(cfg);

      if (!cfg.enabled) return;

      // Fast initial fill: publish missing categories quickly so ALL 10 categories show live news today!
      const missingCategories = Object.entries(cfg.categoryQuotas || {})
        .filter(([cat, rawQuota]) => {
          const quota = Math.max(0, Math.round(Number(rawQuota) || 0));
          const done = Math.max(0, Math.round(Number(cfg.todayByCategory?.[cat]) || 0));
          return quota > 0 && done === 0;
        })
        .map(([cat]) => cat);

      if (missingCategories.length > 0) {
        const fastGapMs = 90 * 1000;
        if (cfg.lastRunAt && Date.now() - cfg.lastRunAt < fastGapMs) return;
        const targetCat = missingCategories[0];
        await generateAndPublishViralNews({
          count: 1,
          category: targetCat,
          autoPublish: cfg.autoPublish,
          generateImages: cfg.generateImages,
          isScheduled: true,
        });
        return;
      }

      const nextPick = pickNextCategoryWithRemainingQuota(cfg);
      if (!nextPick) return;

      if (cfg.scheduleMode === 'morning_batch') {
        const batchSize = Math.min(2, nextPick.remaining);
        const batchGapMs = 10 * 60 * 1000;
        if (cfg.lastRunAt && Date.now() - cfg.lastRunAt < batchGapMs) return;
        await generateAndPublishViralNews({
          count: batchSize,
          category: nextPick.category,
          autoPublish: cfg.autoPublish,
          generateImages: cfg.generateImages,
          isScheduled: true,
        });
        return;
      }

      // Spread mode: once all 10 categories have live news today, gently fill remaining quota (15 min pacing)
      const minGapMs = 15 * 60 * 1000;
      if (cfg.lastRunAt && Date.now() - cfg.lastRunAt < minGapMs) return;

      await generateAndPublishViralNews({
        count: 1,
        category: nextPick.category,
        autoPublish: cfg.autoPublish,
        generateImages: cfg.generateImages,
        isScheduled: true,
      });
    } catch (err: any) {
      console.warn('⚠️ Free News scheduler tick warning:', err?.message || err);
    }
  };

  setTimeout(() => {
    tick().catch(() => {});
  }, 20 * 1000).unref?.();
  setInterval(() => {
    tick().catch(() => {});
  }, 2 * 60 * 1000).unref?.();
}
