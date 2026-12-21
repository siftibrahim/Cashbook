/**
 * Standalone HTML / SEO Head / Robots / Sitemap / Manifest helpers for clipsave.twinghisabi.site
 * Strictly isolates ClipSave from TwingHisabi accounting software, splash screens, logos, and Google AdSense.
 */

export const SAVE_HOST_DEFAULT = (process.env.SAVE_SUBDOMAIN_HOST || 'clipsave.twinghisabi.site').toLowerCase().trim();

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
]);

export function isSaveDownloaderRequestHost(rawHost: string): boolean {
  const host = String(rawHost || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .split(':')[0];
  if (!host) return false;
  return (
    host === SAVE_HOST_DEFAULT ||
    host === 'clipsave.twinghisabi.site' ||
    host.startsWith('clipsave.')
  );
}

export function isSaveDownloaderPath(pathname: string): boolean {
  const clean = (String(pathname || '/').replace(/\/+$/, '') || '/').toLowerCase();
  return SAVE_ROUTE_PATHS.has(clean) || clean.startsWith('/apps/');
}

export function buildClipSaveManifest() {
  return {
    id: '/',
    name: 'ClipSave: Free Online Video Downloader',
    short_name: 'ClipSave',
    description:
      'ClipSave is a fast, free online video downloader for Facebook, TikTok (no watermark & MP3), and Instagram Reels, plus a curated App Store.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f8fafc',
    theme_color: '#0f172a',
    lang: 'en',
    dir: 'ltr',
    categories: ['utilities', 'multimedia', 'entertainment'],
    icons: [
      {
        src: '/twingsave-icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: '/twingsave-icon-512.png',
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

  if (clean === '/apps' || clean.startsWith('/apps/')) {
    return {
      siteName: 'Video Downloader',
      title: 'ClipSave Apps: Free Android & PC Software Store',
      description:
        'Browse and download verified Android APKs, Windows software, Mac tools, and web apps with direct external download links on ClipSave.',
      keywords:
        'clipsave apps, free software download, android apk download, windows software download, mac apps, web apps, সফটওয়্যার ডাউনলোড, অ্যাপ ডাউনলোড',
      canonicalPath: '/apps',
      h1: 'ClipSave Apps: Free Android & PC Software Store',
      leadEn: 'Browse Android APKs, Windows desktop software, Mac tools, Linux packages, and web apps with direct verified external download links.',
      leadBn: 'Android, Windows, Mac ও প্রয়োজনীয় সফটওয়্যার এক জায়গায় — সরাসরি ভেরিফায়েড ও অফিসিয়াল লিংক থেকে ডাউনলোড করুন।',
      steps: [
        { name: 'Browse or Search', text: 'Filter by Android, Windows, Mac, Linux, or Web, or search for any software by name.' },
        { name: 'Open App Details', text: 'Review version, file size, screenshots, rating, and verified external download source.' },
        { name: 'Download Directly', text: 'Click Download to get the app straight from its official or public cloud source.' },
      ],
      faqs: [
        { q: 'Does ClipSave host APK or EXE files on its servers?', a: 'No. Every app links directly to its official website or public cloud share link such as GitHub, Google Drive, or MediaFire.' },
        { q: 'অ্যাপগুলো কি মোবাইল ও কম্পিউটার উভয়ের জন্য?', a: 'হ্যাঁ, Android, Windows, Mac, Linux এবং Web App ক্যাটাগরি অনুযায়ী প্রয়োজনীয় সফটওয়্যার খুঁজে পাওয়া যায়।' },
      ],
    };
  }

  if (clean.includes('facebook') || clean === '/fb-downloader') {
    return {
      siteName: 'Video Downloader',
      title: 'Facebook Video Downloader Online - Download Facebook Videos',
      description:
        'Facebook Video Downloader Online – Fast FB download & Facebook video download in HD/SD MP4. Save Reels, Watch & fb.watch clips free.',
      keywords:
        'clipsave, clipsave.twinghisabi.site, fb download, fb video download, facebook video download, facebook video downloader, fb reels download, facebook reels download, download facebook video hd, fb watch download, fdown, fb mp4 download, ফেসবুক ভিডিও ডাউনলোড, ফেসবুক রিলস ডাউনলোড',
      canonicalPath: '/facebook-video-downloader',
      h1: 'Facebook Video Downloader Online - Download Facebook Videos',
      leadEn: 'Use ClipSave for fast FB download and Facebook video download from any public post, Watch clip, fb.watch link, or Facebook Reel in HD or SD MP4.',
      leadBn: 'যেকোনো পাবলিক Facebook ভিডিও, Watch, fb.watch বা Reels লিংক পেস্ট করে একদম ফ্রি HD বা SD কোয়ালিটিতে FB video download করুন।',
      steps: [
        { name: 'Copy Facebook Video Link', text: 'Open Facebook, tap Share on any public video or Reel, and choose Copy Link.' },
        { name: 'Paste on ClipSave', text: `Paste the copied link in the input bar on ${SAVE_HOST_DEFAULT}/facebook-video-downloader and press Download.` },
        { name: 'Save HD or SD MP4', text: 'Select Download Video in HD or Normal Quality to save the MP4 file directly to your device.' },
      ],
      faqs: [
        { q: 'How do I do FB video download in HD on mobile?', a: 'Copy the public Facebook video or Reel link, paste it into ClipSave, tap Download, and pick the HD MP4 option to save it directly to your phone gallery.' },
        { q: 'ফেসবুক রিলস ও ভিডিও ডাউনলোড করতে কি অ্যাপ লাগে?', a: 'না, কোনো অ্যাপ বা লগইন ছাড়াই Android, iPhone ও কম্পিউটারের Chrome ব্রাউজার থেকে সরাসরি ডাউনলোড করা যায়।' },
      ],
    };
  }

  if (clean.includes('tiktok') || clean === '/tt-downloader') {
    return {
      siteName: 'Video Downloader',
      title: 'TikTok Video Downloader Online - No Watermark HD & MP3',
      description:
        'Free TikTok download & TikTok video download without watermark in HD MP4 or MP3 audio. Fast online saver on mobile & PC.',
      keywords:
        'clipsave, clipsave.twinghisabi.site, tiktok download, tiktok video download, tiktok video downloader, tiktok download without watermark, tiktok no watermark, save tiktok hd, tiktok mp3 download, ssstik, snaptik, tt video download, টিকটক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড ওয়াটারমার্ক ছাড়া',
      canonicalPath: '/tiktok-video-downloader',
      h1: 'TikTok Video Downloader Online - No Watermark HD & MP3',
      leadEn: 'Fast TikTok download and TikTok video download without watermark in crisp HD MP4 and original MP3 audio free online on ClipSave.',
      leadBn: 'লোগো ও ওয়াটারমার্ক ছাড়াই যেকোনো পাবলিক TikTok ভিডিও HD MP4 এবং আলাদা MP3 অডিও ডাউনলোড করুন।',
      steps: [
        { name: 'Copy TikTok Link', text: 'Open TikTok, tap Share on any public video, and tap Copy Link.' },
        { name: 'Paste in ClipSave', text: 'Paste the URL into ClipSave TikTok Downloader and tap Download.' },
        { name: 'Download Without Watermark', text: 'Choose HD Video (No Watermark) MP4 or Original Audio MP3 to save immediately.' },
      ],
      faqs: [
        { q: 'How do I download TikTok videos without watermark?', a: 'Copy the public TikTok link, paste it into ClipSave, press Download, and select HD Video (No Watermark) MP4.' },
        { q: 'টিকটক ভিডিওর শুধু অডিও (MP3) ডাউনলোড করা যাবে?', a: 'হ্যাঁ, ভিডিও লিংক পেস্ট করলে ওয়াটারমার্ক ছাড়া MP4-এর পাশাপাশি Original Audio MP3 অপশনও দেখাবে।' },
      ],
    };
  }

  if (clean.includes('instagram') || clean === '/ig-downloader') {
    return {
      siteName: 'Video Downloader',
      title: 'Instagram Video Downloader Online - Download IG Reels HD',
      description:
        'Free Instagram video download & IG Reels downloader online in HD MP4. Save public Instagram videos with no app or login.',
      keywords:
        'clipsave, clipsave.twinghisabi.site, instagram video download, instagram download, instagram reels download, ig video download, ig reels downloader, save instagram video hd, insta video download, insta reels download, ইনস্টাগ্রাম ভিডিও ডাউনলোড, ইনস্টাগ্রাম রিলস ডাউনলোড',
      canonicalPath: '/instagram-video-downloader',
      h1: 'Instagram Video Downloader Online - Download IG Reels HD',
      leadEn: 'Fast Instagram video download on ClipSave to save public Instagram Reels and video posts cleanly in HD MP4 from any browser.',
      leadBn: 'পাবলিক Instagram Reels ও ভিডিও পোস্ট কোনো অ্যাপ ছাড়াই সরাসরি গ্যালারিতে HD MP4-এ সেভ করুন।',
      steps: [
        { name: 'Copy Instagram Reel Link', text: 'Tap the Share or three-dot icon on a public Instagram Reel or video and copy the link.' },
        { name: 'Paste into ClipSave', text: 'Paste the Instagram link above and click Download.' },
        { name: 'Save HD Video', text: 'Tap Save to download the Reel MP4 directly to your phone or computer.' },
      ],
      faqs: [
        { q: 'Can I save Instagram Reels without watermark?', a: 'Yes, public Instagram Reels downloaded through ClipSave are saved directly as clean HD MP4 files.' },
        { q: 'প্রাইভেট ইনস্টাগ্রাম অ্যাকাউন্টের ভিডিও কি নামানো যাবে?', a: 'না, প্রাইভেসি নীতিমালা মেনে শুধুমাত্র পাবলিক ভিডিও ও রিলস ডাউনলোড করা যায়।' },
      ],
    };
  }

  return {
    siteName: 'Video Downloader',
    title: 'ClipSave: Free Online Video Downloader',
    description:
      'ClipSave is an all-in-one online video downloader for Facebook, TikTok (no watermark & MP3), and Instagram Reels. Free, fast, HD MP4.',
    keywords:
      'video downloader, online video downloader, free online video downloader, clipsave, clip save, clipsave.twinghisabi.site, fb download, fb video download, facebook video download, facebook reels download, tiktok download, tiktok video download, tiktok no watermark, tiktok mp3 download, instagram video download, instagram reels download, ig video download, mp4 video download, reels downloader, video saver online, ভিডিও ডাউনলোডার, ফেসবুক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড ওয়াটারমার্ক ছাড়া, ইনস্টাগ্রাম ভিডিও ডাউনলোড',
    canonicalPath: '/',
    h1: 'ClipSave: Free Online Video Downloader',
    leadEn: 'ClipSave is an all-in-one online video downloader for FB download, Facebook video download in HD, TikTok download without watermark (MP4 & MP3), and Instagram video download for public Reels.',
    leadBn: 'Facebook ভিডিও ও Reels ডাউনলোড (FB video download), ওয়াটারমার্ক ছাড়া TikTok ভিডিও/MP3 এবং Instagram Reels ডাউনলোড করুন একদম ফ্রি ও দ্রুত।',
    steps: [
      { name: 'Copy Public Video Link', text: 'Copy the share URL from Facebook, TikTok, or Instagram.' },
      { name: 'Paste & Analyze', text: 'Paste the link into ClipSave and tap Download.' },
      { name: 'Save HD MP4 or MP3', text: 'Pick your preferred quality (HD, SD, No Watermark, or MP3) and save immediately.' },
    ],
    faqs: [
      { q: 'How do I do FB video download or TikTok download free?', a: 'Copy any public Facebook, TikTok, or Instagram video link, paste it into the ClipSave input box, press Download, and save in HD MP4 or MP3.' },
      { q: 'Is ClipSave free for Facebook, TikTok and Instagram video downloads?', a: 'Yes. ClipSave works free in any mobile or desktop browser with no app install or login required for public videos.' },
      { q: 'Can I download private videos or group-only posts?', a: 'No. ClipSave only supports publicly accessible video links in accordance with user privacy and platform guidelines.' },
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
  appDetail?: SeoAppDetail | null
): string {
  const host = String(hostHeader || '').split(',')[0].trim().split(':')[0].toLowerCase() || SAVE_HOST_DEFAULT;
  const origin = host.includes('localhost') || host.includes('127.0.0.1') ? `http://${host}` : `https://${SAVE_HOST_DEFAULT}`;

  let meta = getSaveSeoMetaForPath(pathname);
  let canonicalUrl = `${origin}${meta.canonicalPath}`;
  let ogImageUrl = `${origin}/twingsave-og.jpg`;
  let ogImgType = 'image/jpeg';
  let ogImgW = '1200';
  let ogImgH = '675';

  if (appDetail) {
    const platLabel = formatPlatformLabel(appDetail.platform);
    const appTitle = `${appDetail.name} - Free ${platLabel} Download | ClipSave Apps`;
    const descBase =
      appDetail.shortDescription ||
      (appDetail.fullDescription || '').slice(0, 155) ||
      `Download ${appDetail.name} v${appDetail.version} (${platLabel}) free in ${appDetail.category} category on ClipSave Apps.`;
    const appDesc = `${descBase}${appDetail.fileSize ? ` Size: ${appDetail.fileSize}.` : ''} Free download on ClipSave.`.slice(0, 160);
    meta = {
      siteName: 'Video Downloader',
      title: appTitle,
      description: appDesc,
      keywords: `${appDetail.name}, ${appDetail.name} download, ${appDetail.name} ${appDetail.platform}, ${appDetail.category}, ${appDetail.developer}, free software download, clipsave apps`,
      canonicalPath: `/apps/${encodeURIComponent(appDetail.slug)}`,
      h1: `${appDetail.name} (${platLabel})`,
      leadEn: appDesc,
      leadBn: `${appDetail.name} (${platLabel}) — ${appDetail.category} ক্যাটাগরির অ্যাপটি ClipSave Apps থেকে ফ্রি ও নিরাপদ লিংকে ডাউনলোড করুন।`,
      steps: [
        { name: 'Open App Page', text: `Review ${appDetail.name} version ${appDetail.version} details, size, and category.` },
        { name: 'Tap Download', text: 'Click the Download button on ClipSave Apps.' },
        { name: 'Install Safely', text: 'Your download begins directly from the verified external source.' },
      ],
      faqs: [
        { q: `Is ${appDetail.name} free to download on ClipSave?`, a: `Yes, ${appDetail.name} is listed free in the ${appDetail.category} category on ClipSave Apps.` },
      ],
    };
    canonicalUrl = `${origin}/apps/${encodeURIComponent(appDetail.slug)}`;
    ogImageUrl = `${origin}/api/apps/${encodeURIComponent(appDetail.slug)}/icon`;
    ogImgType = 'image/webp';
    ogImgW = '192';
    ogImgH = '192';
  }

  const today = new Date().toISOString().slice(0, 10);

  const graph: any[] = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: 'Video Downloader',
      alternateName: ['ClipSave', 'ClipSave Video Downloader', 'ClipSave Apps', SAVE_HOST_DEFAULT],
      url: `${origin}/`,
      logo: {
        '@type': 'ImageObject',
        url: `${origin}/twingsave-icon-512.png`,
        width: 512,
        height: 512,
        caption: 'ClipSave: Free Online Video Downloader & App Store',
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: 'Video Downloader',
      alternateName: ['ClipSave', 'ClipSave Apps', SAVE_HOST_DEFAULT],
      url: `${origin}/`,
      inLanguage: ['en', 'bn-BD'],
      publisher: { '@id': `${origin}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/?url={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    appDetail
      ? {
          '@type': 'SoftwareApplication',
          '@id': `${canonicalUrl}#software`,
          name: appDetail.name,
          url: canonicalUrl,
          image: ogImageUrl,
          operatingSystem: formatPlatformLabel(appDetail.platform),
          applicationCategory: appDetail.category || 'UtilitiesApplication',
          softwareVersion: appDetail.version || '1.0',
          fileSize: appDetail.fileSize || undefined,
          description: meta.description,
          dateModified: new Date(appDetail.updatedAt || Date.now()).toISOString().slice(0, 10),
          author: { '@type': 'Organization', name: appDetail.developer || 'Verified Publisher' },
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

  if (appDetail) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'ClipSave', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: 'Apps Store', item: `${origin}/apps` },
        { '@type': 'ListItem', position: 3, name: appDetail.name, item: canonicalUrl },
      ],
    });
  } else if (meta.canonicalPath !== '/') {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Video Downloader', item: `${origin}/` },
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
    <meta name="author" content="ClipSave" />
    <link rel="canonical" href="${escHtml(canonicalUrl)}" />
    <link rel="alternate" hreflang="x-default" href="${escHtml(canonicalUrl)}" />
    <link rel="alternate" hreflang="en" href="${escHtml(canonicalUrl)}" />
    <link rel="alternate" hreflang="bn" href="${escHtml(canonicalUrl)}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <meta name="googlebot" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <meta name="bingbot" content="index, follow" />
    <meta name="application-name" content="${escHtml(meta.siteName)}" />
    <meta name="apple-mobile-web-app-title" content="ClipSave" />
    <meta property="og:type" content="website" />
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
    <link rel="icon" type="image/png" sizes="48x48" href="/twingsave-icon-48.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="/twingsave-icon-192.png" />
    <link rel="icon" type="image/png" sizes="512x512" href="/twingsave-icon-512.png" />
    <link rel="apple-touch-icon" sizes="192x192" href="/twingsave-icon-192.png" />
    <link rel="manifest" href="/manifest.json" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" crossorigin="anonymous" />
    <script type="application/ld+json">${jsonLd}</script>
    <style>
      html, body { margin: 0; padding: 0; background-color: #f8fafc; color: #0f172a; font-family: 'Plus Jakarta Sans', 'Hind Siliguri', system-ui, sans-serif; }
    </style>
    ${assetTags.join('\n    ')}
  </head>
  <body style="margin:0;padding:0;background:#f8fafc;color:#0f172a;">
    <div id="root"></div>
    <noscript>
      <main style="padding:24px;max-width:760px;margin:24px auto;font-family:system-ui,sans-serif;line-height:1.6;">
        <h1>${meta.h1}</h1>
        <p>${meta.leadEn}</p>
        <p>${meta.leadBn}</p>
        <h2>How to Download</h2>
        <ol>
          ${meta.steps.map((s) => `<li><strong>${s.name}:</strong> ${s.text}</li>`).join('')}
        </ol>
        <h2>Frequently Asked Questions</h2>
        ${meta.faqs.map((f) => `<h3>${f.q}</h3><p>${f.a}</p>`).join('')}
        <h2>Supported Video Download Tools</h2>
        <p>Use ${SAVE_HOST_DEFAULT} (ClipSave) for fast FB download, Facebook video download HD, Reels download, TikTok video download without watermark (MP4 &amp; MP3), and Instagram video download for public Reels.</p>
        <nav>
          <a href="/">ClipSave: Free Online Video Downloader</a> |
          <a href="/facebook-video-downloader">Facebook Video Downloader Online</a> |
          <a href="/tiktok-video-downloader">TikTok Video Downloader Online</a> |
          <a href="/instagram-video-downloader">Instagram Video Downloader Online</a> |
          <a href="/apps">ClipSave Apps: Free Android &amp; PC Software Store</a>
        </nav>
      </main>
    </noscript>
  </body>
</html>`;
}

export function buildSaveRobotsTxt(): string {
  return `User-agent: Googlebot
Allow: /
Allow: /favicon.ico
Allow: /twingsave-icon-48.png
Allow: /twingsave-icon-192.png
Allow: /twingsave-icon-512.png
Allow: /twingsave-og.jpg
Disallow: /api/

User-agent: Googlebot-Image
Allow: /twingsave-icon-48.png
Allow: /twingsave-icon-192.png
Allow: /twingsave-icon-512.png
Allow: /twingsave-og.jpg
Disallow: /api/

User-agent: *
Allow: /
Disallow: /api/

Sitemap: https://${SAVE_HOST_DEFAULT}/sitemap.xml
`;
}

export function buildSaveSitemapXml(dynamicApps: SeoAppDetail[] = []): string {
  const today = new Date().toISOString().slice(0, 10);
  const ogImg = `https://${SAVE_HOST_DEFAULT}/twingsave-og.jpg`;
  const pages: Array<{ path: string; priority: string; changefreq: string; title: string; image?: string; lastmod?: string }> = [
    { path: '/', priority: '1.0', changefreq: 'daily', title: 'ClipSave: Free Online Video Downloader' },
    { path: '/facebook-video-downloader', priority: '0.95', changefreq: 'weekly', title: 'Facebook Video Downloader Online - Download Facebook Videos' },
    { path: '/tiktok-video-downloader', priority: '0.95', changefreq: 'weekly', title: 'TikTok Video Downloader Online - No Watermark HD & MP3' },
    { path: '/instagram-video-downloader', priority: '0.95', changefreq: 'weekly', title: 'Instagram Video Downloader Online - Download IG Reels HD' },
    { path: '/apps', priority: '0.92', changefreq: 'daily', title: 'ClipSave Apps: Free Android & PC Software Store' },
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
