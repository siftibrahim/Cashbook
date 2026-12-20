export type TrackedApp = 'twinghisabi' | 'twingsave';

const VISITOR_ID_KEY = 'tw_anon_vid_v1';
const DEDUP_WINDOW_MS = 10_000;
const lastSentMap = new Map<string, number>();

function getOrCreateAnonymousVisitorId(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return '';
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
    const nextId = `v_${randomPart}`.slice(0, 40);
    window.localStorage.setItem(VISITOR_ID_KEY, nextId);
    return nextId;
  } catch {
    return '';
  }
}

export function trackPageVisit(app: TrackedApp, customPath?: string): void {
  try {
    if (typeof window === 'undefined') return;
    const rawPath = customPath || window.location.pathname || '/';
    const cleanPath = rawPath.split('?')[0].split('#')[0].slice(0, 120) || '/';
    const dedupKey = `${app}|${cleanPath}`;
    const now = Date.now();
    const last = lastSentMap.get(dedupKey) || 0;
    if (now - last < DEDUP_WINDOW_MS) return;
    lastSentMap.set(dedupKey, now);

    const payload = JSON.stringify({
      app,
      path: cleanPath,
      visitorId: getOrCreateAnonymousVisitorId(),
    });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      const queued = navigator.sendBeacon('/api/analytics/visit', blob);
      if (queued) return;
    }

    fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Silent: analytics must never disrupt app usage
  }
}
