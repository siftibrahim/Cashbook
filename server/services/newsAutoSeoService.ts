import { SAVE_HOST_DEFAULT } from '../utils/saveSubdomainHtml';

export const INDEXNOW_KEY = 'twinghisabi_instant_index_key';

export interface AutoSeoPingResult {
  indexNowOk: boolean;
  indexNowStatus?: number;
  webSubOk: boolean;
  webSubStatus?: number;
  urlsPinged: string[];
}

/**
 * Automatically notifies search engines & real-time RSS hubs whenever a news article
 * is published or updated on ClipSave News so the owner never has to do manual SEO per post.
 *
 * - IndexNow instantly notifies Bing, Yandex, Naver, Seznam & Yep.
 * - WebSub (PubSubHubbub) notifies Google's official real-time feed hub for /news/rss.xml.
 * - Dynamic sitemap.xml & news-sitemap.xml update instantaneously via cache invalidation.
 */
export async function notifySearchEnginesForNews(slug?: string): Promise<AutoSeoPingResult> {
  const origin = `https://${SAVE_HOST_DEFAULT}`;
  const urls = [
    `${origin}/news`,
    `${origin}/news-sitemap.xml`,
    ...(slug ? [`${origin}/news/${encodeURIComponent(slug)}`] : []),
  ];

  const result: AutoSeoPingResult = {
    indexNowOk: false,
    webSubOk: false,
    urlsPinged: urls,
  };

  // Run both pings in parallel with strict timeouts so publishing is never slowed down
  await Promise.allSettled([
    (async () => {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch('https://api.indexnow.org/indexnow', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({
            host: SAVE_HOST_DEFAULT,
            key: INDEXNOW_KEY,
            keyLocation: `${origin}/${INDEXNOW_KEY}.txt`,
            urlList: urls.filter((u) => !u.endsWith('.xml')),
          }),
          signal: controller.signal,
        });
        result.indexNowStatus = res.status;
        result.indexNowOk = res.status >= 200 && res.status < 300;
      } catch {
        // non-fatal network/sandbox error
      } finally {
        clearTimeout(t);
      }
    })(),
    (async () => {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      try {
        const params = new URLSearchParams({
          'hub.mode': 'publish',
          'hub.url': `${origin}/news/rss.xml`,
        });
        const res = await fetch('https://pubsubhubbub.appspot.com/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString(),
          signal: controller.signal,
        });
        result.webSubStatus = res.status;
        result.webSubOk = res.status >= 200 && res.status < 300;
      } catch {
        // non-fatal network/sandbox error
      } finally {
        clearTimeout(t);
      }
    })(),
  ]);

  return result;
}
