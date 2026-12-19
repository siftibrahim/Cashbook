/**
 * Standalone HTML / SEO Head / Robots / Sitemap helpers for save.twinghisabi.site
 * Ensures complete separation from TwingHisabi accounting software and Google AdSense.
 */

export const SAVE_HOST_DEFAULT = (process.env.SAVE_SUBDOMAIN_HOST || 'save.twinghisabi.site').toLowerCase().trim();

export function isSaveDownloaderRequestHost(rawHost: string): boolean {
  const host = String(rawHost || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .split(':')[0];
  if (!host) return false;
  return (
    host === SAVE_HOST_DEFAULT ||
    host === 'save.twinghisabi.site' ||
    host === 'dl.twinghisabi.site' ||
    host.startsWith('save.') ||
    host.startsWith('dl.')
  );
}

interface SeoMeta {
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

export function getSaveSeoMetaForPath(pathname: string): SeoMeta {
  const clean = String(pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';

  if (clean.includes('youtube') || clean === '/yt-downloader') {
    return {
      title: 'YouTube Video Downloader HD & Shorts – TwingSave',
      description:
        'Download YouTube videos, Shorts, and M4A audio online free in MP4 & HD quality. ইউটিউব ভিডিও ও শর্টস ডাউনলোড করুন কোনো অ্যাপ ছাড়াই।',
      keywords:
        'youtube video downloader, youtube shorts download, download youtube video mp4, youtube audio download, ইউটিউব ভিডিও ডাউনলোড, ইউটিউব শর্টস ডাউনলোড, free youtube downloader online',
      canonicalPath: '/youtube-video-downloader',
      h1: 'YouTube Video & Shorts Downloader (ইউটিউব ভিডিও ডাউনলোড)',
      leadEn: 'Paste any public YouTube video or Shorts link to save MP4 video, HD quality, or original M4A audio directly.',
      leadBn: 'যেকোনো পাবলিক YouTube ভিডিও বা Shorts লিংক পেস্ট করে MP4 ভিডিও, HD কোয়ালিটি ও M4A অডিও ডাউনলোড করুন একদম ফ্রি।',
      steps: [
        { name: 'Copy YouTube Link', text: 'Open YouTube, tap Share on any public video or Short, and choose Copy Link.' },
        { name: 'Paste on TwingSave', text: 'Paste the link in the input bar on save.twinghisabi.site/youtube-video-downloader and press Download.' },
        { name: 'Choose Format & Save', text: 'Pick MP4 (Video + Audio), 720p/1080p HD, or Original M4A Audio to save directly to your device.' },
      ],
      faqs: [
        { q: 'How do I download YouTube videos and Shorts on mobile?', a: 'Copy the public YouTube video or Shorts link, paste it into TwingSave, tap Download, and pick MP4 (Video + Audio) or Audio M4A to save directly.' },
        { q: 'ইউটিউব ভিডিও কি অডিও (M4A) হিসেবে ডাউনলোড করা যাবে?', a: 'হ্যাঁ, যেকোনো পাবলিক ইউটিউব ভিডিও লিংক পেস্ট করলে MP4 ভিডিওর পাশাপাশি Original Audio (M4A) অপশনও পাবেন।' },
      ],
    };
  }

  if (clean.includes('facebook') || clean === '/fb-downloader') {
    return {
      title: 'Facebook Video Downloader HD & Reels – TwingSave',
      description:
        'Download public Facebook videos, Watch clips, and Reels online in HD or SD MP4 free. দ্রুত ফেসবুক ভিডিও ও রিলস ডাউনলোড করুন।',
      keywords:
        'facebook video download, facebook video downloader, fb video download hd, facebook reels download, ফেসবুক ভিডিও ডাউনলোড, ফেসবুক রিলস ডাউনলোড, download facebook video online',
      canonicalPath: '/facebook-video-downloader',
      h1: 'Facebook Video Downloader HD (ফেসবুক ভিডিও ডাউনলোড)',
      leadEn: 'Paste any public Facebook video, Watch, or Reel link to save it directly as HD or SD MP4.',
      leadBn: 'যেকোনো পাবলিক Facebook ভিডিও, Watch বা Reels লিংক পেস্ট করে একদম ফ্রি HD বা SD কোয়ালিটিতে ডাউনলোড করুন।',
      steps: [
        { name: 'Copy Facebook Video Link', text: 'Open Facebook, tap Share on any public video or Reel, and choose Copy Link.' },
        { name: 'Paste on TwingSave', text: 'Paste the copied link in the input bar on save.twinghisabi.site/facebook-video-downloader and press Download.' },
        { name: 'Save HD or SD MP4', text: 'Select Download Video in HD or Normal Quality to save the MP4 file directly to your device.' },
      ],
      faqs: [
        { q: 'How do I download Facebook videos in HD on mobile?', a: 'Copy the public Facebook video link, paste it into TwingSave, tap Download, and pick the HD MP4 option to save it to your gallery.' },
        { q: 'ফেসবুক রিলস ও ভিডিও ডাউনলোড করতে কি অ্যাপ লাগে?', a: 'না, কোনো অ্যাপ বা লগইন ছাড়াই Android, iPhone ও কম্পিউটারের Chrome ব্রাউজার থেকে সরাসরি ডাউনলোড করা যায়।' },
      ],
    };
  }

  if (clean.includes('tiktok') || clean === '/tt-downloader') {
    return {
      title: 'TikTok Video Downloader No Watermark – TwingSave',
      description:
        'Download TikTok videos without watermark in HD MP4 and MP3 audio free online. ওয়াটারমার্ক ছাড়া টিকটক ভিডিও ও অডিও ডাউনলোড করুন।',
      keywords:
        'tiktok video download no watermark, tiktok downloader without watermark, save tiktok hd, tiktok mp3 download, টিকটক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড ওয়াটারমার্ক ছাড়া',
      canonicalPath: '/tiktok-video-downloader',
      h1: 'TikTok Video Downloader No Watermark (টিকটক ভিডিও ডাউনলোড)',
      leadEn: 'Save TikTok videos without watermark in crisp HD MP4 and extract original MP3 sound free.',
      leadBn: 'লোগো ও ওয়াটারমার্ক ছাড়াই যেকোনো পাবলিক TikTok ভিডিও HD MP4 এবং আলাদা MP3 অডিও ডাউনলোড করুন।',
      steps: [
        { name: 'Copy TikTok Link', text: 'Open TikTok, tap Share on any public video, and tap Copy Link.' },
        { name: 'Paste in TwingSave', text: 'Paste the URL into TwingSave TikTok Downloader and tap Download.' },
        { name: 'Download Without Watermark', text: 'Choose HD Video (No Watermark) MP4 or Original Audio MP3 to save immediately.' },
      ],
      faqs: [
        { q: 'How do I download TikTok videos without watermark?', a: 'Copy the public TikTok link, paste it into TwingSave, press Download, and select HD Video (No Watermark) MP4.' },
        { q: 'টিকটক ভিডিওর শুধু অডিও (MP3) ডাউনলোড করা যাবে?', a: 'হ্যাঁ, ভিডিও লিংক পেস্ট করলে ওয়াটারমার্ক ছাড়া MP4-এর পাশাপাশি Original Audio MP3 অপশনও দেখাবে।' },
      ],
    };
  }

  if (clean.includes('instagram') || clean === '/ig-downloader') {
    return {
      title: 'Instagram Reels & Video Downloader HD – TwingSave',
      description:
        'Download public Instagram Reels and videos online in HD MP4 free with no watermark. ইনস্টাগ্রাম রিলস ও ভিডিও সরাসরি সেভ করুন।',
      keywords:
        'instagram video download, instagram reels download, ig video downloader, save instagram reels hd, ইনস্টাগ্রাম ভিডিও ডাউনলোড, ইনস্টাগ্রাম রিলস ডাউনলোড',
      canonicalPath: '/instagram-video-downloader',
      h1: 'Instagram Reels & Video Downloader (ইনস্টাগ্রাম ভিডিও ডাউনলোড)',
      leadEn: 'Save public Instagram Reels and video posts cleanly in HD MP4 from any browser.',
      leadBn: 'পাবলিক Instagram Reels ও ভিডিও পোস্ট কোনো অ্যাপ ছাড়াই সরাসরি গ্যালারিতে HD MP4-এ সেভ করুন।',
      steps: [
        { name: 'Copy Instagram Reel Link', text: 'Tap the Share or three-dot icon on a public Instagram Reel or video and copy the link.' },
        { name: 'Paste into TwingSave', text: 'Paste the Instagram link above and click Download.' },
        { name: 'Save HD Video', text: 'Tap Save to download the Reel MP4 directly to your phone or computer.' },
      ],
      faqs: [
        { q: 'Can I save Instagram Reels without watermark?', a: 'Yes, public Instagram Reels downloaded through TwingSave are saved directly as clean HD MP4 files.' },
        { q: 'প্রাইভেট ইনস্টাগ্রাম অ্যাকাউন্টের ভিডিও কি নামানো যাবে?', a: 'না, প্রাইভেসি নীতিমালা মেনে শুধুমাত্র পাবলিক ভিডিও ও রিলস ডাউনলোড করা যায়।' },
      ],
    };
  }

  return {
    title: 'TwingSave – Free Online Video Downloader (YT, FB, TT)',
    description:
      'Free online video downloader for YouTube & Shorts, Facebook HD Reels, TikTok no watermark MP4/MP3, and Instagram Reels. দ্রুত ভিডিও ডাউনলোড।',
    keywords:
      'video downloader, youtube video downloader, youtube shorts download, facebook video download, tiktok video download no watermark, instagram reels download, online video downloader free, ইউটিউব ভিডিও ডাউনলোড, ফেসবুক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড ওয়াটারমার্ক ছাড়া, ইনস্টাগ্রাম ভিডিও ডাউনলোড',
    canonicalPath: '/',
    h1: 'TwingSave – Online Video Downloader (YouTube, Facebook, TikTok, Instagram)',
    leadEn: 'Download public YouTube videos & Shorts, Facebook HD videos, TikTok without watermark, and Instagram Reels free in your browser.',
    leadBn: 'YouTube ভিডিও ও Shorts, Facebook HD ভিডিও, ওয়াটারমার্ক ছাড়া TikTok/MP3 এবং Instagram Reels ডাউনলোড করুন একদম ফ্রি ও দ্রুত।',
    steps: [
      { name: 'Copy Public Video Link', text: 'Copy the share URL from YouTube, Facebook, TikTok, or Instagram.' },
      { name: 'Paste & Analyze', text: 'Paste the link into TwingSave and tap Download.' },
      { name: 'Save HD MP4 or Audio', text: 'Pick your preferred quality (MP4, HD, No Watermark, MP3, or M4A) and save immediately.' },
    ],
    faqs: [
      { q: 'Can I download YouTube videos and Shorts for free?', a: 'Yes. Paste any public YouTube video or Shorts URL into TwingSave to save MP4 video (with audio), HD options, or original M4A audio directly.' },
      { q: 'How do I download TikTok videos without watermark?', a: 'Copy the public TikTok video link, paste it into the TwingSave input box, press Download, and pick the HD No Watermark MP4 option.' },
      { q: 'Is TwingSave free for Facebook and Instagram video downloads?', a: 'Yes. TwingSave is completely free in any mobile or desktop browser with no account registration required for public videos.' },
      { q: 'Can I download private videos or group-only posts?', a: 'No. TwingSave only supports publicly accessible video links in accordance with user privacy and platform guidelines.' },
    ],
  };
}

/**
 * Rebuilds a clean standalone HTML document for save.twinghisabi.site while preserving
 * Vite built JS/CSS assets and stripping all TwingHisabi / Google AdSense references.
 */
export function transformHtmlForSaveSubdomain(html: string, pathname: string, hostHeader: string): string {
  const meta = getSaveSeoMetaForPath(pathname);
  const host = String(hostHeader || '').split(',')[0].trim().split(':')[0].toLowerCase() || SAVE_HOST_DEFAULT;
  const origin = host.includes('localhost') || host.includes('127.0.0.1') ? `http://${host}` : `https://${SAVE_HOST_DEFAULT}`;
  const canonicalUrl = `${origin}${meta.canonicalPath}`;
  const ogImageUrl = `${origin}/twingsave-og.jpg`;

  const graph: any[] = [
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: 'TwingSave',
      alternateName: ['TwingSave Video Downloader', 'save.twinghisabi.site', 'YouTube Facebook TikTok Downloader'],
      url: `${origin}/`,
      inLanguage: ['en', 'bn-BD'],
      potentialAction: {
        '@type': 'SearchAction',
        target: `${origin}/?url={search_term_string}`,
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
      inLanguage: ['en', 'bn-BD'],
      featureList: [
        'YouTube Video & Shorts Downloader (MP4 & M4A Audio)',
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
  ];

  if (meta.canonicalPath !== '/') {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
        { '@type': 'ListItem', position: 2, name: meta.h1, item: canonicalUrl },
      ],
    });
  }

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': graph,
  });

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

  const saveFavicon =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0%25' stop-color='%230f766e'/%3E%3Cstop offset='100%25' stop-color='%230284c7'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Cpath d='M32 15v24m0 0l-10-10m10 10l10-10M18 47h28' stroke='white' stroke-width='5' stroke-linecap='round' stroke-linejoin='round' fill='none'/%3E%3C/svg%3E";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${meta.title}</title>
    <meta name="description" content="${meta.description}" />
    <meta name="keywords" content="${meta.keywords}" />
    <meta name="author" content="TwingSave" />
    <link rel="canonical" href="${canonicalUrl}" />
    <link rel="alternate" hreflang="x-default" href="${canonicalUrl}" />
    <link rel="alternate" hreflang="en" href="${canonicalUrl}" />
    <link rel="alternate" hreflang="bn" href="${canonicalUrl}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
    <meta name="googlebot" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="TwingSave" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:title" content="${meta.title}" />
    <meta property="og:description" content="${meta.description}" />
    <meta property="og:image" content="${ogImageUrl}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="675" />
    <meta property="og:image:alt" content="${meta.title}" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:locale:alternate" content="bn_BD" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${meta.title}" />
    <meta name="twitter:description" content="${meta.description}" />
    <meta name="twitter:image" content="${ogImageUrl}" />
    <meta name="twitter:image:alt" content="${meta.title}" />
    <meta name="theme-color" content="#0f172a" />
    <link rel="icon" type="image/svg+xml" href="${saveFavicon}" />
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
        <nav>
          <a href="/">Home</a> |
          <a href="/youtube-video-downloader">YouTube Video & Shorts Downloader</a> |
          <a href="/facebook-video-downloader">Facebook Video Downloader</a> |
          <a href="/tiktok-video-downloader">TikTok Video Downloader No Watermark</a> |
          <a href="/instagram-video-downloader">Instagram Reels Downloader</a>
        </nav>
      </main>
    </noscript>
  </body>
</html>`;
}

export function buildSaveRobotsTxt(): string {
  return `User-agent: *
Allow: /
Disallow: /api/

Sitemap: https://${SAVE_HOST_DEFAULT}/sitemap.xml
`;
}

export function buildSaveSitemapXml(): string {
  const today = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://${SAVE_HOST_DEFAULT}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>https://${SAVE_HOST_DEFAULT}/youtube-video-downloader</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.95</priority>
  </url>
  <url>
    <loc>https://${SAVE_HOST_DEFAULT}/facebook-video-downloader</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.95</priority>
  </url>
  <url>
    <loc>https://${SAVE_HOST_DEFAULT}/tiktok-video-downloader</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.95</priority>
  </url>
  <url>
    <loc>https://${SAVE_HOST_DEFAULT}/instagram-video-downloader</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.95</priority>
  </url>
</urlset>
`;
}
