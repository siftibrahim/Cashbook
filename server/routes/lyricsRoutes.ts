import express, { Request, Response } from 'express';
import { COLLECTIONS, col, docToObject } from '../db';

const router = express.Router();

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

export const LYRICS_GENRES = [
  'সব',
  'রবীন্দ্রসঙ্গীত',
  'নজরুলগীতি',
  'লোকগান',
  'আধুনিক',
  'ব্যান্ড',
  'চলচ্চিত্র',
] as const;

const CACHE_TTL_MS = 15 * 60 * 1000;
let cachedLyrics: SongLyricItem[] | null = null;
let cachedLyricsAt = 0;
let quotaBackoffUntil = 0;

function isQuotaError(err: any): boolean {
  const code = err?.code;
  const msg = String(err?.message || '').toUpperCase();
  return code === 8 || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('QUOTA EXCEEDED');
}

export function slugifyLyricTitle(title: string, artist = ''): string {
  const combined = `${title} ${artist}`
    .toLowerCase()
    .replace(/[^a-z0-9\u0980-\u09ff\s-]/g, '')
    .trim();
  const asciiOnly = combined
    .replace(/[^\x00-\x7f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 56);
  let hash = 0;
  for (let i = 0; i < combined.length; i++) {
    hash = (hash * 31 + combined.charCodeAt(i)) >>> 0;
  }
  const suffix = hash.toString(36).slice(0, 6);
  return asciiOnly.length >= 4 ? `${asciiOnly}-${suffix}` : `song-${suffix}`;
}

/**
 * Curated Public-Domain classic Bengali songs (full authentic lyrics — legal & copyright-free)
 * plus safe metadata entries for contemporary Bangladeshi music.
 */
const SEED_LYRICS: Array<Omit<SongLyricItem, 'id' | 'createdAt' | 'updatedAt'>> = [
  {
    slug: 'amar-shonar-bangla-rabindranath',
    title: 'আমার সোনার বাংলা',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (স্বদেশ)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1905',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'বাংলাদেশের জাতীয় সংগীত — রবীন্দ্রনাথ ঠাকুরের কালজয়ী দেশাত্মবোধক রচনা (১৯০৫)।',
    lyrics: `আমার সোনার বাংলা, আমি তোমায় ভালোবাসি।
চিরদিন তোমার আকাশ, তোমার বাতাস, আমার প্রাণে বাজায় বাঁশি॥

ও মা, ফাগুনে তোর আমের বনে ঘ্রাণে পাগল করে,
মরি হায়, হায় রে—
ও মা, অঘ্রাণে তোর ভরা ক্ষেতে আমি কী দেখেছি মধুর হাসি॥

কী শোভা, কী ছায়া গো, কী স্নেহ, কী মায়া গো—
কী আঁচল বিছায়েছ বটের মূলে, নদীর কূলে কূলে।
মা, তোর মুখের বাণী আমার কানে লাগে সুধার মতো,
মরি হায়, হায় রে—
মা, তোর বদনখানি মলিন হলে, ও মা, আমি নয়নজলে ভাসি॥

তোমার এই খেলাঘরে শিশুকাল কাটিল রে,
তোমারি ধুলামাটি অঙ্গে মাখি ধন্য জীবন মানি।
তুই দিন ফুরালে সন্ধ্যাকালে কী দীপ জ্বালিস ঘরে,
মরি হায়, হায় রে—
তখন খেলাধুলা সকল ফেলে, ও মা, তোমার কোলে ছুটে আসি॥

ধেনু-চরা তোমার মাঠে, পারে যাবার খেয়াঘাটে,
সারা দিন পাখি-ডাকা ছায়ায়-ঢাকা তোমার পল্লীবাটে—
তোমার ধানে-ভরা আঙিনাতে জীবনের দিন কাটে,
মরি হায়, হায় রে—
ও মা, আমার যে ভাই তারা সবাই, ও মা, তোমার রাখাল তোমার চাষি॥

ও মা, তোর চরণেতে দিলেম এই মাথা পেতে—
দে গো তোর পায়ের ধুলা, সে যে আমার মাথার মানিক হবে।
ও মা, গরিবের ধন যা আছে তাই দিব চরণতলে,
মরি হায়, হায় রে—
আমি পরের ঘরে কিনব না আর, মা, তোর ভূষণ ব'লে গলার ফাঁসি॥`,
    tags: ['জাতীয় সংগীত', 'রবীন্দ্রসঙ্গীত', 'বাংলাদেশ', 'ক্লাসিক'],
  },
  {
    slug: 'ekla-cholo-re-rabindranath',
    title: 'যদি তোর ডাক শুনে কেউ না আসে',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (স্বদেশ)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1905',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'আত্মবিশ্বাস ও একক পথচলার অনুপ্রেরণামূলক কালজয়ী রবীন্দ্রসঙ্গীত (একলা চলো রে)।',
    lyrics: `যদি তোর ডাক শুনে কেউ না আসে তবে একলা চলো রে।
একলা চলো, একলা চলো, একলা চলো, একলা চলো রে॥

যদি কেউ কথা না কয়, ওরে ওরে ও অভাগা,
যদি সবাই থাকে মুখ ফিরায়ে সবাই করে ভয়—
তবে পরান খুলে ও তুই মুখ ফুটে তোর মনের কথা একলা বলো রে॥

যদি সবাই ফিরে যায়, ওরে ওরে ও অভাগা,
যদি গহন পথে যাবার কালে কেউ ফিরে না চায়—
তবে পথের কাঁটা ও তুই রক্তমাখা চরণতলে একলা দলো রে॥

যদি আলো না ধরে, ওরে ওরে ও অভাগা,
যদি ঝড়-বাদলে আঁধার রাতে দুয়ার দেয় ঘরে—
তবে বজ্রানলে আপন বুকের পাঁজর জ্বালিয়ে নিয়ে একলা জ্বলো রে॥`,
    tags: ['রবীন্দ্রসঙ্গীত', 'একলা চলো রে', 'অনুপ্রেরণা'],
  },
  {
    slug: 'akash-bhora-surjo-tara-rabindranath',
    title: 'আকাশ ভরা সূর্য-তারা',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (প্রকৃতি)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1924',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'মহাবিশ্বের বিস্ময় ও প্রকৃতির সৌন্দর্যকে ঘিরে রবীন্দ্রনাথের অনন্য গান।',
    lyrics: `আকাশ ভরা সূর্য-তারা, বিশ্ব ভরা প্রাণ,
তাহারি মাঝখানে আমি পেয়েছি মোর স্থান,
বিস্ময়ে তাই জাগে আমার গান॥

অসীম কালের যে হিল্লোলে জোয়ার-ভাটায় ভুবন দোলে
নাড়ীতে মোর রক্তধারায় লেগেছে তার টান,
বিস্ময়ে তাই জাগে আমার গান॥

ঘাসে ঘাসে পা ফেলেছি বনের পথে যেতে,
ফুলের গন্ধে চমক লেগে উঠেছে মন মেতে,
ছড়িয়ে আছে আনন্দেরই দান—
বিস্ময়ে তাই জাগে আমার গান॥

কান পেতেছি, চোখ মেলেছি, ধরার বুকে প্রাণ ঢেলেছি,
জানার মাঝে অজানারে করেছি সন্ধান,
বিস্ময়ে তাই জাগে আমার গান॥`,
    tags: ['রবীন্দ্রসঙ্গীত', 'প্রকৃতি', 'ক্লাসিক'],
  },
  {
    slug: 'purano-shei-diner-kotha-rabindranath',
    title: 'পুরানো সেই দিনের কথা',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (প্রেম)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1885',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'হারিয়ে যাওয়া স্মৃতি ও বন্ধুত্বের আবেগঘন চিরসবুজ বাংলা গান।',
    lyrics: `পুরানো সেই দিনের কথা ভুলবি কি রে হায়।
ও সেই চোখের দেখা, প্রাণের কথা, সে কি ভোলা যায়।
আয় আর একটিবার আয় রে সখা, প্রাণের মাঝে আয়।
মোরা সুখের দুখের কথা কব, প্রাণ জুড়াবে তায়॥

মোরা ভোরের বেলা ফুল তুলেছি, দুলেছি দোলায়—
বাজিয়ে বাঁশি গান গেয়েছি বকুলের তলায়।
হায় মাঝে হল ছাড়াছাড়ি, গেলেম কে কোথায়—
আবার দেখা যদি হল, সখা, প্রাণের মাঝে আয়॥

আয় আর একটিবার আয় রে সখা, প্রাণের মাঝে আয়।
মোরা সুখের দুখের কথা কব, প্রাণ জুড়াবে তায়॥`,
    tags: ['রবীন্দ্রসঙ্গীত', 'বন্ধুত্ব', 'স্মৃতি'],
  },
  {
    slug: 'chol-chol-chol-kazi-nazrul',
    title: 'চল্ চল্ চল্ (রণ-সঙ্গীত)',
    artist: 'কাজী নজরুল ইসলাম',
    lyricist: 'কাজী নজরুল ইসলাম',
    album: 'সন্ধ্যা',
    genre: 'নজরুলগীতি',
    releaseYear: '1928',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'বাংলাদেশের রণ-সঙ্গীত — বিদ্রোহী কবি কাজী নজরুল ইসলামের জাগরণী গান।',
    lyrics: `চল্ চল্ চল্!
ঊর্ধ্ব গগনে বাজে মাদল
নিম্নে উতলা ধরণীতল,
অরুণ প্রাতের তরুণ দল
চল্ রে চল্ রে চল্॥

ঊষার দুয়ারে হানি আঘাত
আমরা আনিব রাঙা প্রভাত,
আমরা টুটাব তিমির রাত,
বাধার বিন্ধ্যাচল।

নব নবীনের গাহিয়া গান
সজীব করিব মহাশ্মশান,
আমরা দানিব নতুন প্রাণ
বাহুতে নবীন বল॥`,
    tags: ['নজরুলগীতি', 'রণ-সঙ্গীত', 'বাংলাদেশ'],
  },
  {
    slug: 'karar-oi-louho-kopat-nazrul',
    title: 'কারার ঐ লৌহ-কপাট',
    artist: 'কাজী নজরুল ইসলাম',
    lyricist: 'কাজী নজরুল ইসলাম',
    album: 'ভাঙ্গার গান',
    genre: 'নজরুলগীতি',
    releaseYear: '1921',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'অন্যায় ও পরাধীনতার শৃঙ্খল ভাঙার অগ্নিঝরা নজরুলগীতি।',
    lyrics: `কারার ঐ লৌহ-কপাট
ভেঙে ফেল্ কর্ রে লোপাট
রক্ত-জমাট শিকল পূজার পাষাণ-বেদী!
ওরে ও তরুণ ঈশান!
বাজা তোর প্রলয়-বিষাণ!
ধ্বংস-নিশান উড়ুক প্রাচীর প্রাচীর ভেদি'॥

গাজনের বাজনা বাজা!
কে মালিক? কে সে রাজা?
কে দেয় সাজা মুক্ত-স্বাধীন সত্য কেরে?
হা হা হা পায় যে হাসি
ভগবান পরবে ফাঁসি
সর্বনাশী শিখায় এ হীন তথ্য কেরে?`,
    tags: ['নজরুলগীতি', 'বিদ্রোহী', 'ইতিহাস'],
  },
  {
    slug: 'bagichay-bulbuli-tui-nazrul',
    title: 'বাগিচায় বুলবুলি তুই',
    artist: 'কাজী নজরুল ইসলাম',
    lyricist: 'কাজী নজরুল ইসলাম',
    album: 'বুলবুল',
    genre: 'নজরুলগীতি',
    releaseYear: '1928',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'কাজী নজরুল ইসলামের অন্যতম জনপ্রিয় গজল ও সুরেলা রচনা।',
    lyrics: `বাগিচায় বুলবুলি তুই ফুল-শাখাতে দিস্নে আজি দোল।
আজো তার ফুল-কলিদের ঘুম টুটেনি তন্দ্রাতে বিলোল॥

আজো হায় রিক্ত শাখায় উত্তরী বায় ঝুরছে নিশিদিন,
আসেনি দক্ষিণ-হাওয়া, গজল-গাওয়া মৌমাছি বিভোল।

কবে সে ফুল-কুমারী ঘোমটা চিরি' আসবে বাহিরে,
শিশিরের স্নিগ্ধ ছোঁয়ায় রাঙবে কপোল খুলবে আঁখি-কোল॥

ফাগুনের মদির হাওয়ায় আসবে যবে নূতন বসন্ত,
মুকুলের ঘুম ভাঙাবে, উঠবে জেগে বনের কলরোল॥`,
    tags: ['নজরুলগীতি', 'গজল', 'ক্লাসিক'],
  },
  {
    slug: 'khachar-bhitor-ochin-pakhi-lalon',
    title: 'খাঁচার ভিতর অচিন পাখি',
    artist: 'ফকির লালন শাহ',
    lyricist: 'ফকির লালন শাহ',
    album: 'লালনগীতি সমগ্র',
    genre: 'লোকগান',
    releaseYear: '1850',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'বাউল সম্রাট ফকির লালন শাহের অমর দার্শনিক দেহতত্ত্বের গান।',
    lyrics: `খাঁচার ভিতর অচিন পাখি কেমনে আসে যায়।
ধরতে পারলে মনোবেড়ি দিতাম পাখির পায়॥

আট কুঠুরী নয় দরজা আঁটা,
মধ্যে মধ্যে ঝরকা কাঁটা,
তার উপরে সদর কোঠা, আয়না মহল তায়॥

কপালের ফের নইলে কি আর
পাখিটির এমন ব্যবহার,
খাঁচা ভেঙে পাখি আমার কোন বনে পালায়॥

মন তুই রইলি খাঁচার আশে,
খাঁচা যে তোর কাঁচা বাঁশের,
কোন দিন খাঁচা পড়বে খসে, লালন কয় ভেবে তাই॥`,
    tags: ['লালনগীতি', 'লোকগান', 'বাউল', 'বাংলাদেশ'],
  },
  {
    slug: 'milon-hobe-koto-dine-lalon',
    title: 'মিলন হবে কত দিনে',
    artist: 'ফকির লালন শাহ',
    lyricist: 'ফকির লালন শাহ',
    album: 'লালনগীতি সমগ্র',
    genre: 'লোকগান',
    releaseYear: '1860',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'আত্মানুসন্ধান ও মানবপ্রেমের চিরন্তন বাউল গান।',
    lyrics: `মিলন হবে কত দিনে
আমার মনের মানুষেরই সনে॥

চাতক প্রায় অহর্নিশি
চেয়ে আছে কালো শশী,
হব বলে চরণ-দাসী
ও তা হয় না কপাল-গুণে॥

মেঘের বিদ্যুৎ মেঘে যেমন
লুকালে না পায় অন্বেষণ,
কালারে হারায়ে তেমন
ঐ রূপ হেরি এ দর্পণে॥

যখন ও রূপ স্মরণ হয়
থাকে না লোকলজ্জার ভয়,
লালন ফকির ভেবে বলে সদায়
ও প্রেম যে করে সেই জানে॥`,
    tags: ['লালনগীতি', 'লোকগান', 'বাউল'],
  },
  {
    slug: 'dhano-dhanye-pushpe-bhora-dlroy',
    title: 'ধনধান্য পুষ্পভরা',
    artist: 'দ্বিজেন্দ্রলাল রায়',
    lyricist: 'দ্বিজেন্দ্রলাল রায়',
    album: 'দ্বিজেন্দ্রগীতি',
    genre: 'লোকগান',
    releaseYear: '1905',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'সকল দেশের সেরা স্বদেশের প্রকৃতি ও ভালোবাসার কালজয়ী বন্দনাগীতি।',
    lyrics: `ধনধান্য পুষ্পভরা আমাদের এই বসুন্ধরা
তাহার মাঝে আছে দেশ এক সকল দেশের সেরা।
ও সে স্বপ্ন দিয়ে তৈরি সে দেশ স্মৃতি দিয়ে ঘেরা।
এমন দেশটি কোথাও খুঁজে পাবে নাকো তুমি
সকল দেশের রাণী সে যে আমার জন্মভূমি॥

চন্দ্র সূর্য গ্রহ তারা কোথায় উজল এমন ধরা
কোথায় এমন খেলে তড়িৎ এমন কালো মেঘে।
তার পাখির ডাকে ঘুমিয়ে উঠি, পাখির ডাকে জেগে।
এমন দেশটি কোথাও খুঁজে পাবে নাকো তুমি
সকল দেশের রাণী সে যে আমার জন্মভূমি॥

এত স্নিগ্ধ নদী কাহার কোথায় এমন ধূম্র পাহাড়
কোথায় এমন হরিৎ ক্ষেত্র আকাশতলে মেশে।
এমন ধানের উপর ঢেউ খেলে যায় বাতাস কাহার দেশে।
এমন দেশটি কোথাও খুঁজে পাবে নাকো তুমি
সকল দেশের রাণী সে যে আমার জন্মভূমি॥

পুষ্পে পুষ্পে ভরা শাখী কুঞ্জে কুঞ্জে গাহে পাখি
গুঞ্জরিয়া আসে অলি পুঞ্জে পুঞ্জে ধেয়ে।
তারা ফুলের উপর ঘুমিয়ে পড়ে ফুলের মধু খেয়ে।
এমন দেশটি কোথাও খুঁজে পাবে নাকো তুমি
সকল দেশের রাণী সে যে আমার জন্মভূমি॥

ভাইয়ের মায়ের এত স্নেহ কোথায় গেলে পাবে কেহ
ও মা তোমার চরণ দুটি বক্ষে আমার ধরি।
আমার এই দেশেতে জন্ম যেন এই দেশেতে মরি।
এমন দেশটি কোথাও খুঁজে পাবে নাকো তুমি
সকল দেশের রাণী সে যে আমার জন্মভূমি॥`,
    tags: ['দেশাত্মবোধক', 'বাংলাদেশ', 'দ্বিজেন্দ্রগীতি'],
  },
  {
    slug: 'loke-bole-bolere-hason-raja',
    title: 'লোকে বলে বলেরে',
    artist: 'হাসন রাজা',
    lyricist: 'হাসন রাজা',
    album: 'হাসন রাজা সমগ্র',
    genre: 'লোকগান',
    releaseYear: '1900',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'মরমী কবি হাসন রাজার কালজয়ী দার্শনিক লোকগান।',
    lyrics: `লোকে বলে বলেরে, ঘর বাড়ি ভালা না আমার।
কি ঘর বানাইমু আমি শূন্যেরও মাঝার॥

ভালা কইরা ঘর বানাইয়া কয়দিন থাকমু আর,
আয়না দিয়া চাইয়া দেখি পাকনা চুল আমার॥

এ ভাবিয়া হাসন রাজা ঘর-দুয়ার না বান্ধে,
কোথায় নিয়া রাখব আল্লায়, তাই ভাবিয়া কান্দে॥

জানত যদি হাসন রাজা বাঁচব কতদিন,
বানাইত দালান-কোঠা করিয়া রঙিন॥`,
    tags: ['হাসন রাজা', 'লোকগান', 'মরমী গান'],
  },
  {
    slug: 'moder-gorob-moder-asha-atulprasad',
    title: 'মোদের গরব, মোদের আশা',
    artist: 'অতুলপ্রসাদ সেন',
    lyricist: 'অতুলপ্রসাদ সেন',
    album: 'কয়েকটি গান',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1925',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'বাংলা ভাষার গৌরব ও ভালোবাসা নিয়ে অতুলপ্রসাদ সেনের অমর গান।',
    lyrics: `মোদের গরব, মোদের আশা, আ মরি বাংলা ভাষা!
তোমার কোলে, তোমার বোলে, কতই শান্তি ভালোবাসা!
কি যাদু বাংলা গানে—গান গেয়ে দাঁড় মাঝি টানে,
গেয়ে গান নাচে বাউল, গান গেয়ে ধান কাটে চাষা॥

ঐ ভাষাতেই নিতাই গোরা, আনল ভক্তি-বন্যাধারা,
আছে কই এমন ভাষা, এমন দুঃখ-রস-নাশা!
ঐ ভাষাতেই প্রথম বোলে, ডাকনু মায়ে ‘মা মা’ বলে—
ঐ ভাষাতেই বলব হরি, সাঙ্গ হলে কাঁদা-হাসা॥

বাজিয়ে রবি তোমার বীণে, আনল মালা জগৎ জিনে,
তোমার চরণ-তীর্থে আজি, জগৎ করে যাওয়া-আসা॥
ঐ একি ভাষায়, ওরে মূঢ়, ডুবলি কেন দুঃখ-সাগরে—
বাংলা ভাষা, বাংলা আশা, বাংলা ভাষার ভালোবাসা॥`,
    tags: ['বাংলা ভাষা', 'দেশাত্মবোধক', 'অতুলপ্রসাদ'],
  },
  {
    slug: 'amar-poran-jaha-chay-rabindranath',
    title: 'আমার পরান যাহা চায়',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (প্রেম)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1884',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'ভালোবাসা ও নিঃস্বার্থ ত্যাগের চিরসবুজ রবীন্দ্রসঙ্গীত।',
    lyrics: `আমার পরান যাহা চায় তুমি তাই, তুমি তাই গো।
তোমা ছাড়া আর এ জগতে মোর কেহ নাই, কিছু নাই গো॥

তুমি সুখ যদি নাহি পাও, যাও সুখের সন্ধানে যাও—
আমি তোমারে পেয়েছি হৃদয়মাঝে, আর কিছু নাহি চাই গো॥

আমি তোমার বিরহে রহিব বিলীন, তোমারে করিব বাস—
দীর্ঘ দিবস, দীর্ঘ রজনী, দীর্ঘ বরষ-মাস।
যদি আর-কারে ভালোবাসো, যদি আর ফিরে নাহি আসো—
তবে তুমি যাহা চাও তাই যেন পাও, আমি যত দুখ পাই গো॥`,
    tags: ['রবীন্দ্রসঙ্গীত', 'প্রেম', 'চিরসবুজ'],
  },
  {
    slug: 'o-mon-romjaner-oi-rojar-sheshe-nazrul',
    title: 'ও মন রমজানের ঐ রোজার শেষে',
    artist: 'কাজী নজরুল ইসলাম',
    lyricist: 'কাজী নজরুল ইসলাম',
    album: 'ইসলামী গান',
    genre: 'নজরুলগীতি',
    releaseYear: '1932',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'বাঙালি মুসলমানদের ঈদ আনন্দের চিরন্তন ও সবচেয়ে জনপ্রিয় কাজী নজরুল ইসলামের গান।',
    lyrics: `ও মন রমজানের ঐ রোজার শেষে এলো খুশির ঈদ,
তুই আপনাকে আজ বিলিয়ে দে শোন আসমানি তাগিদ॥

তোর সোনা-দানা, বালাখানা সব রাহে লিল্লাহ,
দে যাকাত মুর্দা মুসলিমের আজ ভাঙাইতে নিঁদ॥

আজ পড়বি ঈদের নামাজ রে মন সেই সে ঈদগাহে,
যে ময়দানে সব গাজী মুসলিম হয়েছে শহীদ॥

আজ ভুলে যা তোর দোস্ত-দুশমন, হাত মেলাও হাতে,
তোর প্রেম দিয়ে কর বিশ্ব নিখিল ইসলামে মুরিদ॥`,
    tags: ['ঈদের গান', 'নজরুলগীতি', 'বাংলাদেশ'],
  },
  {
    slug: 'tumi-nirmol-koro-rajanikanta',
    title: 'তুমি নির্মল কর, মঙ্গল করে',
    artist: 'রজনীকান্ত সেন',
    lyricist: 'রজনীকান্ত সেন',
    album: 'বাণী',
    genre: 'লোকগান',
    releaseYear: '1902',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'মনকে পবিত্র ও সুন্দর করার কালজয়ী প্রার্থনামূলক বাংলা গান।',
    lyrics: `তুমি নির্মল কর, মঙ্গল করে মলিন মর্ম মুছায়ে;
তব, পুণ্য-কিরণ দিয়ে যাক মোর মোহ-কালিমা ঘুচায়ে॥

লক্ষ্য-শূন্য লক্ষ বাসনা ছুটিছে গভীর আঁধারে,
জানি না কখন ডুবে যাবে কোন্ অকূল গরল-পাথারে!
প্রভু, বিশ্ব-বিপদহন্তা, তুমি দাঁড়াও রুধিয়া পন্থা;
তব শ্রীচরণতলে নিয়ে এস, মোর মত্ত বাসনা ঘুচায়ে॥

আছ অনল-অনিলে, চির-নভোনীলে, ভূধর-সলিলে গহনে;
আছ বিটপীলতায়, জলদের গায়, শশী-তারকায় তপনে।
আমি নয়নে বসন বাঁধিয়া বসে আঁধারে মরি গো কাঁদিয়া;
আমি দেখি নাই কিছু, বুঝি নাই কিছু, দাও হে দেখায়ে বুঝায়ে॥`,
    tags: ['প্রার্থনা', 'রজনীকান্ত', 'ক্লাসিক'],
  },
  {
    slug: 'aguner-poroshmoni-rabindranath',
    title: 'আগুনের পরশমণি ছোঁয়াও প্রাণে',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (পূজা)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1914',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'আত্মশুদ্ধি ও আলোর পথে জাগরণের কালজয়ী সম্পূর্ণ রবীন্দ্রসঙ্গীত।',
    lyrics: `আগুনের পরশমণি ছোঁয়াও প্রাণে।
এ জীবন পুণ্য করো দহন-দানে॥

আমার এই দেহখানি তুলে ধরো,
তোমার ওই দেবালয়ের প্রদীপ করো—
নিশিদিন আলোক-শিখা জ্বলুক গানে॥

আঁধারের গায়ে গায়ে পরশ তব
সারা রাত ফোটাক তারা নব নব।
নয়নের দৃষ্টি হতে ঘুচবে কালো,
যেখানে পড়বে সেথায় দেখবে আলো—
ব্যথা মোর উঠবে জ্বলে ঊর্ধ্ব-পানে॥`,
    tags: ['রবীন্দ্রসঙ্গীত', 'পূজা', 'পূর্ণ লিরিক'],
  },
  {
    slug: 'tumi-robe-nirobe-rabindranath',
    title: 'তুমি রবে নীরবে',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (প্রেম)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1894',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'হৃদয়ের গভীরে নীরব ভালোবাসার চিরন্তন সম্পূর্ণ রবীন্দ্রসঙ্গীত।',
    lyrics: `তুমি রবে নীরবে হৃদয়ে মম
নিবিড় নিভৃত পূর্ণিমানিশীথিনী-সম॥

মম জীবনযৌবন মম অখিল ভুবন
তুমি ভরিবে গৌরবে নিশীথিনী-সম॥

জাগিবে একাকী তব করুণ আঁখি,
তব অঞ্চলছায়া মোরে রহিবে ঢাকি।
মম দুঃখবেদন মম সফল স্বপন
তুমি ভরিবে সৌরভে নিশীথিনী-সম॥`,
    tags: ['রবীন্দ্রসঙ্গীত', 'প্রেম', 'পূর্ণ লিরিক'],
  },
  {
    slug: 'aji-bangladesher-hridoy-hote-rabindranath',
    title: 'আজি বাংলাদেশের হৃদয় হতে',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (স্বদেশ)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1905',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'বাংলাদেশের রূপ, শক্তি ও মায়ের প্রতি শ্রদ্ধার অমর সম্পূর্ণ রচনা।',
    lyrics: `আজি বাংলাদেশের হৃদয় হতে কখন আপনি
তুমি এই অপরূপ রূপে বাহির হলে জননী!
ওগো মা, তোমায় দেখে দেখে আঁখি না ফিরে!
তোমার দুয়ার আজি খুলে গেছে সোনার মন্দিরে॥

ডান হাতে তোর খড়্গ জ্বলে, বাঁ হাত করে শঙ্কাহরণ,
দুই নয়নে স্নেহের হাসি, ললাটনেত্র আগুনবরণ।
ওগো মা, তোমায় দেখে দেখে আঁখি না ফিরে!
তোমার দুয়ার আজি খুলে গেছে সোনার মন্দিরে॥

তোমার মুক্তকেশের পুঞ্জ মেঘে লুকায় অশনি,
তোমার আঁচল ঝলে আকাশতলে রৌদ্রবসনী!
ওগো মা, তোমায় দেখে দেখে আঁখি না ফিরে!
তোমার দুয়ার আজি খুলে গেছে সোনার মন্দিরে॥`,
    tags: ['রবীন্দ্রসঙ্গীত', 'স্বদেশ', 'বাংলাদেশ'],
  },
  {
    slug: 'sedin-dujone-dulechinu-bone-rabindranath',
    title: 'সেদিন দুজনে দুলেছিনু বনে',
    artist: 'রবীন্দ্রনাথ ঠাকুর',
    lyricist: 'রবীন্দ্রনাথ ঠাকুর',
    album: 'গীতবিতান (প্রেম)',
    genre: 'রবীন্দ্রসঙ্গীত',
    releaseYear: '1895',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'স্মৃতি ও বসন্তের আবেগময় চিরসবুজ সম্পূর্ণ রবীন্দ্রসঙ্গীত।',
    lyrics: `সেদিন দুজনে দুলেছিনু বনে, ফুলডোরে বাঁধা ঝুলনা।
সেই স্মৃতিটুকু কভু খনে খনে যেন জাগে মনে ভুলো না॥

সেদিন বাতাসে ছিল তুমি জানো—আমারি মনের প্রলাপ জড়ানো,
আকাশে আকাশে আছিল ছড়ানো তোমার হাসির তুলনা॥

যেতে যেতে পথে পূর্ণিমারাতে চাঁদ উঠেছিল গগনে।
দেখা হয়েছিল তোমাতে আমাতে কী জানি কী মহালগনে।
এখন আমার বেলা নাহি আর, বহিব একাকী বিরহের ভার—
বাঁধিনু যে রাখি পরানে তোমার সে রাখি যেন গো খোলো না॥`,
    tags: ['রবীন্দ্রসঙ্গীত', 'স্মৃতি', 'প্রেম'],
  },
  {
    slug: 'barir-pashe-arshinagar-lalon',
    title: 'বাড়ির পাশে আরশিনগর',
    artist: 'ফকির লালন শাহ',
    lyricist: 'ফকির লালন শাহ',
    album: 'লালনগীতি সমগ্র',
    genre: 'লোকগান',
    releaseYear: '1855',
    coverArtUrl: '',
    isPublicDomain: true,
    summary: 'বাউল সাধক ফকির লালন শাহের বিশ্ববিখ্যাত সম্পূর্ণ দার্শনিক গান।',
    lyrics: `আমি একদিনও না দেখিলাম তারে।
আমার বাড়ির কাছে আরশিনগর,
ও এক পড়শি বসত করে॥

গ্রাম বেড়িয়া অগাধ পানি,
ও তার নাই কিনারা নাই তরণী পারে;
আমি বাঞ্ছা করি দেখব তারি,
আমি কেমনে সে গাঁয় যাই রে॥

কি বলব সেই পড়শির কথা,
ও তার হস্ত-পদ স্কন্ধ-মাথা নাই রে;
ও সে ক্ষণেক থাকে শূন্যের উপর,
আবার ক্ষণেক ভাসে নীরে॥

পড়শি যদি আমায় ছুঁতো,
আমার যম-যাতনা সকল যেতো দূরে;
আবার সে আর লালন একখানে রয়,
তবু লক্ষ যোজন ফাঁক রে॥`,
    tags: ['লালনগীতি', 'বাউল', 'লোকগান', 'বাংলাদেশ'],
  },
];

async function ensureSeedLyricsIfEmpty(): Promise<void> {
  if (Date.now() < quotaBackoffUntil) return;
  try {
    const existing = await col(COLLECTIONS.SONG_LYRICS).limit(1).get();
    if (!existing.empty) return;
    const now = Date.now();
    const batch = col(COLLECTIONS.SONG_LYRICS).firestore.batch();
    for (let i = 0; i < SEED_LYRICS.length; i++) {
      const item = SEED_LYRICS[i];
      const ref = col(COLLECTIONS.SONG_LYRICS).doc(item.slug);
      batch.set(
        ref,
        {
          ...item,
          createdAt: now - i * 1000,
          updatedAt: now - i * 1000,
        },
        { merge: true }
      );
    }
    await batch.commit();
    cachedLyrics = null;
    cachedLyricsAt = 0;
  } catch (err: any) {
    if (isQuotaError(err)) {
      quotaBackoffUntil = Date.now() + 30 * 60 * 1000;
    }
    console.warn('⚠️ Lyrics seed warning:', err?.message || err);
  }
}

export async function getCachedLyricsList(): Promise<SongLyricItem[]> {
  if (cachedLyrics && Date.now() - cachedLyricsAt < CACHE_TTL_MS) {
    return cachedLyrics;
  }
  if (Date.now() < quotaBackoffUntil) {
    return (
      cachedLyrics ||
      SEED_LYRICS.map((item, idx) => ({
        ...item,
        id: item.slug,
        createdAt: Date.now() - idx * 1000,
        updatedAt: Date.now() - idx * 1000,
      }))
    );
  }

  try {
    await ensureSeedLyricsIfEmpty();
    const snap = await col(COLLECTIONS.SONG_LYRICS).limit(150).get();
    const items: SongLyricItem[] = [];
    for (const d of snap.docs) {
      const raw = docToObject<any>(d);
      if (!raw || !raw.title) continue;
      if (String(raw.slug || d.id) === 'latest-bangla-modern-release-info') continue;
      items.push({
        id: String(raw.id || d.id),
        slug: String(raw.slug || d.id),
        title: String(raw.title || ''),
        artist: String(raw.artist || 'অজানা শিল্পী'),
        lyricist: String(raw.lyricist || ''),
        album: String(raw.album || 'একক গান'),
        genre: String(raw.genre || 'আধুনিক'),
        releaseYear: String(raw.releaseYear || ''),
        coverArtUrl: String(raw.coverArtUrl || ''),
        officialUrl: raw.officialUrl ? String(raw.officialUrl) : undefined,
        isPublicDomain: Boolean(raw.isPublicDomain),
        isAutoDiscovered: Boolean(raw.isAutoDiscovered),
        summary: String(raw.summary || ''),
        lyrics: String(raw.lyrics || ''),
        tags: Array.isArray(raw.tags) ? raw.tags.map((t: any) => String(t)).slice(0, 8) : [],
        createdAt: Number(raw.createdAt || Date.now()),
        updatedAt: Number(raw.updatedAt || Date.now()),
      });
    }

    items.sort((a, b) => {
      // Show songs with full lyrics FIRST, then newest releases
      const aHasLyrics = a.lyrics.trim().length > 0 ? 1 : 0;
      const bHasLyrics = b.lyrics.trim().length > 0 ? 1 : 0;
      if (aHasLyrics !== bHasLyrics) return bHasLyrics - aHasLyrics;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    if (items.length > 0) {
      // Merge newly added seed classics & prefer fuller authentic public-domain verses (zero extra Firestore writes!)
      const seedBySlug = new Map(SEED_LYRICS.map((s) => [s.slug, s]));
      for (let idx = 0; idx < items.length; idx++) {
        const cur = items[idx];
        const seed = seedBySlug.get(cur.slug);
        if (seed && seed.isPublicDomain && seed.lyrics.length > cur.lyrics.length) {
          items[idx] = { ...cur, lyrics: seed.lyrics, tags: seed.tags };
        }
      }
      const existingSlugs = new Set(items.map((x) => x.slug));
      for (let i = 0; i < SEED_LYRICS.length; i++) {
        const s = SEED_LYRICS[i];
        if (!existingSlugs.has(s.slug)) {
          items.push({
            ...s,
            id: s.slug,
            createdAt: Date.now() - i * 1000,
            updatedAt: Date.now() - i * 1000,
          });
        }
      }
      items.sort((a, b) => {
        const aHasLyrics = a.lyrics.trim().length > 0 ? 1 : 0;
        const bHasLyrics = b.lyrics.trim().length > 0 ? 1 : 0;
        if (aHasLyrics !== bHasLyrics) return bHasLyrics - aHasLyrics;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
      cachedLyrics = items;
      cachedLyricsAt = Date.now();
      return items;
    }
  } catch (err: any) {
    if (isQuotaError(err)) {
      quotaBackoffUntil = Date.now() + 30 * 60 * 1000;
      console.warn('⚠️ Lyrics Firestore quota reached — backing off 30m.');
    }
    if (cachedLyrics && cachedLyrics.length > 0) {
      return cachedLyrics;
    }
  }

  return (
    cachedLyrics ||
    SEED_LYRICS.map((item, idx) => ({
      ...item,
      id: item.slug,
      createdAt: Date.now() - idx * 1000,
      updatedAt: Date.now() - idx * 1000,
    }))
  );
}

function classifyDiscoveredGenre(trackName: string, primaryGenre: string): string {
  const low = `${trackName} ${primaryGenre}`.toLowerCase();
  if (low.includes('rabindra') || low.includes('tagore')) return 'রবীন্দ্রসঙ্গীত';
  if (low.includes('nazrul')) return 'নজরুলগীতি';
  if (low.includes('folk') || low.includes('lalon') || low.includes('baul')) return 'লোকগান';
  if (low.includes('rock') || low.includes('band') || low.includes('metal')) return 'ব্যান্ড';
  if (low.includes('soundtrack') || low.includes('ost') || low.includes('movie')) return 'চলচ্চিত্র';
  return 'আধুনিক';
}

/**
 * Automatically discovers new Bangladeshi song/album releases via the free public iTunes Search API.
 * Adds ONLY factual release metadata (title, artist, album, year, cover artwork, official link)
 * — NEVER scrapes or republishes copyrighted full song lyrics.
 */
let isDiscoveryRunning = false;
export async function discoverNewBanglaReleases(maxNew = 3): Promise<number> {
  if (isDiscoveryRunning || Date.now() < quotaBackoffUntil) return 0;
  isDiscoveryRunning = true;
  try {
    const terms = ['bangla song', 'bangladeshi music', 'dhaka band bangla'];
    const term = terms[Math.floor(Math.random() * terms.length)];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=12`,
      { signal: controller.signal }
    ).finally(() => clearTimeout(timer));

    if (!res.ok) return 0;
    const data = (await res.json()) as { results?: Array<Record<string, any>> };
    const results = Array.isArray(data?.results) ? data.results : [];
    if (results.length === 0) return 0;

    const existing = await getCachedLyricsList();
    const existingKeys = new Set(existing.map((it) => `${it.title.toLowerCase()}::${it.artist.toLowerCase()}`));

    // Prefer newest releases first
    results.sort((a, b) => {
      const ta = new Date(String(a.releaseDate || 0)).getTime() || 0;
      const tb = new Date(String(b.releaseDate || 0)).getTime() || 0;
      return tb - ta;
    });

    let added = 0;
    const now = Date.now();
    for (const r of results) {
      if (added >= maxNew) break;
      const title = String(r.trackName || '').trim().slice(0, 120);
      const artist = String(r.artistName || '').trim().slice(0, 100);
      if (!title || !artist) continue;
      if (/^(bangla song|various artists|unknown artist)$/i.test(artist)) continue;
      const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
      if (existingKeys.has(key)) continue;

      const album = String(r.collectionName || 'Single Release').trim().slice(0, 120);
      const releaseDateStr = String(r.releaseDate || '');
      const yearMatch = releaseDateStr.match(/^(\d{4})/);
      const releaseYear = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
      const artwork = String(r.artworkUrl100 || '').replace(/100x100bb/i, '400x400bb');
      const officialUrl = typeof r.trackViewUrl === 'string' && r.trackViewUrl.startsWith('https://')
        ? r.trackViewUrl
        : undefined;
      const genre = classifyDiscoveredGenre(title, String(r.primaryGenreName || ''));
      const slug = slugifyLyricTitle(title, artist);

      await col(COLLECTIONS.SONG_LYRICS).doc(slug).set(
        {
          slug,
          title,
          artist,
          lyricist: artist,
          album,
          genre,
          releaseYear,
          coverArtUrl: artwork.startsWith('https://') ? artwork : '',
          ...(officialUrl ? { officialUrl } : {}),
          isPublicDomain: false,
          isAutoDiscovered: true,
          summary: `${artist}-এর "${title}" গানটি (${album}, ${releaseYear}) নতুন রিলিজ হিসেবে স্বয়ংক্রিয়ভাবে যুক্ত হয়েছে। অফিসিয়াল প্ল্যাটফর্মে শুনতে নিচের লিংক ব্যবহার করুন।`,
          lyrics: '',
          tags: [genre, 'নতুন রিলিজ', artist.slice(0, 24), releaseYear],
          createdAt: now - added * 500,
          updatedAt: now - added * 500,
        },
        { merge: true }
      );
      existingKeys.add(key);
      added++;
    }

    if (added > 0) {
      cachedLyrics = null;
      cachedLyricsAt = 0;
    }
    return added;
  } catch (err: any) {
    if (isQuotaError(err)) {
      quotaBackoffUntil = Date.now() + 30 * 60 * 1000;
    }
    return 0;
  } finally {
    isDiscoveryRunning = false;
  }
}

let lyricsSchedulerStarted = false;
export function startLyricsAutoDiscovery(): void {
  if (lyricsSchedulerStarted) return;
  lyricsSchedulerStarted = true;

  // Gentle initial check after 45s (max 3 metadata entries)
  setTimeout(() => {
    discoverNewBanglaReleases(3).catch(() => {});
  }, 45 * 1000).unref?.();

  // Gentle recurring check every 6 hours to keep Firestore reads/writes minimal on free Spark plan
  setInterval(() => {
    discoverNewBanglaReleases(3).catch(() => {});
  }, 6 * 60 * 60 * 1000).unref?.();
}

/**
 * Bengali ↔ English artist spelling alias map so searches like "তাহাসান", "তাহসান", or "Tahsan"
 * always match cleanly against both local catalog and live iTunes Search API.
 */
const ARTIST_ALIASES: Array<{ en: string; variants: string[] }> = [
  { en: 'Tahsan', variants: ['তাহসান', 'তাহাসান', 'তাহসান খান', 'তাহাসান খান', 'tahsan', 'tahasan', 'tahsan khan'] },
  { en: 'James Nagar Baul', variants: ['জেমস', 'নগর বাউল', 'james', 'nagar baul'] },
  { en: 'Ayub Bachchu LRB', variants: ['আইয়ুব বাচ্চু', 'আইয়ুব বাচ্চু', 'এলআরবি', 'ayub bachchu', 'lrb'] },
  { en: 'Habib Wahid', variants: ['হাবিব', 'হাবিব ওয়াহিদ', 'হাবিব ওয়াহিদ', 'habib', 'habib wahid'] },
  { en: 'Minar Rahman', variants: ['মিনার', 'মিনার রহমান', 'minar', 'minar rahman'] },
  { en: 'Imran Mahmudul', variants: ['ইমরান', 'ইমরান মাহমুদুল', 'imran', 'imran mahmudul'] },
  { en: 'Pritom Hasan', variants: ['প্রিতম', 'প্রীতম', 'প্রিতম হাসান', 'pritom', 'pritom hasan'] },
  { en: 'Tanjib Sarowar', variants: ['তানজীব', 'তানজিব', 'তানজীব সারোয়ার', 'tanjib', 'tanjib sarowar'] },
  { en: 'Arnob', variants: ['অর্ণব', 'অর্নব', 'arnob', 'shayan chowdhury arnob'] },
  { en: 'Artcell', variants: ['আর্টসেল', 'artcell'] },
  { en: 'Warfaze', variants: ['ওয়ারফেজ', 'ওয়ারফেজ', 'warfaze'] },
  { en: 'Shironamhin', variants: ['শিরোনামহীন', 'shironamhin'] },
  { en: 'Ashes Bangladesh', variants: ['অ্যাশেজ', 'এশেজ', 'ashes'] },
  { en: 'Meghdol', variants: ['মেঘদল', 'meghdol'] },
  { en: 'Nemesis Bangla', variants: ['নেমেসিস', 'nemesis'] },
  { en: 'Hridoy Khan', variants: ['হৃদয় খান', 'হৃদয় খান', 'hridoy khan'] },
  { en: 'Bappa Mazumder', variants: ['বাপ্পা', 'বাপ্পা মজুমদার', 'bappa', 'bappa mazumder'] },
  { en: 'Nancy Bangla', variants: ['ন্যান্সি', 'ন্যানসি', 'nancy'] },
  { en: 'Dilshad Nahar Kona', variants: ['কণা', 'কনা', 'kona'] },
  { en: 'Porshi', variants: ['পড়শী', 'পড়শী', 'পড়শি', 'porshi'] },
  { en: 'Asif Akbar', variants: ['আসিফ', 'আসিফ আকবর', 'asif', 'asif akbar'] },
  { en: 'Andrew Kishore', variants: ['এন্ড্রু কিশোর', 'অ্যান্ড্রু কিশোর', 'andrew kishore'] },
  { en: 'Momtaz Begum', variants: ['মমতাজ', 'momtaz'] },
  { en: 'Monir Khan', variants: ['মনির খান', 'monir khan'] },
  { en: 'Topu', variants: ['তপু', 'topu'] },
  { en: 'Mahtim Shakib', variants: ['মাহতিম', 'মাহতিম শাকিব', 'mahtim', 'mahtim shakib'] },
  { en: 'Nachiketa', variants: ['নচিকেতা', 'nachiketa'] },
  { en: 'Anjan Dutt', variants: ['অঞ্জন', 'অঞ্জন দত্ত', 'anjan', 'anjan dutt'] },
  { en: 'Arijit Singh', variants: ['অরিজিৎ', 'অরিজিত', 'অরিজিৎ সিং', 'arijit', 'arijit singh'] },
  { en: 'Shreya Ghoshal', variants: ['শ্রেয়া', 'শ্রেয়া', 'শ্রেয়া ঘোষাল', 'shreya', 'shreya ghoshal'] },
  { en: 'Rabindranath Tagore', variants: ['রবীন্দ্র', 'রবীন্দ্রনাথ', 'ঠাকুর', 'রবীন্দ্রসঙ্গীত', 'rabindranath', 'tagore'] },
  { en: 'Kazi Nazrul Islam', variants: ['নজরুল', 'নজরুলগীতি', 'nazrul', 'kazi nazrul'] },
  { en: 'Lalon Fakir', variants: ['লালন', 'লালনগীতি', 'lalon', 'lalon fakir'] },
  { en: 'Hason Raja', variants: ['হাসন', 'হাসন রাজা', 'hason', 'hason raja'] },
  { en: 'Atulprasad Sen', variants: ['অতুলপ্রসাদ', 'atulprasad'] },
  { en: 'Dwijendralal Roy', variants: ['দ্বিজেন্দ্রলাল', 'দ্বিজেন্দ্রগীতি', 'dwijendralal'] },
  { en: 'Rajanikanta Sen', variants: ['রজনীকান্ত', 'rajanikanta'] },
];

function expandSearchQuery(rawQuery: string): { terms: string[]; itunesQuery: string } {
  const q = rawQuery.trim().toLowerCase().replace(/য়/g, 'য়').replace(/ড়/g, 'ড়').replace(/ঢ়/g, 'ঢ়');
  const terms = new Set<string>([q]);
  let itunesQuery = rawQuery.trim();

  for (const entry of ARTIST_ALIASES) {
    const matched = entry.variants.some((v) => {
      const nv = v.toLowerCase().replace(/য়/g, 'য়').replace(/ড়/g, 'ড়').replace(/ঢ়/g, 'ঢ়');
      return q.includes(nv) || nv.includes(q);
    });
    if (matched) {
      terms.add(entry.en.toLowerCase());
      for (const v of entry.variants) terms.add(v.toLowerCase());
      itunesQuery = entry.en;
      break;
    }
  }
  return { terms: Array.from(terms), itunesQuery };
}

const LIVE_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const liveSearchCache = new Map<string, { at: number; items: SongLyricItem[] }>();
const liveSongBySlug = new Map<string, SongLyricItem>();

async function searchItunesLive(itunesQuery: string): Promise<SongLyricItem[]> {
  const key = itunesQuery.trim().toLowerCase();
  if (!key || key.length < 2) return [];

  const cached = liveSearchCache.get(key);
  if (cached && Date.now() - cached.at < LIVE_SEARCH_CACHE_TTL_MS) {
    return cached.items;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(itunesQuery)}&media=music&entity=song&limit=18`;
    const res = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) return [];

    const data = (await res.json()) as { results?: Array<Record<string, any>> };
    const results = Array.isArray(data?.results) ? data.results : [];
    const seen = new Set<string>();
    const items: SongLyricItem[] = [];
    const now = Date.now();

    for (const r of results) {
      const title = String(r.trackName || '').trim().slice(0, 120);
      const artist = String(r.artistName || '').trim().slice(0, 100);
      if (!title || !artist) continue;
      if (/^(bangla song|various artists|unknown artist)$/i.test(artist)) continue;

      const dedupKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);

      const album = String(r.collectionName || 'Single Release').trim().slice(0, 120);
      const releaseDateStr = String(r.releaseDate || '');
      const yearMatch = releaseDateStr.match(/^(\d{4})/);
      const releaseYear = yearMatch ? yearMatch[1] : '';
      const artwork = String(r.artworkUrl100 || '').replace(/100x100bb/i, '400x400bb');
      const officialUrl =
        typeof r.trackViewUrl === 'string' && r.trackViewUrl.startsWith('https://')
          ? r.trackViewUrl
          : undefined;
      const genre = classifyDiscoveredGenre(title, String(r.primaryGenreName || ''));
      const slug = slugifyLyricTitle(title, artist);

      const song: SongLyricItem = {
        id: slug,
        slug,
        title,
        artist,
        lyricist: artist,
        album,
        genre,
        releaseYear,
        coverArtUrl: artwork.startsWith('https://') ? artwork : '',
        ...(officialUrl ? { officialUrl } : {}),
        isPublicDomain: false,
        isAutoDiscovered: true,
        summary: `${artist}-এর "${title}" গানটি (${album}${releaseYear ? `, ${releaseYear}` : ''})। অফিসিয়াল প্ল্যাটফর্মে শুনতে বা অফিসিয়াল লিরিক দেখতে নিচের বাটনগুলো ব্যবহার করুন।`,
        lyrics: '',
        tags: [genre, artist.slice(0, 24), ...(releaseYear ? [releaseYear] : [])],
        createdAt: now,
        updatedAt: now,
      };
      items.push(song);
      liveSongBySlug.set(slug.toLowerCase(), song);
    }

    if (liveSearchCache.size > 100) {
      const oldestKey = liveSearchCache.keys().next().value;
      if (oldestKey) liveSearchCache.delete(oldestKey);
    }
    if (liveSongBySlug.size > 500) {
      liveSongBySlug.clear();
      for (const it of items) liveSongBySlug.set(it.slug.toLowerCase(), it);
    }

    liveSearchCache.set(key, { at: Date.now(), items });
    return items;
  } catch {
    return [];
  }
}

/**
 * GET /api/lyrics?genre=...&q=...&limit=60
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const genre = String(req.query.genre || '').trim();
    const rawQ = String(req.query.q || '').trim().slice(0, 80);
    const limit = Math.min(120, Math.max(1, Number(req.query.limit) || 60));

    let list = await getCachedLyricsList();
    if (genre && genre !== 'সব' && genre !== 'all') {
      list = list.filter((it) => it.genre.toLowerCase() === genre.toLowerCase());
    }

    let usedLiveSearch = false;
    if (rawQ) {
      const { terms, itunesQuery } = expandSearchQuery(rawQ);
      const localMatches = list.filter((it) => {
        const hay = `${it.title} ${it.artist} ${it.lyricist} ${it.album} ${it.genre} ${it.tags.join(' ')}`
          .toLowerCase()
          .replace(/য়/g, 'য়')
          .replace(/ড়/g, 'ড়')
          .replace(/ঢ়/g, 'ঢ়');
        return terms.some((t) => hay.includes(t));
      });

      if (localMatches.length < 3) {
        const liveItems = await searchItunesLive(itunesQuery);
        if (liveItems.length > 0) {
          usedLiveSearch = true;
          const seen = new Set(localMatches.map((m) => `${m.title.toLowerCase()}::${m.artist.toLowerCase()}`));
          for (const item of liveItems) {
            const k = `${item.title.toLowerCase()}::${item.artist.toLowerCase()}`;
            if (!seen.has(k)) {
              localMatches.push(item);
              seen.add(k);
            }
          }
        }
      }
      list = localMatches;
    }

    return res.json({
      songs: list.slice(0, limit),
      total: list.length,
      genres: LYRICS_GENRES,
      ...(usedLiveSearch ? { liveSearch: true } : {}),
    });
  } catch (err: any) {
    console.error('Public /api/lyrics error:', err);
    return res.json({
      songs:
        cachedLyrics ||
        SEED_LYRICS.map((item, idx) => ({
          ...item,
          id: item.slug,
          createdAt: Date.now() - idx * 1000,
          updatedAt: Date.now() - idx * 1000,
        })),
      total: cachedLyrics?.length || SEED_LYRICS.length,
      genres: LYRICS_GENRES,
    });
  }
});

export async function findPublishedLyricBySlug(slugOrId: string): Promise<SongLyricItem | null> {
  const key = String(slugOrId || '').trim().toLowerCase();
  if (!key) return null;
  const list = await getCachedLyricsList();
  return (
    list.find((s) => s.slug.toLowerCase() === key || s.id.toLowerCase() === key) ||
    liveSongBySlug.get(key) ||
    null
  );
}

/**
 * GET /api/lyrics/:slugOrId
 */
router.get('/:slugOrId', async (req: Request, res: Response) => {
  try {
    const slugOrId = String(req.params.slugOrId || '').trim().toLowerCase();
    const list = await getCachedLyricsList();
    const song =
      list.find((s) => s.slug.toLowerCase() === slugOrId || s.id.toLowerCase() === slugOrId) ||
      liveSongBySlug.get(slugOrId) ||
      null;
    if (!song) {
      return res.status(404).json({ error: 'গানটি পাওয়া যায়নি।' });
    }
    const related = list
      .filter((s) => s.id !== song.id && s.genre === song.genre)
      .concat(list.filter((s) => s.id !== song.id && s.genre !== song.genre))
      .slice(0, 6);
    return res.json({ song, related });
  } catch {
    return res.status(500).json({ error: 'গান লোড করতে সমস্যা হয়েছে।' });
  }
});

export default router;
