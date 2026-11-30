import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { initializeDatabaseSchema, getDbPool, inMemoryStore } from './server/db';
import authRoutes from './server/routes/authRoutes';
import customerRoutes from './server/routes/customerRoutes';
import transactionRoutes from './server/routes/transactionRoutes';
import expenseRoutes from './server/routes/expenseRoutes';
import storeRoutes from './server/routes/storeRoutes';
import subscriptionRoutes from './server/routes/subscriptionRoutes';
import supportRoutes from './server/routes/supportRoutes';
import notificationRoutes from './server/routes/notificationRoutes';
import adminRoutes from './server/routes/adminRoutes';
import smsRoutes from './server/routes/smsRoutes';
import productRoutes from './server/routes/productRoutes';
import mediaRoutes from './server/routes/mediaRoutes';
import googleDriveRoutes from './server/routes/googleDriveRoutes';
import { initGoogleDriveSync } from './server/services/googleDriveService';
import { migrateDataToPostgres } from './server/migration';
import { requireSuperAdmin } from './server/authMiddleware';
import { SubscriptionEngine } from './server/services/subscriptionEngine';
import { wildcardCors, dynamicSubdomainMiddleware } from './server/middleware/subdomainMiddleware';

// Ensure process.env.PORT is not set to 8080 (which is reserved by Nginx reverse proxy)
if (process.env.PORT === '8080') {
  process.env.PORT = '3000';
}

dotenv.config();

// Re-check after dotenv
if (process.env.PORT === '8080') {
  process.env.PORT = '3000';
}

async function startServer() {
  const app = express();

  let PORT = 3000;
  const args = process.argv.slice(2);
  const portArgIdx = args.findIndex((arg) => arg === '--port' || arg === '-p');
  if (portArgIdx !== -1 && args[portArgIdx + 1]) {
    PORT = parseInt(args[portArgIdx + 1], 10);
  } else if (process.env.DEFAULT_APP_PORT && process.env.DEFAULT_APP_PORT !== '8080') {
    PORT = parseInt(process.env.DEFAULT_APP_PORT, 10);
  } else if (process.env.APP_PORT) {
    PORT = parseInt(process.env.APP_PORT, 10);
  } else if (process.env.PORT && process.env.PORT !== '8080') {
    PORT = parseInt(process.env.PORT, 10);
  } else {
    PORT = 3000;
  }

  // Trust reverse proxy (Render.com, Cloudflare, Nginx) for accurate Host, IP, and Protocol detection
  app.set('trust proxy', true);

  // Security Headers Middleware
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Dynamic Wildcard CORS & Base Middleware
  app.use(wildcardCors);
  app.use(dynamicSubdomainMiddleware);
  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));
  app.use(express.static(path.join(process.cwd(), 'public')));

  // Request logger for API calls
  app.use('/api', (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      console.log(`[API] ${req.method} ${req.originalUrl} - ${res.statusCode} (${duration}ms)`);
    });
    next();
  });

  // Health Check
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'Twing Hisabi Backend API',
      database: 'Google Drive & Cloud DB',
      timestamp: new Date().toISOString(),
    });
  });

  // Dynamic Google AdSense ads.txt endpoint
  app.get('/ads.txt', async (_req, res) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    try {
      let adSettings: any = null;
      const pool = getDbPool();
      if (pool) {
        const result = await pool.query("SELECT data FROM system_config WHERE id = 'system_ad_settings' LIMIT 1").catch(() => null);
        if (result && result.rows.length > 0 && result.rows[0].data) {
          adSettings = typeof result.rows[0].data === 'string' ? JSON.parse(result.rows[0].data) : result.rows[0].data;
        }
      }
      if (!adSettings && inMemoryStore.system_config?.['system_ad_settings']) {
        adSettings = inMemoryStore.system_config['system_ad_settings'];
      }

      const rawPubId = String(adSettings?.adsensePublisherId || adSettings?.admobAppId || '').trim();
      const pubMatch = rawPubId.match(/pub-(\d{10,20})/);
      if (pubMatch) {
        return res.send(`google.com, pub-${pubMatch[1]}, DIRECT, f08c47fec0942fa0\n`);
      }

      return res.send('# Google AdSense Publisher ID not configured yet. Add ca-pub-XXXXXXXXXXXXXXXX in Super Admin -> Ads Management.\n');
    } catch {
      return res.send('# ads.txt temporarily unavailable\n');
    }
  });

  // Mount API Endpoints
  app.use('/api/auth', authRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/transactions', transactionRoutes);
  app.use('/api/expenses', expenseRoutes);
  app.use('/api/store', storeRoutes);
  app.use('/api/subscription', subscriptionRoutes);
  app.use('/api/support', supportRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/sms', smsRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/media', mediaRoutes);
  app.use('/api/admin/google-drive', googleDriveRoutes);

  // Manual / Batch Migration Trigger
  app.post('/api/admin/migrate-from-backup', requireSuperAdmin, async (req, res) => {
    try {
      const data = req.body;
      const result = await migrateDataToPostgres(data);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // SEO: Sitemap.xml & Robots.txt
  app.get('/sitemap.xml', (req, res) => {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const rawHost = req.headers.host || 'twinghisabi.site';
    const isLocalOrDev = rawHost.includes('localhost') || rawHost.includes('.run.app') || rawHost.includes('127.0.0.1');
    const baseUrl = isLocalOrDev ? `${protocol}://${rawHost}` : 'https://twinghisabi.site';
    const today = new Date().toISOString().split('T')[0];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
  </url>
  <url>
    <loc>${baseUrl}/login</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
  <url>
    <loc>${baseUrl}/register</loc>
    <lastmod>${today}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>
</urlset>`;

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  app.get('/robots.txt', (req, res) => {
    const protocol = req.headers['x-forwarded-proto'] || req.protocol || 'https';
    const rawHost = req.headers.host || 'twinghisabi.site';
    const isLocalOrDev = rawHost.includes('localhost') || rawHost.includes('.run.app') || rawHost.includes('127.0.0.1');
    const baseUrl = isLocalOrDev ? `${protocol}://${rawHost}` : 'https://twinghisabi.site';

    const txt = `User-agent: Googlebot
Allow: /
Disallow: /api/
Disallow: /admin/

User-agent: Mediapartners-Google
Allow: /

User-agent: *
Allow: /
Disallow: /api/
Disallow: /admin/

Sitemap: ${baseUrl}/sitemap.xml
`;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(txt);
  });

  // Global API 404 handler for API routes
  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `API route ${req.method} ${req.originalUrl} not found` });
  });

  // Vite middleware for frontend in development, static files in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));

    app.get('*', (_req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      res.sendFile(indexPath);
    });
  }

  // Start listening immediately on all interfaces (dual-stack IPv4 & IPv6)
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    initializeDatabaseSchema()
      .then(() => {
        SubscriptionEngine.start();
        initGoogleDriveSync();
      })
      .catch((err) => {
        console.error('⚠️ DB Initialization warning:', err);
        SubscriptionEngine.start();
        initGoogleDriveSync();
      });
  });
}

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

startServer().catch((err) => {
  console.error('❌ Failed to start server:', err);
});
