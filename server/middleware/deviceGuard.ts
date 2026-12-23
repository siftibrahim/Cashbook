import { Request, Response, NextFunction } from 'express';

const SERVER_TV_UA_REGEX =
  /\b(smart-?tv|hbbtv|ce-html|netcast|web0s|webos\.tv|viera|roku|google\s?tv|android\s?tv|bravia|apple\s?tv|appletv|tvos|fire\s?tv|firetv|crkey|chromecast|aft[abkmnst]{1,4}|mibox|mitv|shield android tv|nexus player|tv\s?bro|tvbro|browsehere|vewd|opera\s?tv|puffin\s?tv|seraphic|foxxum|zeasn|cobalt|xbox|playstation|nintendo|leanback)\b/i;

const SERVER_TIZEN_TV_REGEX = /tizen.*(smart-?tv|family\s?hub|tv)/i;
const SERVER_SAMSUNG_TV_REGEX = /samsungbrowser.*tv/i;
const SERVER_CRAWLER_REGEX = /\b(googlebot|adsbot-google|mediapartners-google|bingbot|applebot|facebookexternalhit|facebot|twitterbot|duckduckbot|whatsapp|telegrambot|linkedinbot|slackbot|discordbot|pinterest|yandex|slurp)\b/i;

export function isTvUserAgent(uaRaw?: unknown): boolean {
  const ua = String(uaRaw || '').trim();
  if (!ua || SERVER_CRAWLER_REGEX.test(ua)) return false;
  return (
    SERVER_TV_UA_REGEX.test(ua) ||
    SERVER_TIZEN_TV_REGEX.test(ua) ||
    SERVER_SAMSUNG_TV_REGEX.test(ua)
  );
}

const TV_BLOCKED_HTML = `<!doctype html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>টিভি ব্রাউজার অনুমোদিত নয় | TwingHisabi</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #041f1a; color: #f8fafc; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 24px; }
    .card { max-width: 560px; width: 100%; background: #0b2e27; border: 1px solid rgba(255,255,255,0.14); border-radius: 20px; padding: 32px; text-align: center; box-shadow: 0 24px 60px rgba(0,0,0,0.45); }
    .badge { display: inline-block; padding: 6px 14px; border-radius: 999px; background: rgba(244,63,94,0.18); color: #fda4af; font-size: 13px; font-weight: 700; margin-bottom: 16px; border: 1px solid rgba(244,63,94,0.35); }
    h1 { font-size: 24px; margin: 0 0 12px; color: #ffffff; }
    p { font-size: 15px; line-height: 1.65; color: #cbd5e1; margin: 0 0 20px; }
    .devices { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; text-align: left; }
    .dev { background: rgba(15, 23, 42, 0.55); border: 1px solid rgba(16, 185, 129, 0.28); border-radius: 12px; padding: 12px 14px; font-size: 14px; font-weight: 700; color: #a7f3d0; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">ডিভাইস সীমাবদ্ধতা • শুধুমাত্র অনুমোদিত ডিভাইস</div>
    <h1>টিভি ব্রাউজারে এই অ্যাপ চলবে না</h1>
    <p>নিরাপত্তা ও সঠিক হিসাব ব্যবস্থাপনার জন্য TwingHisabi শুধুমাত্র কম্পিউটার, ল্যাপটপ, মোবাইল এবং ট্যাবলেটের জন্য উন্মুক্ত। অনুগ্রহ করে স্মার্ট টিভি বা অ্যান্ড্রয়েড টিভি ব্রাউজারের পরিবর্তে নিচের যেকোনো ডিভাইস ব্যবহার করুন।</p>
    <div class="devices">
      <div class="dev">কম্পিউটার / ডেস্কটপ</div>
      <div class="dev">ল্যাপটপ ব্রাউজার</div>
      <div class="dev">অ্যান্ড্রয়েড / আইফোন মোবাইল</div>
      <div class="dev">ট্যাবলেট / আইপ্যাড</div>
    </div>
  </div>
</body>
</html>`;

export function blockTvBrowserMiddleware(req: Request, res: Response, next: NextFunction) {
  // Always allow ads.txt / app-ads.txt / robots.txt / health checks
  if (
    req.path === '/ads.txt' ||
    req.path === '/app-ads.txt' ||
    req.path === '/robots.txt' ||
    req.path === '/api/health'
  ) {
    return next();
  }

  if (!isTvUserAgent(req.headers['user-agent'])) {
    return next();
  }

  if (req.path.startsWith('/api/')) {
    return res.status(403).json({
      error: 'টিভি ব্রাউজার অনুমোদিত নয়। এই অ্যাপটি শুধুমাত্র কম্পিউটার, ল্যাপটপ, মোবাইল ও ট্যাবলেটে ব্যবহারযোগ্য।',
      code: 'TV_BROWSER_BLOCKED',
    });
  }

  const accept = String(req.headers.accept || '');
  if (accept.includes('text/html') || req.path === '/' || !req.path.includes('.')) {
    res.status(403).setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(TV_BLOCKED_HTML);
  }

  return res.status(403).end();
}
