import express, { Request, Response } from 'express';
import { extractVisitorIp, recordPageVisit } from '../services/visitorAnalyticsService';

const router = express.Router();

// Lightweight per-IP rate limiter (max 30 beacons / minute)
const visitRateMap = new Map<string, number[]>();
const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = 30;

setInterval(() => {
  const cutoff = Date.now() - WINDOW_MS;
  for (const [key, list] of visitRateMap.entries()) {
    const fresh = list.filter((t) => t > cutoff);
    if (fresh.length === 0) visitRateMap.delete(key);
    else visitRateMap.set(key, fresh);
  }
}, 5 * 60 * 1000).unref?.();

function allowBeacon(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const fresh = (visitRateMap.get(ip) || []).filter((t) => t > cutoff);
  if (fresh.length >= MAX_PER_WINDOW) {
    visitRateMap.set(ip, fresh);
    return false;
  }
  fresh.push(now);
  visitRateMap.set(ip, fresh);
  return true;
}

/**
 * POST /api/analytics/visit
 * Public lightweight page-visit beacon for TwingHisabi and TwingSave.
 */
router.post('/visit', async (req: Request, res: Response) => {
  try {
    const ip = extractVisitorIp(req);
    if (!allowBeacon(ip)) {
      return res.status(204).end();
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    await recordPageVisit(req, {
      app: body.app,
      path: body.path,
      visitorId: body.visitorId,
    });
    return res.status(200).json({ ok: true });
  } catch (err: any) {
    // Never fail loudly on analytics beacons
    console.warn('⚠️ Visitor beacon warning:', err?.message || err);
    return res.status(200).json({ ok: false });
  }
});

export default router;
