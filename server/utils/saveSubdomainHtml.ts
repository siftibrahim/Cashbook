/**
 * Standalone HTML / SEO Head / Robots / Sitemap / Manifest helpers for TwingHisabi
 * Covers Business Platform (/) and Video Downloader (/downloader).
 */

export const PUBLIC_MAIN_HOST = (process.env.PUBLIC_MAIN_HOST || 'twinghisabi.site').toLowerCase().trim();
export const SAVE_HOST_DEFAULT = PUBLIC_MAIN_HOST;

const SAVE_ROUTE_PATHS = new Set([
  '/save',
  '/downloader',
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
  return host === 'clipsave.twinghisabi.site' || host.startsWith('clipsave.');
}

export function isSaveDownloaderPath(pathname: string): boolean {
  const clean = (String(pathname || '/').replace(/\/+$/, '') || '/').toLowerCase();
  return SAVE_ROUTE_PATHS.has(clean);
}

export function buildClipSaveManifest() {
  return {
    id: '/',
    name: 'TwingHisabi — Business Platform & Video Downloader',
    short_name: 'TwingHisabi',
    description:
      'TwingHisabi offers business accounting software (POS, Baki Khata, Somity, Garments OT) and a free HD video downloader for Facebook, TikTok & Instagram Reels.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#030712',
    theme_color: '#0f172a',
    lang: 'en',
    dir: 'ltr',
    categories: ['business', 'utilities', 'multimedia'],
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

function escHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getSaveSeoMetaForPath(pathname: string): SeoMeta {
  const clean = String(pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';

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
      leadEn:
        'Use TwingHisabi for fast FB download and Facebook video download from any public post, Watch clip, fb.watch link, or Facebook Reel in HD or SD MP4.',
      leadBn:
        'যেকোনো পাবলিক Facebook ভিডিও, Watch, fb.watch বা Reels লিংক পেস্ট করে একদম ফ্রি HD বা SD কোয়ালিটিতে FB video download করুন।',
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
      leadEn:
        'Fast TikTok download and TikTok video download without watermark in crisp HD MP4 and original MP3 audio free online on TwingHisabi.',
      leadBn:
        'লোগো ও ওয়াটারমার্ক ছাড়াই যেকোনো পাবলিক TikTok ভিডিও HD MP4 এবং আলাদা MP3 অডিও ডাউনলোড করুন।',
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
      leadEn:
        'Fast Instagram video download on TwingHisabi to save public Instagram Reels and video posts cleanly in HD MP4 from any browser.',
      leadBn:
        'পাবলিক Instagram Reels ও ভিডিও পোস্ট কোনো অ্যাপ ছাড়াই সরাসরি গ্যালারিতে HD MP4-এ সেভ করুন।',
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
    title: 'TwingHisabi — Video Downloader & Business Accounting Software',
    description:
      'TwingHisabi offers a free online video downloader for Facebook, TikTok (no watermark & MP3) & Instagram Reels, plus business accounting software.',
    keywords:
      'twinghisabi, twinghisabi.site, video downloader, online video downloader, free online video downloader, fb download, fb video download, facebook video download, facebook reels download, tiktok download, tiktok video download, tiktok no watermark, tiktok mp3 download, instagram video download, instagram reels download, business accounting software bangladesh, pos software bangladesh, হিসাব খাতা অ্যাপ, ব্যবসায়িক হিসাবি সফটওয়্যার, ভিডিও ডাউনলোডার, ফেসবুক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড, ইনস্টাগ্রাম ভিডিও ডাউনলোড',
    canonicalPath: '/downloader',
    h1: 'TwingHisabi: Free Online Video Downloader & Business Platform',
    leadEn:
      'TwingHisabi is an all-in-one platform featuring TwingHisabi Business Accounting Software and a free online video downloader for Facebook, TikTok (no watermark & MP3), and Instagram Reels.',
    leadBn:
      'ব্যবসায়িক হিসাবি সফটওয়্যার এবং Facebook, TikTok (ওয়াটারমার্ক ছাড়া/MP3) ও Instagram Reels ভিডিও ডাউনলোডার—সব এক জায়গায়।',
    steps: [
      { name: 'Copy Public Video Link', text: 'Copy the share URL from Facebook, TikTok, or Instagram.' },
      { name: 'Paste & Analyze', text: 'Paste the link into TwingHisabi Video Downloader and tap Download.' },
      { name: 'Save HD MP4 or MP3', text: 'Pick your preferred quality (HD, SD, No Watermark, or MP3) and save immediately.' },
    ],
    faqs: [
      { q: 'How do I do FB video download or TikTok download free?', a: 'Copy any public Facebook, TikTok, or Instagram video link, paste it into TwingHisabi, press Download, and save in HD MP4 or MP3.' },
      { q: 'Is TwingHisabi free for Facebook, TikTok and Instagram video downloads?', a: 'Yes. TwingHisabi Video Downloader works free in any mobile or desktop browser with no app install or login required for public videos.' },
      { q: 'Where can I access TwingHisabi Business Accounting Software?', a: 'Click Business Platform in the menu or visit twinghisabi.site/ to manage sales, dues, inventory, POS, Somity, and garments overtime accounts.' },
    ],
  };
}

/**
 * Rebuilds a clean standalone HTML document for downloader routes while preserving Vite built assets.
 */
export function transformHtmlForSaveSubdomain(
  html: string,
  pathname: string,
  hostHeader: string
): string {
  const host = String(hostHeader || '').split(',')[0].trim().split(':')[0].toLowerCase() || SAVE_HOST_DEFAULT;
  const origin = host.includes('localhost') || host.includes('127.0.0.1') ? `http://${host}` : `https://${SAVE_HOST_DEFAULT}`;

  const meta = getSaveSeoMetaForPath(pathname);
  const canonicalUrl = `${origin}${meta.canonicalPath}`;
  const ogImageUrl = `${origin}/twingsave-og.jpg`;
  const today = new Date().toISOString().slice(0, 10);

  const graph: any[] = [
    {
      '@type': 'Organization',
      '@id': `${origin}/#organization`,
      name: 'TwingHisabi',
      alternateName: ['TwingHisabi – টুইংহিসাবি', 'TwingHisabi Business Software', SAVE_HOST_DEFAULT],
      url: `${origin}/`,
      email: 'twinginfobd@gmail.com',
      telephone: '+8801306908115',
      description:
        'TwingHisabi (টুইংহিসাবি) হলো বাংলাদেশের দোকানদার, শপিং মল, ফার্মেসি, ডিলার, সার্ভিস সেন্টার, সমিতি/এনজিও এবং গার্মেন্টস কর্মীদের জন্য তৈরি আধুনিক ডিজিটাল হিসাব, বাকি খাতা, POS, কিস্তি ও ওভারটাইম ব্যবস্থাপনা সফটওয়্যার। পাশাপাশি রয়েছে ফ্রি ভিডিও ডাউনলোডার।',
      logo: {
        '@type': 'ImageObject',
        url: `${origin}/icon-512.png`,
        width: 512,
        height: 512,
        caption: 'TwingHisabi — Business Accounting Software & Video Downloader',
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
      alternateName: ['TwingHisabi Video Downloader', SAVE_HOST_DEFAULT],
      url: `${origin}/`,
      inLanguage: ['en', 'bn-BD'],
      publisher: { '@id': `${origin}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/downloader?url={search_term_string}`,
        'query-input': 'required name=search_term_string',
      },
    },
    {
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
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'TwingHisabi', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: meta.h1, item: canonicalUrl },
      ],
    },
  ];

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  }).replace(/</g, '\\u003c');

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
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${escHtml(meta.siteName)}" />
    <meta property="og:url" content="${escHtml(canonicalUrl)}" />
    <meta property="og:title" content="${escHtml(meta.title)}" />
    <meta property="og:description" content="${escHtml(meta.description)}" />
    <meta property="og:image" content="${escHtml(ogImageUrl)}" />
    <meta property="og:image:secure_url" content="${escHtml(ogImageUrl)}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="675" />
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
        <h1>${escHtml(meta.h1)}</h1>
        <p>${escHtml(meta.leadEn)}</p>
        <p>${escHtml(meta.leadBn)}</p>
        <h2>How to Use</h2>
        <ol>${meta.steps.map((s) => `<li><strong>${escHtml(s.name)}:</strong> ${escHtml(s.text)}</li>`).join('')}</ol>
        <h2>Frequently Asked Questions</h2>
        ${meta.faqs.map((f) => `<h3>${escHtml(f.q)}</h3><p>${escHtml(f.a)}</p>`).join('')}
        <nav>
          <a href="/">TwingHisabi Business Platform</a> |
          <a href="/downloader">TwingHisabi Free Online Video Downloader</a> |
          <a href="/facebook-video-downloader">Facebook Video Downloader Online</a> |
          <a href="/tiktok-video-downloader">TikTok Video Downloader Online</a> |
          <a href="/instagram-video-downloader">Instagram Video Downloader Online</a> |
          <a href="/features">Business Software Features</a>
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
Allow: /icon-192.png
Allow: /icon-512.png
Allow: /twingsave-icon-48.png
Allow: /twingsave-icon-192.png
Allow: /twingsave-icon-512.png
Allow: /twingsave-og.jpg
Disallow: /api/
Disallow: /admin

User-agent: Googlebot-Image
Allow: /icon-192.png
Allow: /icon-512.png
Allow: /twingsave-icon-48.png
Allow: /twingsave-icon-192.png
Allow: /twingsave-icon-512.png
Allow: /twingsave-og.jpg
Disallow: /api/

User-agent: *
Allow: /
Disallow: /api/
Disallow: /admin

Sitemap: https://${SAVE_HOST_DEFAULT}/sitemap.xml
`;
}

export function buildSaveSitemapXml(): string {
  const today = new Date().toISOString().slice(0, 10);
  const ogImg = `https://${SAVE_HOST_DEFAULT}/twingsave-og.jpg`;
  const pages: Array<{ path: string; priority: string; changefreq: string; title: string; image?: string }> = [
    { path: '/', priority: '1.0', changefreq: 'daily', title: 'TwingHisabi — Business Platform & Video Downloader', image: `https://${SAVE_HOST_DEFAULT}/icon-512.png` },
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

  const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const entries = pages
    .map((p) => {
      const loc = `https://${SAVE_HOST_DEFAULT}${p.path}`;
      const imgUrl = p.image || ogImg;
      return `  <url>
    <loc>${loc}</loc>
    <lastmod>${today}</lastmod>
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
