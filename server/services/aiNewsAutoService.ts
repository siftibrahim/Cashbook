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
  enabled: false,
  dailyCount: sumQuotas(DEFAULT_CATEGORY_QUOTAS),
  autoPublish: true,
  generateImages: true,
  categories: [...DEFAULT_AI_NEWS_CATEGORIES],
  categoryQuotas: { ...DEFAULT_CATEGORY_QUOTAS },
  scheduleMode: 'spread',
  lastRunAt: 0,
  lastRunDateBd: '',
  todayGeneratedCount: 0,
  todayByCategory: {},
  todaySlotHoursDone: [],
  lastStatus: 'idle',
  lastMessage: 'AI অটো-নিউজ প্রস্তুত আছে। শুরু করতে চালু করুন অথবা "এখনই তৈরি করুন" বাটনে ক্লিক করুন।',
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
    return {
      enabled: Boolean(raw.enabled),
      dailyCount: computedDailyCount > 0 ? computedDailyCount : 1,
      autoPublish: raw.autoPublish !== undefined ? Boolean(raw.autoPublish) : true,
      generateImages: raw.generateImages !== undefined ? Boolean(raw.generateImages) : true,
      categories: activeCategories.length > 0 ? activeCategories : [...allCategories],
      categoryQuotas,
      scheduleMode: raw.scheduleMode === 'morning_batch' ? 'morning_batch' : 'spread',
      lastRunAt: Number(raw.lastRunAt) || 0,
      lastRunDateBd: String(raw.lastRunDateBd || ''),
      todayGeneratedCount: isSameDay ? Math.max(0, Number(raw.todayGeneratedCount) || 0) : 0,
      todayByCategory,
      todaySlotHoursDone:
        isSameDay && Array.isArray(raw.todaySlotHoursDone)
          ? raw.todaySlotHoursDone.map((h: any) => Number(h)).filter((h: number) => Number.isFinite(h))
          : [],
      lastStatus: (raw.lastStatus || 'idle') as AiNewsConfig['lastStatus'],
      lastMessage: String(raw.lastMessage || DEFAULT_AI_NEWS_CONFIG.lastMessage),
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
    autoPublish: patch.autoPublish !== undefined ? Boolean(patch.autoPublish) : current.autoPublish,
    generateImages: patch.generateImages !== undefined ? Boolean(patch.generateImages) : current.generateImages,
    categoryQuotas: nextQuotas,
    categories: nextActiveCats.length > 0 ? nextActiveCats : [...allCategories],
    dailyCount: nextDailyTotal > 0 ? nextDailyTotal : 1,
    ...(patch.scheduleMode !== undefined
      ? { scheduleMode: patch.scheduleMode === 'morning_batch' ? 'morning_batch' : 'spread' }
      : {}),
    ...(patch.lastRunAt !== undefined ? { lastRunAt: patch.lastRunAt } : {}),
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

/**
 * Discovers today's real viral news via FREE-tier Gemini Search grounding (gemini-helium),
 * writes original editorial Bengali reports, optionally attaches verified source
 * cover images (og:image), saves them to Firestore, and triggers Auto-SEO pings.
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
      message: 'এই মুহূর্তে আরেকটি AI নিউজ জেনারেশন চলছে। কয়েক সেকেন্ড অপেক্ষা করে আবার চেষ্টা করুন।',
      generatedCount: 0,
      imagesCreated: 0,
      sources: [],
      posts: [],
    };
  }

  if (!isGeminiApiConfigured()) {
    const msg = 'GEMINI_API_KEY সেট করা নেই। Settings > Secrets (বা Render Environment Variables)-এ GEMINI_API_KEY যুক্ত করুন।';
    await saveAiNewsConfig({
      lastRunAt: Date.now(),
      lastStatus: 'missing_api_key',
      lastMessage: msg,
    }).catch(() => {});
    return {
      ok: false,
      status: 'missing_api_key',
      message: msg,
      generatedCount: 0,
      imagesCreated: 0,
      sources: [],
      posts: [],
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      ok: false,
      status: 'missing_api_key',
      message: 'GEMINI_API_KEY পাওয়া যায়নি।',
      generatedCount: 0,
      imagesCreated: 0,
      sources: [],
      posts: [],
    };
  }

  isGenerationRunning = true;
  try {
    const cfg = await loadAiNewsConfig();
    const count = Math.min(5, Math.max(1, Math.round(Number(options?.count) || 5)));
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
    const recentSnap = await col(COLLECTIONS.NEWS_POSTS).limit(80).get();
    const recentTitles = recentSnap.docs
      .map((d) => String(docToObject<any>(d)?.title || '').trim())
      .filter(Boolean)
      .slice(0, 50);

    const avoidListText =
      recentTitles.length > 0
        ? `\nAvoid repeating or rewriting any of these already-published headlines:\n${recentTitles
            .slice(0, 35)
            .map((t, i) => `${i + 1}. ${t}`)
            .join('\n')}\n`
        : '';

    const topicFocus = options?.topicHint?.trim()
      ? `Special topic focus requested by the editor: "${options.topicHint.trim()}".`
      : `Balance today's viral & trending stories across: ${chosenCategories.join(', ')}. Include major trending stories from Bangladesh, the World, and Technology.`;

    const prompt = `Today's date in Bangladesh is ${displayDate} (${dateKey}).
Search Google for the TOP ${count} most viral, widely discussed, real breaking news stories happening right now (today or within the last 24–48 hours).
${topicFocus}
${avoidListText}

Write exactly ${count} ORIGINAL, fact-grounded news articles in crisp, natural, professional Bangladeshi journalistic Bengali (in the authoritative editorial style of a leading Bangladeshi national daily newspaper).
NEVER copy-paste sentences from sources; synthesize and write fresh original Bengali journalism.
Keep every article accurate and strictly grounded in the real search results. Do not invent fake quotes, statistics, or rumors.

Return ONLY a valid JSON object matching this exact structure (no extra commentary outside JSON):
{
  "articles": [
    {
      "title": "আকর্ষণীয় ও তথ্যবহুল বাংলা শিরোনাম (৮-১৪ শব্দ)",
      "englishSlug": "short-seo-english-url-slug-4-to-7-words",
      "category": "${chosenCategories[0]}",
      "excerpt": "২ লাইনের আকর্ষণীয় সারসংক্ষেপ বাংলায় (সর্বোচ্চ ১৮০ অক্ষর)",
      "content": "কমপক্ষে ৫ থেকে ৭টি পরিষ্কার অনুচ্ছেদ (\n\n দিয়ে আলাদা)। প্রথমে মূল ঘটনা, এরপর পটভূমি, বিস্তারিত তথ্য, সংশ্লিষ্ট প্রতিক্রিয়া ও ভবিষ্যৎ প্রভাব।",
      "tags": ["বাংলাদেশ", "ভাইরাল", "সর্বশেষ", "প্রযুক্তি"],
      "imageCaption": "ছবির সংক্ষিপ্ত বাংলা ক্যাপশন",
      "imagePrompt": "Realistic editorial photojournalism prompt in English describing the news scene clearly, 16:9 widescreen, high clarity, natural lighting, NO text, NO watermark, NO logos",
      "isBreaking": true,
      "isFeatured": false
    }
  ]
}

Important rules:
- Use only categories from this list: ${chosenCategories.join(', ')}.
- Mark at most 1 story as isFeatured: true (the biggest headline).
- Mark truly urgent/viral stories as isBreaking: true.
- Every imagePrompt must be strictly photorealistic editorial news photography in English, safe for all audiences, containing ZERO text overlays or brand watermarks.`;

    // Step 1: Search-grounded viral news discovery & original Bengali journalism via gemini-helium
    const textInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      tools: [{ type: 'google_search' }],
      system_instruction:
        'You are a senior Bangladeshi newsroom editor and SEO journalist. Always verify current facts using Google Search, write accurate natural Bengali news reports, and output strictly valid JSON only.',
      generation_config: { thinking_level: 'medium' },
      store: false,
    });

    const rawOutput = textInteraction.output_text || '';
    const sources = extractCitationSources(textInteraction);
    const drafts = parseArticlesJson(rawOutput).slice(0, count);

    if (drafts.length === 0) {
      const msg = 'AI থেকে সংবাদ তথ্য তৈরি করা যায়নি। অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।';
      await saveAiNewsConfig({
        lastRunAt: Date.now(),
        lastStatus: 'error',
        lastMessage: msg,
        recentLogs: [
          { at: Date.now(), generated: 0, imagesCreated: 0, status: 'error', message: msg, titles: [] },
          ...cfg.recentLogs,
        ],
      });
      return {
        ok: false,
        status: 'error',
        message: msg,
        generatedCount: 0,
        imagesCreated: 0,
        sources,
        posts: [],
      };
    }

    const createdPosts: AiGenerateResult['posts'] = [];
    let imagesCreated = 0;
    const usedCoverUrls = new Set<string>();

    for (let i = 0; i < drafts.length; i++) {
      const draft = drafts[i];
      const now = Date.now() + i;
      const id = `news_ai_${now}_${crypto.randomBytes(3).toString('hex')}`;
      const slug = slugifyNewsTitle(draft.englishSlug || draft.title, id.slice(-6));

      let coverImageUrl = '';

      // Step 2 (FREE tier — zero paid image model): fetch verified public HTTPS og:image from grounded news sources
      if (shouldGenerateImages && sources.length > 0) {
        try {
          const rotated = [...sources.slice(i % sources.length), ...sources.slice(0, i % sources.length)];
          const foundImg = await fetchFreeOgImageFromSources(rotated, usedCoverUrls);
          if (foundImg) {
            coverImageUrl = foundImg;
            imagesCreated += 1;
          }
        } catch {
          // non-fatal; article still publishes cleanly
        }
      }

      const safeCat = chosenCategories.includes(draft.category)
        ? draft.category
        : chosenCategories[i % chosenCategories.length] || DEFAULT_NEWS_CATEGORIES[0];

      const docData = {
        id,
        slug,
        title: draft.title,
        category: safeCat,
        excerpt: draft.excerpt,
        content: draft.content,
        coverImageUrl,
        imageCaption: draft.imageCaption || draft.title,
        author: 'TwingHisabi এআই নিউজ ডেস্ক',
        tags: draft.tags.length > 0 ? draft.tags : [safeCat, 'ভাইরাল', 'সর্বশেষ'],
        isFeatured: i === 0 ? Boolean(draft.isFeatured) : false,
        isBreaking: Boolean(draft.isBreaking),
        isPublished: shouldPublish,
        isAiGenerated: true,
        sourceCitations: sources.slice(0, 5),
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
    const finalStatus: AiGenerateResult['status'] = 'ok';
    const statusMsg = `✅ ${createdPosts.length}টি ভাইরাল সংবাদ (${imagesCreated}টি ছবিসহ) স্বয়ংক্রিয়ভাবে ${
      shouldPublish ? 'প্রকাশ ও SEO সিগন্যাল পাঠানো' : 'খসড়া সংরক্ষণ'
    } হয়েছে!`;

    await saveAiNewsConfig({
      lastRunAt: Date.now(),
      lastRunDateBd: dateKey,
      todayGeneratedCount: updatedTodayCount,
      todayByCategory: updatedTodayByCategory,
      lastStatus: finalStatus,
      lastMessage: statusMsg,
      recentLogs: [
        {
          at: Date.now(),
          generated: createdPosts.length,
          imagesCreated,
          status: finalStatus,
          message: statusMsg,
          titles: createdPosts.map((p) => p.title),
        },
        ...cfg.recentLogs,
      ],
    });

    return {
      ok: true,
      status: finalStatus,
      message: statusMsg,
      generatedCount: createdPosts.length,
      imagesCreated,
      sources,
      posts: createdPosts,
    };
  } catch (err: any) {
    const classified = classifyGeminiError(err);
    const cfg = await loadAiNewsConfig().catch(() => DEFAULT_AI_NEWS_CONFIG);
    await saveAiNewsConfig({
      lastRunAt: Date.now(),
      lastStatus: 'error',
      lastMessage: classified.messageBn,
      recentLogs: [
        {
          at: Date.now(),
          generated: 0,
          imagesCreated: 0,
          status: 'error',
          message: classified.messageBn,
          titles: [],
        },
        ...cfg.recentLogs,
      ],
    }).catch(() => {});
    return {
      ok: false,
      status: 'error',
      message: classified.messageBn,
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

let schedulerStarted = false;

/**
 * Starts the automatic daily AI news scheduler (checks every 10 minutes).
 * Respects per-category daily quotas (default: 4/day for বাংলাদেশ, আন্তর্জাতিক, প্রযুক্তি;
 * 2/day for every other category) while staying gentle on free-tier Gemini rate limits.
 */
export function startAiNewsScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  const tick = async () => {
    try {
      if (!isGeminiApiConfigured()) return;
      const cfg = await loadAiNewsConfig();
      if (!cfg.enabled) return;

      const { hour } = getBdNowParts();
      if (hour < 8) return; // Don't publish before 8 AM Bangladesh time

      const nextPick = pickNextCategoryWithRemainingQuota(cfg);
      if (!nextPick) return;

      if (cfg.scheduleMode === 'morning_batch') {
        if (hour < 9) return;
        const batchSize = Math.min(2, nextPick.remaining);
        await generateAndPublishViralNews({
          count: batchSize,
          category: nextPick.category,
          autoPublish: cfg.autoPublish,
          generateImages: cfg.generateImages,
          isScheduled: true,
        });
        return;
      }

      // Spread mode: ensure smooth pacing across the day (8 AM – 11:59 PM BDT)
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
      console.warn('⚠️ AI News scheduler tick warning:', err?.message || err);
    }
  };

  setTimeout(() => {
    tick().catch(() => {});
  }, 45 * 1000).unref?.();
  setInterval(() => {
    tick().catch(() => {});
  }, 10 * 60 * 1000).unref?.();
}
