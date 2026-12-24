/**
 * Standalone HTML / SEO Head / Robots / Sitemap / Manifest helpers for clipsave.twinghisabi.site
 * Strictly isolates ClipSave from TwingHisabi accounting software, splash screens, logos, and Google AdSense.
 */

export const PUBLIC_MAIN_HOST = (process.env.PUBLIC_MAIN_HOST || 'twinghisabi.site').toLowerCase().trim();
export const SAVE_HOST_DEFAULT = PUBLIC_MAIN_HOST;

const SAVE_ROUTE_PATHS = new Set([
  '/save',
  '/downloader',
  '/apps',
  '/facebook-video-downloader',
  '/tiktok-video-downloader',
  '/instagram-video-downloader',
  '/youtube-video-downloader',
  '/fb-downloader',
  '/tt-downloader',
  '/ig-downloader',
  '/yt-downloader',
  '/youtube-shorts-downloader',
  '/news',
  '/lyrics',
]);

export function isSaveDownloaderRequestHost(rawHost: string): boolean {
  const host = String(rawHost || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .split(':')[0];
  if (!host) return false;
  return (
    host === 'clipsave.twinghisabi.site' ||
    host.startsWith('clipsave.')
  );
}

export function isSaveDownloaderPath(pathname: string): boolean {
  const clean = (String(pathname || '/').replace(/\/+$/, '') || '/').toLowerCase();
  return (
    SAVE_ROUTE_PATHS.has(clean) ||
    clean.startsWith('/apps/') ||
    clean.startsWith('/news/') ||
    clean.startsWith('/lyrics/')
  );
}

export function buildClipSaveManifest() {
  return {
    id: '/',
    name: 'TwingHisabi — News, Apps, Video Downloader & Business Platform',
    short_name: 'TwingHisabi',
    description:
      'TwingHisabi offers daily Bangla news, a curated App Store, free HD video downloader for Facebook, TikTok & Instagram Reels, and business accounting software.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f8fafc',
    theme_color: '#0f172a',
    lang: 'en',
    dir: 'ltr',
    categories: ['utilities', 'multimedia', 'news', 'business'],
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
    ],
  };
}

interface SeoMeta {
  siteName: string;
  title: string;
  description: string;
  keywords: string;
  canonicalPath: string;
  h1: string;
  leadBn: string;
  leadEn: string;
  steps: Array<{ name: string; text: string }>;
  faqs: Array<{ q: string; a: string }>;
}

export interface SeoAppDetail {
  id: string;
  slug: string;
  name: string;
  developer: string;
  platform: string;
  category: string;
  version: string;
  fileSize: string;
  shortDescription: string;
  fullDescription: string;
  rating: number;
  downloadsCount: number;
  updatedAt: number;
}

export interface SeoNewsDetail {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  content: string;
  author: string;
  tags?: string[];
  publishedAt: number;
  updatedAt: number;
}

export interface SeoLyricDetail {
  id: string;
  slug: string;
  title: string;
  artist: string;
  lyricist: string;
  album: string;
  genre: string;
  releaseYear: string;
  coverArtUrl?: string;
  isPublicDomain: boolean;
  summary: string;
  lyrics: string;
  tags?: string[];
  updatedAt: number;
}

function escHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPlatformLabel(p: string): string {
  const low = String(p || '').toLowerCase();
  if (low === 'android') return 'Android APK';
  if (low === 'windows') return 'Windows PC';
  if (low === 'mac') return 'macOS';
  if (low === 'linux') return 'Linux';
  if (low === 'web') return 'Web App';
  return 'App';
}

export function getSaveSeoMetaForPath(pathname: string): SeoMeta {
  const clean = String(pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';

  if (clean === '/news' || clean.startsWith('/news/')) {
    return {
      siteName: 'TwingHisabi নিউজ',
      title: 'TwingHisabi নিউজ — বাংলা ও বিশ্বের সর্বশেষ খবর, প্রযুক্তি ও ফিচার',
      description:
        'বাংলাদেশ, আন্তর্জাতিক, প্রযুক্তি, ব্যবসা, খেলা, বিনোদন ও প্রয়োজনীয় টিপস — সবার আগে নির্ভুল সংবাদ পড়ুন TwingHisabi নিউজ-এ।',
      keywords:
        'twinghisabi news, bangla news, breaking news bangladesh, tech news bangla, বাংলা খবর, সর্বশেষ সংবাদ, প্রযুক্তি খবর, ব্যবসায়িক খবর',
      canonicalPath: '/news',
      h1: 'TwingHisabi নিউজ — সর্বশেষ বাংলা সংবাদ ও ব্লগ',
      leadEn: 'Read the latest breaking news, technology updates, business reports, sports, entertainment, and how-to guides on TwingHisabi News.',
      leadBn: 'বাংলাদেশ, আন্তর্জাতিক, প্রযুক্তি, ব্যবসা, খেলা ও বিনোদনের সর্বশেষ ও নির্ভরযোগ্য খবর এক জায়গায়।',
      steps: [
        { name: 'ক্যাটাগরি বেছে নিন', text: 'সর্বশেষ, বাংলাদেশ, আন্তর্জাতিক, প্রযুক্তি, খেলা ও বিনোদন থেকে পছন্দের খবর দেখুন।' },
        { name: 'বিস্তারিত পড়ুন', text: 'যেকোনো শিরোনামে ক্লিক করে পূর্ণাঙ্গ প্রতিবেদন ও ছবি দেখুন।' },
        { name: 'শেয়ার করুন', text: 'Facebook, WhatsApp, Telegram ও অন্যান্য সোশ্যাল মিডিয়ায় সহজেই খবর শেয়ার করুন।' },
      ],
      faqs: [
        { q: 'TwingHisabi নিউজ-এ কী ধরনের খবর পাওয়া যায়?', a: 'বাংলাদেশ, আন্তর্জাতিক, প্রযুক্তি, ব্যবসা ও অর্থনীতি, খেলা, বিনোদন, জীবনযাপন ও প্রয়োজনীয় টিউটোরিয়াল।' },
      ],
    };
  }

  if (clean === '/lyrics' || clean.startsWith('/lyrics/')) {
    return {
      siteName: 'TwingHisabi Lyrics',
      title: 'বাংলা গানের লিরিক ও নতুন রিলিজ ডিরেক্টরি | TwingHisabi Lyrics',
      description:
        'রবীন্দ্রসঙ্গীত, নজরুলগীতি, লালনগীতি ও কালজয়ী বাংলা গানের সম্পূর্ণ লিরিক এবং নতুন বাংলাদেশি গান ও অ্যালবাম রিলিজের নিয়মিত আপডেট পড়ুন TwingHisabi-তে।',
      keywords:
        'bangla lyrics, বাংলা গানের লিরিক, rabindra sangeet lyrics, lalon geeti lyrics, nazrul geeti lyrics, bangla song release, রবীন্দ্রসঙ্গীত লিরিক, লালনগীতি লিরিক, বাংলা গান, twinghisabi lyrics',
      canonicalPath: '/lyrics',
      h1: 'বাংলা গানের লিরিক ও নতুন রিলিজ ডিরেক্টরি',
      leadEn: 'Browse complete public-domain Bengali classic song lyrics and discover latest Bangladeshi music releases, album details, and official listen links.',
      leadBn: 'রবীন্দ্রসঙ্গীত, নজরুলগীতি, লালনগীতি ও কালজয়ী বাংলা গানের সম্পূর্ণ লিরিক এবং বাংলাদেশের নতুন গানের নিয়মিত আপডেট।',
      steps: [
        { name: 'গান বা শিল্পী খুঁজুন', text: 'সার্চ বক্সে বাংলা বা ইংরেজিতে গান কিংবা শিল্পীর নাম লিখুন।' },
        { name: 'সম্পূর্ণ লিরিক পড়ুন', text: 'কপিরাইটমুক্ত কালজয়ী বাংলা গানের পূর্ণাঙ্গ লিরিক পড়ুন ও কপি করুন।' },
        { name: 'অফিসিয়াল প্ল্যাটফর্মে শুনুন', text: 'আধুনিক ও নতুন রিলিজ হওয়া গানগুলোর অফিসিয়াল শোনা ও লিরিক লিংক পান।' },
      ],
      faqs: [
        { q: 'এখানে কী ধরনের গানের সম্পূর্ণ লিরিক পাওয়া যায়?', a: 'রবীন্দ্রসঙ্গীত, লালনগীতি, হাসন রাজার গান, দ্বিজেন্দ্রগীতি, অতুলপ্রসাদ ও রজনীকান্তের কালজয়ী বাংলা গানের সম্পূর্ণ লিরিক এবং নতুন বাংলাদেশি গানের রিলিজ তথ্য।' },
      ],
    };
  }

  if (clean === '/apps' || clean.startsWith('/apps/')) {
    return {
      siteName: 'TwingHisabi Apps',
      title: 'TwingHisabi Apps: Free Android & PC Software Store',
      description:
        'Browse and download verified free Android APKs, Windows software, macOS tools, Linux packages, and web apps with direct official download links on TwingHisabi.',
      keywords:
        'twinghisabi apps, free software download, android apk download, windows software download, mac apps, linux software, web apps, free no watermark apps',
      canonicalPath: '/apps',
      h1: 'TwingHisabi Apps: Free Android & PC Software Store',
      leadEn: 'Browse Android APKs, Windows desktop software, macOS tools, Linux packages, and web apps with direct verified official download links.',
      leadBn: 'Always free, official, and watermark-free releases with automatic version tracking and previous version history.',
      steps: [
        { name: 'Browse or Search', text: 'Filter by Android, Windows, macOS, Linux, or Web, or search for any software by name.' },
        { name: 'Open App Details', text: 'Review latest version, release notes, file size, previous versions, rating, and verified official download source.' },
        { name: 'Download Directly', text: 'Click Download to get the app straight from its official or trusted source.' },
      ],
      faqs: [
        { q: 'Does TwingHisabi host APK or EXE files on its servers?', a: 'No. Every app links directly to its official website or trusted release source such as GitHub Releases, F-Droid, Google Play, or Microsoft Store.' },
        { q: 'Are apps available for both mobile and computer?', a: 'Yes, you can browse free official apps across Android, Windows, macOS, Linux, and Web categories.' },
      ],
    };
  }

  if (clean.includes('facebook') || clean === '/fb-downloader') {
    return {
      siteName: 'TwingHisabi',
      title: 'Facebook Video Downloader Online - Download Facebook Videos | TwingHisabi',
      description:
        'Facebook Video Downloader Online – Fast FB download & Facebook video download in HD/SD MP4. Save Reels, Watch & fb.watch clips free on TwingHisabi.',
      keywords:
        'twinghisabi, twinghisabi.site, fb download, fb video download, facebook video download, facebook video downloader, fb reels download, facebook reels download, download facebook video hd, fb watch download, fb mp4 download, ফেসবুক ভিডিও ডাউনলোড, ফেসবুক রিলস ডাউনলোড',
      canonicalPath: '/facebook-video-downloader',
      h1: 'Facebook Video Downloader Online - Download Facebook Videos',
      leadEn: 'Use TwingHisabi for fast FB download and Facebook video download from any public post, Watch clip, fb.watch link, or Facebook Reel in HD or SD MP4.',
      leadBn: 'যেকোনো পাবলিক Facebook ভিডিও, Watch, fb.watch বা Reels লিংক পেস্ট করে একদম ফ্রি HD বা SD কোয়ালিটিতে FB video download করুন।',
      steps: [
        { name: 'Copy Facebook Video Link', text: 'Open Facebook, tap Share on any public video or Reel, and choose Copy Link.' },
        { name: 'Paste on TwingHisabi', text: `Paste the copied link in the input bar on ${SAVE_HOST_DEFAULT}/facebook-video-downloader and press Download.` },
        { name: 'Save HD or SD MP4', text: 'Select Download Video in HD or Normal Quality to save the MP4 file directly to your device.' },
      ],
      faqs: [
        { q: 'How do I do FB video download in HD on mobile?', a: 'Copy the public Facebook video or Reel link, paste it into TwingHisabi, tap Download, and pick the HD MP4 option to save it directly to your phone gallery.' },
        { q: 'ফেসবুক রিলস ও ভিডিও ডাউনলোড করতে কি অ্যাপ লাগে?', a: 'না, কোনো অ্যাপ বা লগইন ছাড়াই Android, iPhone ও কম্পিউটারের Chrome ব্রাউজার থেকে সরাসরি ডাউনলোড করা যায়।' },
      ],
    };
  }

  if (clean.includes('tiktok') || clean === '/tt-downloader') {
    return {
      siteName: 'TwingHisabi',
      title: 'TikTok Video Downloader Online - No Watermark HD & MP3 | TwingHisabi',
      description:
        'Free TikTok download & TikTok video download without watermark in HD MP4 or MP3 audio. Fast online saver on mobile & PC at TwingHisabi.',
      keywords:
        'twinghisabi, twinghisabi.site, tiktok download, tiktok video download, tiktok video downloader, tiktok download without watermark, tiktok no watermark, save tiktok hd, tiktok mp3 download, tt video download, টিকটক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড ওয়াটারমার্ক ছাড়া',
      canonicalPath: '/tiktok-video-downloader',
      h1: 'TikTok Video Downloader Online - No Watermark HD & MP3',
      leadEn: 'Fast TikTok download and TikTok video download without watermark in crisp HD MP4 and original MP3 audio free online on TwingHisabi.',
      leadBn: 'লোগো ও ওয়াটারমার্ক ছাড়াই যেকোনো পাবলিক TikTok ভিডিও HD MP4 এবং আলাদা MP3 অডিও ডাউনলোড করুন।',
      steps: [
        { name: 'Copy TikTok Link', text: 'Open TikTok, tap Share on any public video, and tap Copy Link.' },
        { name: 'Paste in TwingHisabi', text: 'Paste the URL into TwingHisabi TikTok Downloader and tap Download.' },
        { name: 'Download Without Watermark', text: 'Choose HD Video (No Watermark) MP4 or Original Audio MP3 to save immediately.' },
      ],
      faqs: [
        { q: 'How do I download TikTok videos without watermark?', a: 'Copy the public TikTok link, paste it into TwingHisabi, press Download, and select HD Video (No Watermark) MP4.' },
        { q: 'টিকটক ভিডিওর শুধু অডিও (MP3) ডাউনলোড করা যাবে?', a: 'হ্যাঁ, ভিডিও লিংক পেস্ট করলে ওয়াটারমার্ক ছাড়া MP4-এর পাশাপাশি Original Audio MP3 অপশনও দেখাবে।' },
      ],
    };
  }

  if (clean.includes('instagram') || clean === '/ig-downloader') {
    return {
      siteName: 'TwingHisabi',
      title: 'Instagram Video Downloader Online - Download IG Reels HD | TwingHisabi',
      description:
        'Free Instagram video download & IG Reels downloader online in HD MP4. Save public Instagram videos with no app or login on TwingHisabi.',
      keywords:
        'twinghisabi, twinghisabi.site, instagram video download, instagram download, instagram reels download, ig video download, ig reels downloader, save instagram video hd, insta video download, insta reels download, ইনস্টাগ্রাম ভিডিও ডাউনলোড, ইনস্টাগ্রাম রিলস ডাউনলোড',
      canonicalPath: '/instagram-video-downloader',
      h1: 'Instagram Video Downloader Online - Download IG Reels HD',
      leadEn: 'Fast Instagram video download on TwingHisabi to save public Instagram Reels and video posts cleanly in HD MP4 from any browser.',
      leadBn: 'পাবলিক Instagram Reels ও ভিডিও পোস্ট কোনো অ্যাপ ছাড়াই সরাসরি গ্যালারিতে HD MP4-এ সেভ করুন।',
      steps: [
        { name: 'Copy Instagram Reel Link', text: 'Tap the Share or three-dot icon on a public Instagram Reel or video and copy the link.' },
        { name: 'Paste into TwingHisabi', text: 'Paste the Instagram link above and click Download.' },
        { name: 'Save HD Video', text: 'Tap Save to download the Reel MP4 directly to your phone or computer.' },
      ],
      faqs: [
        { q: 'Can I save Instagram Reels without watermark?', a: 'Yes, public Instagram Reels downloaded through TwingHisabi are saved directly as clean HD MP4 files.' },
        { q: 'প্রাইভেট ইনস্টাগ্রাম অ্যাকাউন্টের ভিডিও কি নামানো যাবে?', a: 'না, প্রাইভেসি নীতিমালা মেনে শুধুমাত্র পাবলিক ভিডিও ও রিলস ডাউনলোড করা যায়।' },
      ],
    };
  }

  return {
    siteName: 'TwingHisabi',
    title: 'TwingHisabi — Video Downloader, News, Apps & Business Accounting Software',
    description:
      'TwingHisabi offers a free online video downloader for Facebook, TikTok (no watermark & MP3) & Instagram Reels, plus Bangla news, apps & business accounting software.',
    keywords:
      'twinghisabi, twinghisabi.site, video downloader, online video downloader, free online video downloader, fb download, fb video download, facebook video download, facebook reels download, tiktok download, tiktok video download, tiktok no watermark, tiktok mp3 download, instagram video download, instagram reels download, business accounting software bangladesh, pos software bangladesh, হিসাব খাতা অ্যাপ, ব্যবসায়িক হিসাবি সফটওয়্যার, ভিডিও ডাউনলোডার, ফেসবুক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড, ইনস্টাগ্রাম ভিডিও ডাউনলোড',
    canonicalPath: '/downloader',
    h1: 'TwingHisabi: Free Online Video Downloader & Business Platform',
    leadEn: 'TwingHisabi is an all-in-one platform featuring a free online video downloader for Facebook, TikTok (no watermark & MP3), and Instagram Reels, daily Bangla news, an App Store, and TwingHisabi Business Accounting Software.',
    leadBn: 'Facebook ভিডিও ও Reels ডাউনলোড, ওয়াটারমার্ক ছাড়া TikTok ভিডিও/MP3, Instagram Reels ডাউনলোড, প্রতিদিনের বাংলা খবর, অ্যাপ স্টোর এবং ব্যবসায়িক হিসাবি সফটওয়্যার—সব এক জায়গায়।',
    steps: [
      { name: 'Copy Public Video Link', text: 'Copy the share URL from Facebook, TikTok, or Instagram.' },
      { name: 'Paste & Analyze', text: 'Paste the link into TwingHisabi Video Downloader and tap Download.' },
      { name: 'Save HD MP4 or MP3', text: 'Pick your preferred quality (HD, SD, No Watermark, or MP3) and save immediately.' },
    ],
    faqs: [
      { q: 'How do I do FB video download or TikTok download free?', a: 'Copy any public Facebook, TikTok, or Instagram video link, paste it into TwingHisabi, press Download, and save in HD MP4 or MP3.' },
      { q: 'Is TwingHisabi free for Facebook, TikTok and Instagram video downloads?', a: 'Yes. TwingHisabi Video Downloader works free in any mobile or desktop browser with no app install or login required for public videos.' },
      { q: 'Where can I access TwingHisabi Business Accounting Software?', a: 'Click Business Platform in the menu or visit twinghisabi.site/login to manage sales, dues, inventory, POS, Somity, and garments overtime accounts.' },
    ],
  };
}

/**
 * Rebuilds a clean standalone HTML document for clipsave.twinghisabi.site while preserving
 * Vite built JS/CSS assets and stripping all TwingHisabi / Google AdSense references.
 */
export function transformHtmlForSaveSubdomain(
  html: string,
  pathname: string,
  hostHeader: string,
  appDetail?: SeoAppDetail | null,
  newsDetail?: SeoNewsDetail | null,
  lyricDetail?: SeoLyricDetail | null
): string {
  const host = String(hostHeader || '').split(',')[0].trim().split(':')[0].toLowerCase() || SAVE_HOST_DEFAULT;
  const origin = host.includes('localhost') || host.includes('127.0.0.1') ? `http://${host}` : `https://${SAVE_HOST_DEFAULT}`;

  let meta = getSaveSeoMetaForPath(pathname);
  let canonicalUrl = `${origin}${meta.canonicalPath}`;
  let ogImageUrl = `${origin}/twingsave-og.jpg`;
  let ogImgType = 'image/jpeg';
  let ogImgW = '1200';
  let ogImgH = '675';
  let ogType = 'website';
  let articleMetaTags = '';

  if (appDetail) {
    const platLabel = formatPlatformLabel(appDetail.platform);
    const verLabel = appDetail.version && !/^latest$/i.test(appDetail.version) ? ` v${appDetail.version}` : ' Latest Version';
    const appTitle = `${appDetail.name} Free Download for ${platLabel} (${verLabel.trim()}) – Official Safe Link | TwingHisabi`;
    const descBase =
      appDetail.shortDescription ||
      (appDetail.fullDescription || '').slice(0, 140) ||
      `Download ${appDetail.name}${verLabel} for ${platLabel} free in ${appDetail.category}.`;
    const appDesc = `${descBase}${appDetail.fileSize && appDetail.fileSize !== 'Varies' ? ` Size: ${appDetail.fileSize}.` : ''} Official safe free download on TwingHisabi Apps.`.slice(0, 160);
    meta = {
      siteName: 'TwingHisabi Apps',
      title: appTitle,
      description: appDesc,
      keywords: [
        `${appDetail.name} free download`,
        `${appDetail.name} download for ${platLabel}`,
        `${appDetail.name} latest version`,
        `${appDetail.name} official download`,
        `${appDetail.name} ${appDetail.platform}`,
        appDetail.category,
        appDetail.developer,
        'free software download',
        'no watermark',
        'safe official installer',
        'twinghisabi apps',
      ]
        .filter(Boolean)
        .join(', '),
      canonicalPath: `/apps/${encodeURIComponent(appDetail.slug)}`,
      h1: `${appDetail.name} Free Download for ${platLabel}`,
      leadEn: appDesc,
      leadBn: `Download ${appDetail.name}${verLabel} for ${platLabel} free in the ${appDetail.category} category directly from the verified official publisher link.`,
      steps: [
        { name: 'Check App Details', text: `Review ${appDetail.name}${verLabel} compatibility, size, category, and official publisher info.` },
        { name: 'Click Download', text: 'Press the Download button to prepare the safe official external link.' },
        { name: 'Install Safely', text: 'Install directly from the official publisher website with zero cracked or modded files.' },
      ],
      faqs: [
        { q: `How to download ${appDetail.name} free for ${platLabel}?`, a: `Click the Download button on this page to get ${appDetail.name}${verLabel} safely from its verified official source.` },
        { q: `Is ${appDetail.name} safe on TwingHisabi?`, a: `Yes, TwingHisabi links only to verified official free versions and never hosts cracked or modified APKs.` },
      ],
    };
    canonicalUrl = `${origin}/apps/${encodeURIComponent(appDetail.slug)}`;
    ogImageUrl = `${origin}/api/apps/${encodeURIComponent(appDetail.slug)}/icon`;
    ogImgType = 'image/webp';
    ogImgW = '192';
    ogImgH = '192';
  } else if (newsDetail) {
    const descBase = (newsDetail.excerpt || newsDetail.content || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    const pubIso = new Date(newsDetail.publishedAt || Date.now()).toISOString();
    const modIso = new Date(newsDetail.updatedAt || newsDetail.publishedAt || Date.now()).toISOString();
    meta = {
      siteName: 'TwingHisabi নিউজ',
      title: `${newsDetail.title} | TwingHisabi নিউজ`,
      description: descBase || newsDetail.title,
      keywords: [newsDetail.category, ...(newsDetail.tags || []), 'TwingHisabi নিউজ', 'bangla news', 'বাংলা খবর'].filter(Boolean).join(', '),
      canonicalPath: `/news/${encodeURIComponent(newsDetail.slug)}`,
      h1: newsDetail.title,
      leadEn: descBase || newsDetail.title,
      leadBn: String(newsDetail.content || '').slice(0, 1200),
      steps: [],
      faqs: [],
    };
    canonicalUrl = `${origin}/news/${encodeURIComponent(newsDetail.slug)}`;
    ogImageUrl = `${origin}/api/news/${encodeURIComponent(newsDetail.slug)}/image`;
    ogImgType = 'image/webp';
    ogImgW = '1200';
    ogImgH = '675';
    ogType = 'article';
    articleMetaTags = `
    <meta property="article:published_time" content="${escHtml(pubIso)}" />
    <meta property="article:modified_time" content="${escHtml(modIso)}" />
    <meta property="article:section" content="${escHtml(newsDetail.category)}" />
    <meta property="article:author" content="${escHtml(newsDetail.author || 'TwingHisabi ডেস্ক')}" />`;
  } else if (lyricDetail) {
    const hasFull = Boolean(lyricDetail.isPublicDomain && lyricDetail.lyrics.trim());
    const lyricTitle = hasFull
      ? `${lyricDetail.title} লিরিক – ${lyricDetail.artist} (সম্পূর্ণ) | TwingHisabi`
      : `${lyricDetail.title} – ${lyricDetail.artist} | বাংলা গান ও রিলিজ তথ্য | TwingHisabi`;
    const lyricDesc = (
      lyricDetail.summary ||
      `${lyricDetail.title} (${lyricDetail.artist}) — ${lyricDetail.genre} বাংলা গানের লিরিক ও বিস্তারিত তথ্য TwingHisabi-তে।`
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);
    meta = {
      siteName: 'TwingHisabi Lyrics',
      title: lyricTitle,
      description: lyricDesc,
      keywords: [
        `${lyricDetail.title} lyrics`,
        `${lyricDetail.title} লিরিক`,
        lyricDetail.artist,
        lyricDetail.genre,
        lyricDetail.album,
        ...(lyricDetail.tags || []),
        'bangla lyrics',
        'বাংলা গানের লিরিক',
        'twinghisabi lyrics',
      ]
        .filter(Boolean)
        .join(', '),
      canonicalPath: `/lyrics/${encodeURIComponent(lyricDetail.slug)}`,
      h1: hasFull
        ? `${lyricDetail.title} – সম্পূর্ণ লিরিক (${lyricDetail.artist})`
        : `${lyricDetail.title} – ${lyricDetail.artist}`,
      leadEn: lyricDesc,
      leadBn: hasFull ? lyricDetail.lyrics : lyricDetail.summary,
      steps: [],
      faqs: [],
    };
    canonicalUrl = `${origin}/lyrics/${encodeURIComponent(lyricDetail.slug)}`;
    if (lyricDetail.coverArtUrl && /^https:\/\//i.test(lyricDetail.coverArtUrl)) {
      ogImageUrl = lyricDetail.coverArtUrl;
      ogImgType = 'image/jpeg';
      ogImgW = '400';
      ogImgH = '400';
    }
    ogType = 'music.song';
  }

  const today = new Date().toISOString().slice(0, 10);

  const graph: any[] = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: 'TwingHisabi',
      alternateName: ['TwingHisabi – টুইংহিসাবি', 'TwingHisabi Business Software', 'TwingHisabi নিউজ', 'TwingHisabi Apps', SAVE_HOST_DEFAULT],
      url: `${origin}/`,
      email: 'twinginfobd@gmail.com',
      telephone: '+8801306908115',
      description:
        'TwingHisabi (টুইংহিসাবি) হলো বাংলাদেশের দোকানদার, শপিং মল, ফার্মেসি, ডিলার, সার্ভিস সেন্টার, সমিতি/এনজিও এবং গার্মেন্টস কর্মীদের জন্য তৈরি আধুনিক ডিজিটাল হিসাব, বাকি খাতা, POS, কিস্তি ও ওভারটাইম ব্যবস্থাপনা সফটওয়্যার। পাশাপাশি রয়েছে বাংলা নিউজ পোর্টাল, অ্যাপ স্টোর ও ফ্রি ভিডিও ডাউনলোডার।',
      logo: {
        '@type': 'ImageObject',
        url: `${origin}/icon-512.png`,
        width: 512,
        height: 512,
        caption: 'TwingHisabi — Business Accounting Software, News, Apps & Video Downloader',
      },
      image: `${origin}/icon-512.png`,
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${origin}/#business-software`,
      name: 'TwingHisabi – টুইংহিসাবি Business Accounting Software',
      alternateName: ['TwingHisabi', 'টুইংহিসাবি', 'Twing Hisabi'],
      url: `${origin}/`,
      image: `${origin}/icon-512.png`,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'Accounting, POS, Baki Khata, Somity Microfinance, Garments Overtime Payroll',
      operatingSystem: 'Web, Android, iOS, Desktop (PWA)',
      inLanguage: ['bn-BD', 'en'],
      description:
        'TwingHisabi (টুইংহিসাবি) ব্যবসা হিসাব সফটওয়্যারে রয়েছে ৭টি বিশেষায়িত মোড: শপিং মল ও সুপারশপ POS, মুদি ও সাধারণ দোকানের বাকি খাতা, ফার্মেসি (ব্যাচ ও মেয়াদ), হার্ডওয়্যার/ডিলার পাইকারি, মোবাইল/ইলেকট্রনিক্স সার্ভিসিং (IMEI ও ওয়ারেন্টি), সমিতি/এনজিও ঋণ-কিস্তি ও মাঠকর্মী নিয়ন্ত্রণ এবং গার্মেন্টস ওভারটাইম ও বেতন হিসাব।',
      featureList: [
        'Shopping Mall & Supershop Enterprise POS (Barcode price-tag, Hold bill, Return/Exchange, VAT, Loyalty Points)',
        'Digital Baki Khata, Daily Cashbook & Profit-Loss Reports',
        'A4 Invoice & 58mm/80mm Thermal Bluetooth Receipt Printing',
        'Somity / NGO Microfinance Loan-Savings & Field Officer Portal',
        'Bangladesh Labor Law Garments Overtime (OT) & Salary Calculator',
        'Pharmacy Batch/Expiry & Electronics Service IMEI/Warranty Tracking',
        'Super Admin Verified SMS Tagada Reminders & Messenger-style Live Support',
      ],
      publisher: { '@id': `${origin}/#organization` },
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'BDT',
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: 'TwingHisabi',
      alternateName: ['TwingHisabi নিউজ', 'TwingHisabi Video Downloader', SAVE_HOST_DEFAULT],
      url: `${origin}/`,
      inLanguage: ['en', 'bn-BD'],
      publisher: { '@id': `${origin}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/downloader?url={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    appDetail
      ? {
          '@type': 'SoftwareApplication',
          '@id': `${canonicalUrl}#software`,
          name: appDetail.name,
          alternateName: `${appDetail.name} Free Download`,
          url: canonicalUrl,
          image: ogImageUrl,
          operatingSystem: formatPlatformLabel(appDetail.platform),
          applicationCategory: appDetail.category || 'UtilitiesApplication',
          softwareVersion: appDetail.version || 'Latest',
          fileSize: appDetail.fileSize && appDetail.fileSize !== 'Varies' ? appDetail.fileSize : undefined,
          description: meta.description,
          keywords: meta.keywords,
          isAccessibleForFree: true,
          dateModified: new Date(appDetail.updatedAt || Date.now()).toISOString().slice(0, 10),
          author: { '@type': 'Organization', name: appDetail.developer || 'Verified Publisher' },
          publisher: { '@id': `${origin}/#organization` },
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: Number(appDetail.rating || 4.8).toFixed(1),
            ratingCount: Math.max(12, Number(appDetail.downloadsCount || 0) + 12),
            bestRating: '5',
            worstRating: '1',
          },
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
            availability: 'https://schema.org/InStock',
          },
        }
      : {
          '@type': 'WebApplication',
          '@id': `${canonicalUrl}#app`,
          name: meta.title,
          url: canonicalUrl,
          image: ogImageUrl,
          applicationCategory: 'MultimediaApplication',
          operatingSystem: 'All',
          browserRequirements: 'Requires JavaScript',
          description: meta.description,
          keywords: meta.keywords,
          dateModified: today,
          inLanguage: ['en', 'bn-BD'],
          publisher: { '@id': `${origin}/#organization` },
          featureList: [
            'Facebook HD & SD Video / Reels Downloader',
            'TikTok Video Downloader Without Watermark & MP3 Audio',
            'Instagram Reels & Public Video Downloader',
            'Verified Android & PC App & Software Store',
          ],
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
          },
        },
    {
      '@type': 'HowTo',
      name: meta.h1,
      description: meta.description,
      image: ogImageUrl,
      step: meta.steps.map((s, idx) => ({
        '@type': 'HowToStep',
        position: idx + 1,
        name: s.name,
        text: s.text,
      })),
    },
    {
      '@type': 'FAQPage',
      mainEntity: meta.faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.a,
        },
      })),
    },
  ];

  if (newsDetail) {
    graph.push({
      '@type': 'NewsArticle',
      '@id': `${canonicalUrl}#article`,
      mainEntityOfPage: canonicalUrl,
      headline: newsDetail.title,
      description: meta.description,
      image: [ogImageUrl],
      datePublished: new Date(newsDetail.publishedAt || Date.now()).toISOString(),
      dateModified: new Date(newsDetail.updatedAt || newsDetail.publishedAt || Date.now()).toISOString(),
      articleSection: newsDetail.category,
      inLanguage: 'bn-BD',
      author: { '@type': 'Person', name: newsDetail.author || 'TwingHisabi ডেস্ক' },
      publisher: { '@id': `${origin}/#organization` },
    });
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'TwingHisabi', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: 'News', item: `${origin}/news` },
        { '@type': 'ListItem', position: 3, name: newsDetail.title, item: canonicalUrl },
      ],
    });
  } else if (appDetail) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'TwingHisabi', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: 'Apps Store', item: `${origin}/apps` },
        { '@type': 'ListItem', position: 3, name: appDetail.name, item: canonicalUrl },
      ],
    });
  } else if (lyricDetail) {
    const hasFull = Boolean(lyricDetail.isPublicDomain && lyricDetail.lyrics.trim());
    graph.push({
      '@type': 'MusicComposition',
      '@id': `${canonicalUrl}#composition`,
      name: lyricDetail.title,
      url: canonicalUrl,
      inLanguage: 'bn',
      datePublished: lyricDetail.releaseYear || undefined,
      composer: { '@type': 'Person', name: lyricDetail.artist },
      lyricist: { '@type': 'Person', name: lyricDetail.lyricist || lyricDetail.artist },
      ...(hasFull
        ? {
            lyrics: {
              '@type': 'CreativeWork',
              text: lyricDetail.lyrics,
              inLanguage: 'bn',
            },
          }
        : {}),
      publisher: { '@id': `${origin}/#organization` },
    });
    graph.push({
      '@type': 'MusicRecording',
      '@id': `${canonicalUrl}#recording`,
      name: lyricDetail.title,
      url: canonicalUrl,
      image: ogImageUrl,
      genre: lyricDetail.genre,
      byArtist: { '@type': 'MusicGroup', name: lyricDetail.artist },
      inAlbum: lyricDetail.album ? { '@type': 'MusicAlbum', name: lyricDetail.album } : undefined,
      datePublished: lyricDetail.releaseYear || undefined,
      description: meta.description,
    });
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'TwingHisabi', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: 'Bangla Lyrics', item: `${origin}/lyrics` },
        { '@type': 'ListItem', position: 3, name: lyricDetail.title, item: canonicalUrl },
      ],
    });
  } else if (meta.canonicalPath !== '/') {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'TwingHisabi', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: meta.h1, item: canonicalUrl },
      ],
    });
  }

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  }).replace(/</g, '\\u003c');

  // Extract ONLY Vite-generated / dev module script, modulepreload, and stylesheet tags
  // (Never keep any TwingHisabi meta tags, Google AdSense scripts, manifest, or splash loader!)
  const assetTags: string[] = [];
  const headMatch = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i);
  const searchSource = `${headMatch ? headMatch[1] : ''}\n${html}`;

  const moduleScriptRegex = /<script\b[^>]*type=["']module["'][^>]*>[\s\S]*?<\/script>/gi;
  const seenTags = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = moduleScriptRegex.exec(searchSource)) !== null) {
    const tag = m[0].trim();
    if (!seenTags.has(tag)) {
      seenTags.add(tag);
      assetTags.push(tag);
    }
  }

  const assetLinkRegex = /<link\b[^>]*rel=["'](?:modulepreload|stylesheet)["'][^>]*>/gi;
  while ((m = assetLinkRegex.exec(searchSource)) !== null) {
    const tag = m[0].trim();
    if (/fonts\.googleapis\.com/i.test(tag)) continue;
    if (!seenTags.has(tag)) {
      seenTags.add(tag);
      assetTags.push(tag);
    }
  }

  if (!assetTags.some((t) => /<script\b[^>]*type=["']module["']/i.test(t))) {
    assetTags.push('<script type="module" src="/src/main.tsx"></script>');
  }

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${escHtml(meta.title)}</title>
    <meta name="description" content="${escHtml(meta.description)}" />
    <meta name="keywords" content="${escHtml(meta.keywords)}" />
    <meta name="author" content="TwingHisabi" />
    <link rel="canonical" href="${escHtml(canonicalUrl)}" />
    <link rel="alternate" hreflang="x-default" href="${escHtml(canonicalUrl)}" />
    <link rel="alternate" hreflang="en" href="${escHtml(canonicalUrl)}" />
    <link rel="alternate" hreflang="bn" href="${escHtml(canonicalUrl)}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <meta name="googlebot" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <meta name="bingbot" content="index, follow" />
    <meta name="application-name" content="${escHtml(meta.siteName)}" />
    <meta name="apple-mobile-web-app-title" content="TwingHisabi" />
    <meta property="og:type" content="${ogType}" />${articleMetaTags}
    <meta property="og:site_name" content="${escHtml(meta.siteName)}" />
    <meta property="og:url" content="${escHtml(canonicalUrl)}" />
    <meta property="og:title" content="${escHtml(meta.title)}" />
    <meta property="og:description" content="${escHtml(meta.description)}" />
    <meta property="og:image" content="${escHtml(ogImageUrl)}" />
    <meta property="og:image:secure_url" content="${escHtml(ogImageUrl)}" />
    <meta property="og:image:type" content="${ogImgType}" />
    <meta property="og:image:width" content="${ogImgW}" />
    <meta property="og:image:height" content="${ogImgH}" />
    <meta property="og:image:alt" content="${escHtml(meta.title)}" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:locale:alternate" content="bn_BD" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${escHtml(canonicalUrl)}" />
    <meta name="twitter:title" content="${escHtml(meta.title)}" />
    <meta name="twitter:description" content="${escHtml(meta.description)}" />
    <meta name="twitter:image" content="${escHtml(ogImageUrl)}" />
    <meta name="twitter:image:alt" content="${escHtml(meta.title)}" />
    <meta name="theme-color" content="#0f172a" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="icon" type="image/x-icon" href="/favicon.ico" />
    <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />
    <link rel="icon" type="image/png" sizes="512x512" href="/icon-512.png" />
    <link rel="apple-touch-icon" sizes="192x192" href="/icon-192.png" />
    <link rel="manifest" href="/manifest.json" />
    <link rel="alternate" type="application/rss+xml" title="TwingHisabi News RSS" href="${escHtml(origin)}/news/rss.xml" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Noto+Serif+Bengali:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" crossorigin="anonymous" />
    <script type="application/ld+json">${jsonLd}</script>
    <style>
      html, body { margin: 0; padding: 0; background-color: #f8fafc; color: #0f172a; font-family: 'Plus Jakarta Sans', 'Hind Siliguri', system-ui, sans-serif; }
      .font-news-serif { font-family: 'Noto Serif Bengali', Georgia, 'Times New Roman', serif; }
    </style>
    ${assetTags.join('\n    ')}
  </head>
  <body style="margin:0;padding:0;background:#f8fafc;color:#0f172a;">
    <div id="root"></div>
    <noscript>
      <main style="padding:24px;max-width:760px;margin:24px auto;font-family:system-ui,sans-serif;line-height:1.6;">
        <h1>${meta.h1}</h1>
        <p>${escHtml(meta.leadEn)}</p>
        <pre style="white-space:pre-wrap;font-family:inherit;line-height:1.8;">${escHtml(meta.leadBn)}</pre>
        <h2>How to Download</h2>
        <ol>
          ${meta.steps.map((s) => `<li><strong>${s.name}:</strong> ${s.text}</li>`).join('')}
        </ol>
        <h2>Frequently Asked Questions</h2>
        ${meta.faqs.map((f) => `<h3>${f.q}</h3><p>${f.a}</p>`).join('')}
        ${
          pathname === '/apps' || pathname.startsWith('/apps/')
            ? `<h2>TwingHisabi Apps Store</h2>
        <p>Browse verified free Android, Windows, macOS, Linux, and Web applications with direct official download links, release notes, and previous version archives. We do not host APK or EXE files on our servers.</p>
        <nav>
          <a href="/apps">TwingHisabi Apps: Free Android &amp; PC Software Store</a> |
          <a href="/lyrics">বাংলা গানের লিরিক (Bangla Lyrics)</a> |
          <a href="/downloader">TwingHisabi Free Online Video Downloader</a> |
          <a href="/news">TwingHisabi News</a> |
          <a href="/features">TwingHisabi Business Platform</a>
        </nav>`
            : `<h2>TwingHisabi Tools &amp; Business Accounting Software (টুইংহিসাবি)</h2>
        <p>Use ${SAVE_HOST_DEFAULT} (TwingHisabi) for fast FB download, Facebook video download HD, Reels download, TikTok video download without watermark (MP4 &amp; MP3), Instagram video download, Bangla news, Bangla song lyrics, App Store, and TwingHisabi Business Accounting Software.</p>
        <p><strong>TwingHisabi (টুইংহিসাবি) ব্যবসায়িক হিসাব সফটওয়্যারের ৭টি মোড:</strong> শপিং মল ও সুপারশপ POS (মাল্টি-কাউন্টার বিলিং, বারকোড প্রাইস-ট্যাগ, VAT, লয়ালটি), বাকি খাতা ও দৈনিক ক্যাশবুক, A4 ও থার্মাল মেমো প্রিন্ট, ফার্মেসি (ব্যাচ ও মেয়াদ সতর্কতা), হার্ডওয়্যার/ডিলার পাইকারি হিসাব, মোবাইল ও ইলেকট্রনিক্স সার্ভিসিং (IMEI ও ওয়ারেন্টি), সমিতি/এনজিও ঋণ-কিস্তি ও মাঠকর্মী নিয়ন্ত্রণ, গার্মেন্টস ওভারটাইম ও বেতন হিসাব, SMS তাগাদা এবং মেসেঞ্জার লাইভ সাপোর্ট। যোগাযোগ: twinginfobd@gmail.com | +8801306908115</p>
        <nav>
          <a href="/downloader">TwingHisabi Free Online Video Downloader</a> |
          <a href="/facebook-video-downloader">Facebook Video Downloader Online</a> |
          <a href="/tiktok-video-downloader">TikTok Video Downloader Online</a> |
          <a href="/instagram-video-downloader">Instagram Video Downloader Online</a> |
          <a href="/apps">TwingHisabi Apps: Free Android &amp; PC Software Store</a> |
          <a href="/lyrics">বাংলা গানের লিরিক ও নতুন রিলিজ (Bangla Lyrics)</a> |
          <a href="/news">TwingHisabi নিউজ: সর্বশেষ বাংলা সংবাদ</a> |
          <a href="/features">TwingHisabi Business Accounting Software Features</a> |
          <a href="/login">Business Platform Login</a>
        </nav>`
        }
      </main>
    </noscript>
  </body>
</html>`;
}

export function buildSaveRobotsTxt(): string {
  return `User-agent: Googlebot
Allow: /
Allow: /favicon.ico
Allow: /icon-192.png
Allow: /icon-512.png
Allow: /twingsave-icon-48.png
Allow: /twingsave-icon-192.png
Allow: /twingsave-icon-512.png
Allow: /twingsave-og.jpg
Allow: /api/news/*/image
Allow: /api/apps/*/icon
Disallow: /api/
Disallow: /admin

User-agent: Googlebot-Image
Allow: /icon-192.png
Allow: /icon-512.png
Allow: /twingsave-icon-48.png
Allow: /twingsave-icon-192.png
Allow: /twingsave-icon-512.png
Allow: /twingsave-og.jpg
Allow: /api/news/*/image
Allow: /api/apps/*/icon
Disallow: /api/

User-agent: *
Allow: /
Allow: /api/news/*/image
Allow: /api/apps/*/icon
Disallow: /api/
Disallow: /admin

Sitemap: https://${SAVE_HOST_DEFAULT}/sitemap.xml
Sitemap: https://${SAVE_HOST_DEFAULT}/news-sitemap.xml
`;
}

export function buildNewsSitemapXml(dynamicNews: SeoNewsDetail[] = []): string {
  const escXml = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const entries = dynamicNews
    .filter((p) => Boolean(p.slug && p.title))
    .slice(0, 1000)
    .map((p) => {
      const loc = `https://${SAVE_HOST_DEFAULT}/news/${encodeURIComponent(p.slug)}`;
      const pubIso = new Date(p.publishedAt || p.updatedAt || Date.now()).toISOString();
      const imgUrl = `https://${SAVE_HOST_DEFAULT}/api/news/${encodeURIComponent(p.slug)}/image`;
      return `  <url>
    <loc>${loc}</loc>
    <news:news>
      <news:publication>
        <news:name>TwingHisabi নিউজ</news:name>
        <news:language>bn</news:language>
      </news:publication>
      <news:publication_date>${pubIso}</news:publication_date>
      <news:title>${escXml(p.title)}</news:title>
    </news:news>
    <image:image>
      <image:loc>${escXml(imgUrl)}</image:loc>
      <image:title>${escXml(p.title)}</image:title>
    </image:image>
  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entries}
</urlset>
`;
}

export function buildNewsRssXml(dynamicNews: SeoNewsDetail[] = []): string {
  const escXml = (s: string) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const origin = `https://${SAVE_HOST_DEFAULT}`;
  const items = dynamicNews
    .filter((p) => Boolean(p.slug && p.title))
    .slice(0, 50)
    .map((p) => {
      const link = `${origin}/news/${encodeURIComponent(p.slug)}`;
      const imgUrl = `${origin}/api/news/${encodeURIComponent(p.slug)}/image`;
      const pubDate = new Date(p.publishedAt || p.updatedAt || Date.now()).toUTCString();
      const desc = (p.excerpt || p.content || p.title).replace(/\s+/g, ' ').trim().slice(0, 280);
      return `    <item>
      <title>${escXml(p.title)}</title>
      <link>${escXml(link)}</link>
      <guid isPermaLink="true">${escXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <category>${escXml(p.category || 'News')}</category>
      <description>${escXml(desc)}</description>
      <enclosure url="${escXml(imgUrl)}" type="image/webp" length="0" />
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>TwingHisabi নিউজ — বাংলা ও বিশ্বের সর্বশেষ খবর</title>
    <link>${origin}/news</link>
    <description>বাংলাদেশ, আন্তর্জাতিক, প্রযুক্তি, ব্যবসা, খেলা ও বিনোদনের সর্বশেষ খবর।</description>
    <language>bn-BD</language>
    <atom:link href="${origin}/news/rss.xml" rel="self" type="application/rss+xml" />
    <atom:link href="https://pubsubhubbub.appspot.com/" rel="hub" />
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

export function buildSaveSitemapXml(
  dynamicApps: SeoAppDetail[] = [],
  dynamicNews: SeoNewsDetail[] = [],
  dynamicLyrics: SeoLyricDetail[] = []
): string {
  const today = new Date().toISOString().slice(0, 10);
  const ogImg = `https://${SAVE_HOST_DEFAULT}/twingsave-og.jpg`;
  const pages: Array<{ path: string; priority: string; changefreq: string; title: string; image?: string; lastmod?: string }> = [
    { path: '/', priority: '1.0', changefreq: 'daily', title: 'TwingHisabi — News, Apps, Video Downloader & Business Platform', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
    { path: '/news', priority: '0.96', changefreq: 'hourly', title: 'TwingHisabi নিউজ — বাংলা ও বিশ্বের সর্বশেষ খবর' },
    { path: '/apps', priority: '0.94', changefreq: 'daily', title: 'TwingHisabi Apps: Free Android & PC Software Store' },
    { path: '/lyrics', priority: '0.92', changefreq: 'daily', title: 'বাংলা গানের লিরিক ও নতুন রিলিজ ডিরেক্টরি | TwingHisabi Lyrics' },
    { path: '/downloader', priority: '0.95', changefreq: 'daily', title: 'TwingHisabi: Free Online Video Downloader' },
    { path: '/facebook-video-downloader', priority: '0.93', changefreq: 'weekly', title: 'Facebook Video Downloader Online - Download Facebook Videos' },
    { path: '/tiktok-video-downloader', priority: '0.93', changefreq: 'weekly', title: 'TikTok Video Downloader Online - No Watermark HD & MP3' },
    { path: '/instagram-video-downloader', priority: '0.93', changefreq: 'weekly', title: 'Instagram Video Downloader Online - Download IG Reels HD' },
    { path: '/login', priority: '0.85', changefreq: 'weekly', title: 'TwingHisabi Business Login', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
    { path: '/register', priority: '0.82', changefreq: 'weekly', title: 'TwingHisabi Business Registration', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
    { path: '/features', priority: '0.85', changefreq: 'weekly', title: 'TwingHisabi Business Software Features', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
    { path: '/about', priority: '0.75', changefreq: 'monthly', title: 'About TwingHisabi', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
    { path: '/privacy-policy', priority: '0.65', changefreq: 'monthly', title: 'Privacy Policy — TwingHisabi', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
    { path: '/terms', priority: '0.60', changefreq: 'monthly', title: 'Terms of Service — TwingHisabi', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
    { path: '/contact', priority: '0.65', changefreq: 'monthly', title: 'Contact TwingHisabi', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
  ];

  for (const app of dynamicApps) {
    if (!app.slug) continue;
    pages.push({
      path: `/apps/${encodeURIComponent(app.slug)}`,
      priority: '0.88',
      changefreq: 'weekly',
      title: `${app.name} - Free ${formatPlatformLabel(app.platform)} Download`,
      image: `https://${SAVE_HOST_DEFAULT}/api/apps/${encodeURIComponent(app.slug)}/icon`,
      lastmod: app.updatedAt ? new Date(app.updatedAt).toISOString().slice(0, 10) : today,
    });
  }

  for (const post of dynamicNews) {
    if (!post.slug) continue;
    pages.push({
      path: `/news/${encodeURIComponent(post.slug)}`,
      priority: '0.90',
      changefreq: 'daily',
      title: post.title,
      image: `https://${SAVE_HOST_DEFAULT}/api/news/${encodeURIComponent(post.slug)}/image`,
      lastmod: post.updatedAt ? new Date(post.updatedAt).toISOString().slice(0, 10) : today,
    });
  }

  for (const song of dynamicLyrics) {
    if (!song.slug) continue;
    pages.push({
      path: `/lyrics/${encodeURIComponent(song.slug)}`,
      priority: song.isPublicDomain ? '0.87' : '0.75',
      changefreq: song.isPublicDomain ? 'monthly' : 'weekly',
      title: `${song.title} – ${song.artist}`,
      image: song.coverArtUrl && /^https:\/\//i.test(song.coverArtUrl) ? song.coverArtUrl : ogImg,
      lastmod: song.updatedAt ? new Date(song.updatedAt).toISOString().slice(0, 10) : today,
    });
  }

  const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const entries = pages
    .map((p) => {
      const loc = `https://${SAVE_HOST_DEFAULT}${p.path}`;
      const imgUrl = p.image || ogImg;
      return `  <url>
    <loc>${loc}</loc>
    <lastmod>${p.lastmod || today}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
    <xhtml:link rel="alternate" hreflang="x-default" href="${loc}" />
    <xhtml:link rel="alternate" hreflang="en" href="${loc}" />
    <xhtml:link rel="alternate" hreflang="bn" href="${loc}" />
    <image:image>
      <image:loc>${escXml(imgUrl)}</image:loc>
      <image:title>${escXml(p.title)}</image:title>
    </image:image>
  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entries}
</urlset>
`;
}

/**
 * Injects live cached headlines (news), top free apps, and Bengali lyrics links
 * into the root homepage HTML (/) so Googlebot & AI Overview immediately discover
 * EVERY service and fresh headline right from https://twinghisabi.site/.
 */
export function injectHomepageLiveSeo(
  html: string,
  hostHeader: string,
  latestNews: SeoNewsDetail[] = [],
  topApps: SeoAppDetail[] = [],
  topLyrics: SeoLyricDetail[] = []
): string {
  const host = String(hostHeader || '').split(',')[0].trim().split(':')[0].toLowerCase() || SAVE_HOST_DEFAULT;
  const origin =
    host.includes('localhost') || host.includes('127.0.0.1') ? `http://${host}` : `https://${SAVE_HOST_DEFAULT}`;

  const topNewsItems = latestNews.filter((n) => n.slug && n.title).slice(0, 12);
  const topAppItems = topApps.filter((a) => a.slug && a.name).slice(0, 8);
  const topLyricItems = topLyrics.filter((s) => s.slug && s.title).slice(0, 8);

  if (topNewsItems.length === 0 && topAppItems.length === 0 && topLyricItems.length === 0) {
    return html;
  }

  const graph: any[] = [];
  if (topNewsItems.length > 0) {
    graph.push({
      '@type': 'ItemList',
      '@id': `${origin}/#latest-news`,
      name: 'TwingHisabi নিউজ — সর্বশেষ সংবাদ হেডলাইন',
      itemListElement: topNewsItems.map((n, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: n.title,
        url: `${origin}/news/${encodeURIComponent(n.slug)}`,
      })),
    });
  }
  if (topAppItems.length > 0) {
    graph.push({
      '@type': 'ItemList',
      '@id': `${origin}/#featured-apps`,
      name: 'TwingHisabi Apps — Popular Free Software',
      itemListElement: topAppItems.map((a, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: `${a.name} (${formatPlatformLabel(a.platform)})`,
        url: `${origin}/apps/${encodeURIComponent(a.slug)}`,
      })),
    });
  }
  if (topLyricItems.length > 0) {
    graph.push({
      '@type': 'ItemList',
      '@id': `${origin}/#featured-lyrics`,
      name: 'TwingHisabi Lyrics — বাংলা গানের লিরিক',
      itemListElement: topLyricItems.map((s, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: `${s.title} – ${s.artist}`,
        url: `${origin}/lyrics/${encodeURIComponent(s.slug)}`,
      })),
    });
  }

  const liveJsonLd = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
  const scriptTag = `\n    <script type="application/ld+json">${liveJsonLd}</script>\n  `;

  const newsHtml =
    topNewsItems.length > 0
      ? `<section style="margin-top:14px;">
          <h2 style="font-size:16px;color:#b91c1c;margin:0 0 6px 0;">সর্বশেষ বাংলা সংবাদ (TwingHisabi নিউজ)</h2>
          <ul style="margin:0;padding-left:20px;line-height:1.8;">
            ${topNewsItems
              .map(
                (n) =>
                  `<li><a href="${escHtml(`${origin}/news/${encodeURIComponent(n.slug)}`)}" style="color:#0f172a;text-decoration:none;font-weight:600;">${escHtml(n.title)}</a></li>`
              )
              .join('')}
          </ul>
        </section>`
      : '';

  const appsHtml =
    topAppItems.length > 0
      ? `<section style="margin-top:14px;">
          <h2 style="font-size:16px;color:#0f766e;margin:0 0 6px 0;">জনপ্রিয় ফ্রি সফটওয়্যার ও অ্যাপস (TwingHisabi Apps)</h2>
          <ul style="margin:0;padding-left:20px;line-height:1.8;">
            ${topAppItems
              .map(
                (a) =>
                  `<li><a href="${escHtml(`${origin}/apps/${encodeURIComponent(a.slug)}`)}" style="color:#0f172a;text-decoration:none;">${escHtml(a.name)} — ${escHtml(formatPlatformLabel(a.platform))}</a></li>`
              )
              .join('')}
          </ul>
        </section>`
      : '';

  const lyricsHtml =
    topLyricItems.length > 0
      ? `<section style="margin-top:14px;">
          <h2 style="font-size:16px;color:#3730a3;margin:0 0 6px 0;">বাংলা গানের লিরিক (TwingHisabi Lyrics)</h2>
          <ul style="margin:0;padding-left:20px;line-height:1.8;">
            ${topLyricItems
              .map(
                (s) =>
                  `<li><a href="${escHtml(`${origin}/lyrics/${encodeURIComponent(s.slug)}`)}" style="color:#0f172a;text-decoration:none;">${escHtml(s.title)} – ${escHtml(s.artist)}</a></li>`
              )
              .join('')}
          </ul>
        </section>`
      : '';

  let out = html.replace('</head>', `${scriptTag}</head>`);
  const liveBlock = `${newsHtml}${appsHtml}${lyricsHtml}`;
  if (out.includes('</noscript>')) {
    out = out.replace('</noscript>', `${liveBlock}\n    </noscript>`);
  }
  return out;
}
