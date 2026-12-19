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
}

export function getSaveSeoMetaForPath(pathname: string): SeoMeta {
  const clean = String(pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';

  if (clean.includes('facebook') || clean === '/fb-downloader') {
    return {
      title: 'TwingSave – Facebook Video Downloader (HD & SD Free)',
      description:
        'Download Facebook videos, Reels, and Watch clips online in HD 1080p or SD MP4 for free. Fast Facebook video downloader with no login required.',
      keywords:
        'facebook video download, facebook video downloader, fb video download hd, facebook reels download, ফেসবুক ভিডিও ডাউনলোড, download facebook video online',
      canonicalPath: '/facebook-video-downloader',
    };
  }

  if (clean.includes('tiktok') || clean === '/tt-downloader') {
    return {
      title: 'TwingSave – TikTok Video Downloader No Watermark (HD MP4)',
      description:
        'Download TikTok videos without watermark in crisp HD MP4 and extract original MP3 audio free. Fast online TikTok video downloader no watermark.',
      keywords:
        'tiktok video download no watermark, tiktok downloader without watermark, save tiktok hd, tiktok mp3 download, টিকটক ভিডিও ডাউনলোড ওয়াটারমার্ক ছাড়া',
      canonicalPath: '/tiktok-video-downloader',
    };
  }

  if (clean.includes('instagram') || clean === '/ig-downloader') {
    return {
      title: 'TwingSave – Instagram Video & Reels Downloader Free HD',
      description:
        'Save Instagram Reels, public videos, and clips directly to your phone or PC in HD MP4. Free Instagram video downloader with no app needed.',
      keywords:
        'instagram video download, instagram reels download, ig video downloader, save instagram reels hd, ইনস্টাগ্রাম ভিডিও ডাউনলোড, reels downloader online',
      canonicalPath: '/instagram-video-downloader',
    };
  }

  return {
    title: 'TwingSave – Free Online Video Downloader (FB, TikTok, IG)',
    description:
      'Download Facebook videos, TikTok videos without watermark, and Instagram Reels online in HD MP4. Fast, clean, free browser downloader for mobile and PC.',
    keywords:
      'video downloader, facebook video download, tiktok video download no watermark, instagram reels download, ফেসবুক ভিডিও ডাউনলোড, টিকটক ভিডিও ডাউনলোড, ইনস্টাগ্রাম ভিডিও ডাউনলোড',
    canonicalPath: '/',
  };
}

/**
 * Rewrites built or dev HTML so save.twinghisabi.site NEVER loads Google AdSense
 * and ships tailored SEO meta, JSON-LD, and clean neutral splash styling.
 */
export function transformHtmlForSaveSubdomain(html: string, pathname: string, hostHeader: string): string {
  const meta = getSaveSeoMetaForPath(pathname);
  const host = String(hostHeader || '').split(',')[0].trim().split(':')[0].toLowerCase() || SAVE_HOST_DEFAULT;
  const origin = host.includes('localhost') || host.includes('127.0.0.1') ? `http://${host}` : `https://${SAVE_HOST_DEFAULT}`;
  const canonicalUrl = `${origin}${meta.canonicalPath}`;

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name: 'TwingSave Video Downloader',
        url: canonicalUrl,
        applicationCategory: 'MultimediaApplication',
        operatingSystem: 'All',
        description: meta.description,
        inLanguage: ['en', 'bn-BD'],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'How do I download TikTok videos without watermark?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Copy the public TikTok video link, paste it into the TwingSave input box, press Download, and pick the HD No Watermark MP4 option to save it directly.',
            },
          },
          {
            '@type': 'Question',
            name: 'Is TwingSave free for Facebook and Instagram video downloads?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. TwingSave is completely free in any mobile or desktop browser with no account registration required for public videos.',
            },
          },
          {
            '@type': 'Question',
            name: 'Can I download private videos or group-only posts?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'No. TwingSave only supports publicly accessible video links in accordance with user privacy and platform guidelines.',
            },
          },
        ],
      },
    ],
  });

  const cleanHead = `
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${meta.title}</title>
    <meta name="description" content="${meta.description}" />
    <meta name="keywords" content="${meta.keywords}" />
    <link rel="canonical" href="${canonicalUrl}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="TwingSave" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:title" content="${meta.title}" />
    <meta property="og:description" content="${meta.description}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${meta.title}" />
    <meta name="twitter:description" content="${meta.description}" />
    <meta name="theme-color" content="#0f172a" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Hind+Siliguri:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" crossorigin="anonymous" />
    <script type="application/ld+json">${jsonLd}</script>
    <style>
      html, body { margin: 0; padding: 0; background-color: #f8fafc; color: #0f172a; font-family: 'Plus Jakarta Sans', 'Hind Siliguri', system-ui, sans-serif; }
    </style>`;

  // Replace entire <head>...</head> to strip Google AdSense & TwingHisabi tags completely
  const withoutHead = html.replace(/<head[^>]*>[\s\S]*?<\/head>/i, `<head>${cleanHead}\n  </head>`);
  // Strip TwingHisabi splash loader & noscript content so save subdomain has zero accounting references
  let result = withoutHead.replace(
    /<noscript>[\s\S]*?<\/noscript>/i,
    `<noscript><div style="padding:24px;max-width:720px;margin:24px auto;font-family:system-ui,sans-serif;"><h1>${meta.title}</h1><p>${meta.description}</p></div></noscript>`
  );
  // Strip TwingHisabi splash loader block (works in both dev with comments and prod minified HTML)
  result = result.replace(
    /(?:<!--\s*Instant pre-loader[\s\S]*?)?<div\s+id="app-instant-loader"[\s\S]*?(?=<script\s+type="module")/i,
    ''
  );
  return result;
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
