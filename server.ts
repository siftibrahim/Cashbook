import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  initializeFirebaseDatabase,
  checkFirestoreHealth,
  getSystemConfig,
  firebaseProjectId,
  firestoreDatabaseId,
} from './server/db';
import authRoutes from './server/routes/authRoutes';
import adminRoutes from './server/routes/adminRoutes';
import customerRoutes from './server/routes/customerRoutes';
import transactionRoutes from './server/routes/transactionRoutes';
import expenseRoutes from './server/routes/expenseRoutes';
import productRoutes from './server/routes/productRoutes';
import storeRoutes from './server/routes/storeRoutes';
import notificationRoutes from './server/routes/notificationRoutes';
import supportRoutes from './server/routes/supportRoutes';
import subscriptionRoutes from './server/routes/subscriptionRoutes';
import smsRoutes from './server/routes/smsRoutes';
import mediaRoutes from './server/routes/mediaRoutes';
import fieldOfficerRoutes from './server/routes/fieldOfficerRoutes';
import downloaderRoutes from './server/routes/downloaderRoutes';
import visitorRoutes from './server/routes/visitorRoutes';
import appsRoutes, { findPublishedAppBySlug, getCachedPublishedAppsForSeo } from './server/routes/appsRoutes';
import newsRoutes, { findPublishedNewsBySlug, getCachedPublishedNewsForSeo } from './server/routes/newsRoutes';
import lyricsRoutes, {
  findPublishedLyricBySlug,
  getCachedLyricsList,
  startLyricsAutoDiscovery,
} from './server/routes/lyricsRoutes';
import { cleanupOldVisitorData } from './server/services/visitorAnalyticsService';
import {
  isSaveDownloaderRequestHost,
  isSaveDownloaderPath,
  buildClipSaveManifest,
  transformHtmlForSaveSubdomain,
  buildSaveRobotsTxt,
  buildSaveSitemapXml,
  buildNewsSitemapXml,
  buildNewsRssXml,
  injectHomepageLiveSeo,
} from './server/utils/saveSubdomainHtml';
import { INDEXNOW_KEY } from './server/services/newsAutoSeoService';
import { startAiNewsScheduler } from './server/services/aiNewsAutoService';
import { startAiAppsScheduler } from './server/services/aiAppsAutoService';
import { SubscriptionEngine } from './server/services/subscriptionEngine';
import { realtimeEvents } from './server/services/realtimeEvents';
import { verifyToken, getEffectiveTenantUserId, isUserSuperAdmin } from './server/authMiddleware';
import { dynamicSubdomainMiddleware, wildcardCors, getCleanHost } from './server/middleware/subdomainMiddleware';
import { blockTvBrowserMiddleware } from './server/middleware/deviceGuard';
import { ensureCategorySandboxAccounts } from './server/services/superAdminSandboxService';

dotenv.config();

// Prevent fatal process crash loop when ADC is not yet configured on external hosts (e.g., Render)
process.on('unhandledRejection', (reason: any) => {
  const msg = reason?.message || String(reason || '');
  if (msg.includes('Could not load the default credentials') || msg.includes('NO_ADC_FOUND')) {
    console.warn('⚠️ Google Cloud ADC missing on host. Set GOOGLE_APPLICATION_CREDENTIALS in host environment.');
    return;
  }
  console.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (err: any) => {
  const msg = err?.message || String(err || '');
  if (msg.includes('Could not load the default credentials') || msg.includes('NO_ADC_FOUND')) {
    console.warn('⚠️ Google Cloud ADC missing on host. Set GOOGLE_APPLICATION_CREDENTIALS in host environment.');
    return;
  }
  console.error('Uncaught Exception:', err);
  process.exit(1);
});

async function startServer() {
  const app = express();
  const PORT = parseInt(process.env.PORT || '3000', 10);

  // Canonical single-domain consolidation: redirect deprecated subdomains
  // (clipsave., vendor., save., dl.) onto https://twinghisabi.site with permanent 301.
  // Allow www.twinghisabi.site to serve directly so it NEVER conflicts with Render's
  // root -> www redirect (prevents ERR_TOO_MANY_REDIRECTS); <link rel="canonical"> handles SEO.
  // Keep /api/* passing through on clipsave.twinghisabi.site for ad-frame isolation.
  app.use((req, res, next) => {
    const cleanHost = getCleanHost(req);
    if (
      !cleanHost.endsWith('.twinghisabi.site') ||
      cleanHost === 'www.twinghisabi.site' ||
      req.path.startsWith('/api/')
    ) {
      return next();
    }
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const rawUrl = req.originalUrl && req.originalUrl.startsWith('/') ? req.originalUrl : '/';
    if (
      cleanHost === 'clipsave.twinghisabi.site' ||
      cleanHost === 'vendor.twinghisabi.site' ||
      cleanHost === 'save.twinghisabi.site' ||
      cleanHost === 'dl.twinghisabi.site'
    ) {
      const targetPath = rawUrl === '/' || rawUrl === '' ? '/downloader' : rawUrl;
      return res.redirect(301, `https://twinghisabi.site${targetPath}`);
    }
    return res
      .status(410)
      .type('text/plain; charset=utf-8')
      .send('This subdomain has been removed.');
  });

  // Serve ads.txt & app-ads.txt cleanly (Google AdSense removed globally; keep optional AdMob app-ads.txt only)
  let cachedAppAdsTxtBody = '# Managed third-party display advertising network (no Google AdSense)\n';
  let cachedAdsTxtAt = 0;

  // Serve unified robots.txt & sitemap.xml for single-domain https://twinghisabi.site
  app.get('/robots.txt', (_req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(200).send(buildSaveRobotsTxt());
  });

  app.get('/sitemap.xml', async (_req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    try {
      const [dynamicApps, dynamicNews, dynamicLyrics] = await Promise.all([
        getCachedPublishedAppsForSeo(),
        getCachedPublishedNewsForSeo(),
        getCachedLyricsList(),
      ]);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=600');
      return res.status(200).send(buildSaveSitemapXml(dynamicApps, dynamicNews, dynamicLyrics));
    } catch {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.status(200).send(buildSaveSitemapXml([], [], []));
    }
  });

  // Google News Sitemap (auto-updated whenever news is published/edited)
  app.get('/news-sitemap.xml', async (_req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    try {
      const dynamicNews = await getCachedPublishedNewsForSeo();
      return res.status(200).send(buildNewsSitemapXml(dynamicNews));
    } catch {
      return res.status(200).send(buildNewsSitemapXml([]));
    }
  });

  // Real-time RSS 2.0 feed with WebSub (PubSubHubbub) hub for Google & feed readers
  app.get('/news/rss.xml', async (_req, res) => {
    res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    try {
      const dynamicNews = await getCachedPublishedNewsForSeo();
      return res.status(200).send(buildNewsRssXml(dynamicNews));
    } catch {
      return res.status(200).send(buildNewsRssXml([]));
    }
  });

  // IndexNow ownership verification file for instant indexing pings (Bing/Yandex/Naver/etc.)
  app.get(`/${INDEXNOW_KEY}.txt`, (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.status(200).send(INDEXNOW_KEY);
  });

  // Serve standalone ClipSave manifest.json so browsers never show TwingHisabi's PWA splash screen or logo
  app.get('/manifest.json', (req, res, next) => {
    if (isSaveDownloaderRequestHost(getCleanHost(req))) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      return res.status(200).send(JSON.stringify(buildClipSaveManifest()));
    }
    return next();
  });

  // Self-unregistering service worker on ClipSave host to wipe any stale TwingHisabi caches/splash screens
  app.get('/service-worker.js', (req, res, next) => {
    if (isSaveDownloaderRequestHost(getCleanHost(req))) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).send(`
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.claim())
  );
});
`);
    }
    return next();
  });

  // Serve strictly ClipSave's own icons on clipsave.twinghisabi.site for every standard icon path
  // (prevents Google Search or browsers from ever showing TwingHisabi's logo on ClipSave)
  app.get(
    [
      '/favicon.ico',
      '/apple-touch-icon.png',
      '/icon-192.png',
      '/icon-512.png',
      '/pwa-192x192.png',
      '/pwa-512x512.png',
      '/icon.svg',
    ],
    (req, res, next) => {
      if (isSaveDownloaderRequestHost(getCleanHost(req))) {
        let iconFile = 'twingsave-icon-192.png';
        if (req.path === '/favicon.ico') {
          iconFile = 'twingsave-favicon.ico';
        } else if (req.path.includes('512')) {
          iconFile = 'twingsave-icon-512.png';
        }
        const candidateProd = path.join(process.cwd(), 'dist', iconFile);
        const candidatePub = path.join(process.cwd(), 'public', iconFile);
        const fullPath = fs.existsSync(candidateProd) ? candidateProd : candidatePub;
        if (fs.existsSync(fullPath)) {
          res.setHeader('Cache-Control', 'public, max-age=86400');
          return res.status(200).sendFile(fullPath);
        }
      }
      return next();
    }
  );

  app.get(['/ads.txt', '/app-ads.txt'], async (req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'all');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');

    if (req.path === '/ads.txt' || isSaveDownloaderRequestHost(getCleanHost(req))) {
      return res.status(200).send('# Managed third-party display advertising network — no Google AdSense\n');
    }

    const now = Date.now();
    if (now - cachedAdsTxtAt < 5 * 60 * 1000 && cachedAdsTxtAt > 0) {
      return res.status(200).send(cachedAppAdsTxtBody);
    }

    try {
      const adSettings = await Promise.race([
        getSystemConfig<any>('system_ad_settings'),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      if (adSettings) {
        const admobSource = String(adSettings?.admobAppId || adSettings?.admobBannerUnitId || '').trim();
        const admobMatch = admobSource.match(/^ca-app-pub-(\d{10,20})/i);
        const admobNum = admobMatch ? admobMatch[1] : '';
        cachedAppAdsTxtBody = admobNum
          ? `google.com, pub-${admobNum}, DIRECT, f08c47fec0942fa0\n`
          : '# Managed third-party display advertising network — no Google AdSense\n';
        cachedAdsTxtAt = now;
      }
    } catch {
      // Serve default neutral comment
    }
    return res.status(200).send(cachedAppAdsTxtBody);
  });

  // Baseline security headers (safe for iframes; no X-Frame-Options)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    if (req.secure || proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Middleware
  app.use(wildcardCors);
  app.use(dynamicSubdomainMiddleware);
  app.use(cors());
  app.use(blockTvBrowserMiddleware);
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // Initialize Firebase Firestore and background services
  initializeFirebaseDatabase()
    .then(() => {
      ensureCategorySandboxAccounts().catch((err) =>
        console.warn('⚠️ Category sandbox auto-seed warning:', err?.message || err)
      );
    })
    .catch((err) => console.error('⚠️ Firestore bootstrap warning:', err))
    .finally(() => {
      SubscriptionEngine.start();
      startAiNewsScheduler();
      startAiAppsScheduler();
      startLyricsAutoDiscovery();
      // Rolling 3-month visitor analytics retention cleanup (drops oldest month automatically)
      setTimeout(() => {
        cleanupOldVisitorData().catch((err) =>
          console.warn('⚠️ Initial visitor cleanup warning:', err?.message || err)
        );
      }, 15000).unref?.();
      setInterval(() => {
        cleanupOldVisitorData().catch((err) =>
          console.warn('⚠️ Scheduled visitor cleanup warning:', err?.message || err)
        );
      }, 6 * 60 * 60 * 1000).unref?.();
    });

  // Real-time Server-Sent Events (SSE) endpoint (Strictly authenticated)
  app.get('/api/events', (req, res) => {
    const authHeader = (req.headers.authorization as string) || '';
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = ((req.query.token as string) || bearerToken || '').trim();

    if (!token) {
      return res.status(401).json({ error: 'অননুমোদিত অ্যাক্সেস' });
    }

    const decoded = verifyToken(token);
    if (!decoded || !decoded.userId) {
      return res.status(401).json({ error: 'অবৈধ বা মেয়াদোত্তীর্ণ সেশন' });
    }

    const isSuper = isUserSuperAdmin(decoded);
    const userId = isSuper ? decoded.userId : (getEffectiveTenantUserId(decoded) || decoded.userId);
    const role = isSuper ? 'super_admin' : (decoded.role || 'user');

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const clientId = `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    realtimeEvents.addClient(clientId, userId, res, role);
    res.write(`event: connected\ndata: ${JSON.stringify({ status: 'connected', userId, role })}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      realtimeEvents.removeClient(clientId);
    });
  });

  // API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/transactions', transactionRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/store', storeRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/support', supportRoutes);
  app.use('/api/subscription', subscriptionRoutes);
  app.use('/api/sms', smsRoutes);
  app.use('/api/media', mediaRoutes);
  app.use('/api/field-officers', fieldOfficerRoutes);
  app.use('/api/downloader', downloaderRoutes);
  app.use('/api/analytics', visitorRoutes);
  app.use('/api/apps', appsRoutes);
  app.use('/api/news', newsRoutes);
  app.use('/api/lyrics', lyricsRoutes);

  // Health Check
  app.get('/api/health', async (_req, res) => {
    const health = await checkFirestoreHealth();
    res.json({
      status: health.connected ? 'ok' : 'degraded',
      database: 'Firebase Firestore',
      projectId: firebaseProjectId,
      databaseId: firestoreDatabaseId,
      connected: health.connected,
      latencyMs: health.latencyMs,
      error: health.error,
      timestamp: Date.now(),
    });
  });

  // Vite integration for dev and static serving for prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    // Intercept HTML requests on ClipSave host or downloader/apps paths before Vite SPA fallback
    app.use(async (req, res, next) => {
      const accept = String(req.headers.accept || '');
      const isHtmlNav = req.method === 'GET' && !req.path.startsWith('/api/') && accept.includes('text/html');
      const isClipSaveReq = isSaveDownloaderRequestHost(getCleanHost(req)) || isSaveDownloaderPath(req.path);
      if (isHtmlNav && isClipSaveReq) {
        try {
          const slugMatch = /^\/apps\/([^/]+)\/?$/i.exec(req.path);
          const newsMatch = /^\/news\/([^/]+)\/?$/i.exec(req.path);
          const lyricMatch = /^\/lyrics\/([^/]+)\/?$/i.exec(req.path);
          const [appDetail, newsDetail, lyricDetail] = await Promise.all([
            slugMatch ? findPublishedAppBySlug(decodeURIComponent(slugMatch[1])) : Promise.resolve(null),
            newsMatch ? findPublishedNewsBySlug(decodeURIComponent(newsMatch[1])) : Promise.resolve(null),
            lyricMatch ? findPublishedLyricBySlug(decodeURIComponent(lyricMatch[1])) : Promise.resolve(null),
          ]);
          const rawHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf-8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          const clean = transformHtmlForSaveSubdomain(
            transformed,
            req.path,
            getCleanHost(req),
            appDetail,
            newsDetail,
            lyricDetail
          );
          return res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(clean);
        } catch (err) {
          return next(err);
        }
      }
      if (isHtmlNav && req.path === '/' && !isSaveDownloaderRequestHost(getCleanHost(req))) {
        try {
          const [latestNews, topApps, topLyrics] = await Promise.all([
            getCachedPublishedNewsForSeo().catch(() => []),
            getCachedPublishedAppsForSeo().catch(() => []),
            getCachedLyricsList().catch(() => []),
          ]);
          const rawHtml = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf-8');
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
          const enriched = injectHomepageLiveSeo(transformed, getCleanHost(req), latestNews, topApps, topLyrics);
          return res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(enriched);
        } catch (err) {
          return next(err);
        }
      }
      return next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    const cachedProdHtml = fs.existsSync(path.join(distPath, 'index.html'))
      ? fs.readFileSync(path.join(distPath, 'index.html'), 'utf-8')
      : '';
    app.use(express.static(distPath, { index: false }));
    app.get('*', async (req, res) => {
      const isClipSaveReq = isSaveDownloaderRequestHost(getCleanHost(req)) || isSaveDownloaderPath(req.path);
      if (isClipSaveReq && cachedProdHtml) {
        const slugMatch = /^\/apps\/([^/]+)\/?$/i.exec(req.path);
        const newsMatch = /^\/news\/([^/]+)\/?$/i.exec(req.path);
        const lyricMatch = /^\/lyrics\/([^/]+)\/?$/i.exec(req.path);
        const [appDetail, newsDetail, lyricDetail] = await Promise.all([
          slugMatch ? findPublishedAppBySlug(decodeURIComponent(slugMatch[1])).catch(() => null) : Promise.resolve(null),
          newsMatch ? findPublishedNewsBySlug(decodeURIComponent(newsMatch[1])).catch(() => null) : Promise.resolve(null),
          lyricMatch ? findPublishedLyricBySlug(decodeURIComponent(lyricMatch[1])).catch(() => null) : Promise.resolve(null),
        ]);
        const clean = transformHtmlForSaveSubdomain(
          cachedProdHtml,
          req.path,
          getCleanHost(req),
          appDetail,
          newsDetail,
          lyricDetail
        );
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('X-Robots-Tag', 'index, follow');
        return res.status(200).send(clean);
      }
      if (req.path === '/' && cachedProdHtml) {
        const [latestNews, topApps, topLyrics] = await Promise.all([
          getCachedPublishedNewsForSeo().catch(() => []),
          getCachedPublishedAppsForSeo().catch(() => []),
          getCachedLyricsList().catch(() => []),
        ]);
        const enriched = injectHomepageLiveSeo(cachedProdHtml, getCleanHost(req), latestNews, topApps, topLyrics);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.setHeader('X-Robots-Tag', 'index, follow');
        return res.status(200).send(enriched);
      }
      return res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 TwingHisabi Server running on http://localhost:${PORT} (Firebase Firestore: ${firebaseProjectId}/${firestoreDatabaseId})`);
  });
}

startServer();
