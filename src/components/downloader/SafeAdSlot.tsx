import React, { useEffect, useMemo, useRef, useState } from 'react';

export type AdSlotKey = 'top' | 'result' | 'native' | 'wide' | 'bottom';

interface SafeAdSlotProps {
  slotKey: AdSlotKey;
  htmlSnippet?: string;
  slotLabel: string;
  minHeight?: number;
  maxWidth?: number;
  className?: string;
  eager?: boolean;
  isStandalone?: boolean;
  renderMode?: 'iframe' | 'inline-native';
  useUrlFrameOpaque?: boolean;
  frameBaseUrl?: string;
}

/**
 * Safely renders Adsterra / display banner units with automatic collapse-on-empty:
 * - While loading or when blocked / no-fill / 403, the slot stays COMPLETELY collapsed (0px, no white box, no label).
 * - Only expands smoothly once a real visible ad (banner, native card, or video/animated creative) renders.
 * - On the standalone save.twinghisabi.site subdomain (zero accounting auth/cookies), uses:
 *   - `inline-native` DOM script mounting for Adsterra Native Banner (so /21/ scripts see the real top-level page).
 *   - `/api/downloader/ad-frame?slot=...` inside a sandboxed iframe (with allow-same-origin, NO allow-top-navigation)
 *     for `atOptions` banners so each unit gets a real origin, real Referer, and isolated `window.atOptions`.
 * - On the main accounting domain preview (/save), keeps strict opaque sandboxing without allow-same-origin.
 */
export const SafeAdSlot: React.FC<SafeAdSlotProps> = ({
  slotKey,
  htmlSnippet = '',
  slotLabel,
  minHeight = 90,
  maxWidth = 728,
  className = '',
  eager = false,
  isStandalone = false,
  renderMode = 'iframe',
  useUrlFrameOpaque = false,
  frameBaseUrl = '',
}) => {
  const trimmed = String(htmlSnippet || '').trim();
  const [adReady, setAdReady] = useState(false);
  const [adHeight, setAdHeight] = useState<number>(minHeight);
  const nativeContainerRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const effectiveFrameBaseUrl = useMemo(() => {
    if (frameBaseUrl) return frameBaseUrl.replace(/\/+$/, '');
    if (typeof window === 'undefined') return '';
    const h = window.location.hostname.toLowerCase();
    if (h === 'twinghisabi.site' || h === 'www.twinghisabi.site') {
      return 'https://clipsave.twinghisabi.site';
    }
    return '';
  }, [frameBaseUrl]);

  const useCrossOriginAdHost = Boolean(effectiveFrameBaseUrl);
  const useInlineNative = !useCrossOriginAdHost && isStandalone && renderMode === 'inline-native';
  const useSameOriginFrame = !useCrossOriginAdHost && !useInlineNative;
  const useOpaqueUrlFrame = !useCrossOriginAdHost && !isStandalone && !useInlineNative && !useSameOriginFrame && useUrlFrameOpaque;
  const frameSrc = `${effectiveFrameBaseUrl}/api/downloader/ad-frame?slot=${encodeURIComponent(slotKey)}`;

  // Listen for live visibility & height messages from /api/downloader/ad-frame
  useEffect(() => {
    if (!trimmed || useInlineNative) return;
    const expectedOrigin = effectiveFrameBaseUrl;
    const handleMessage = (event: MessageEvent) => {
      if (expectedOrigin && event.origin !== expectedOrigin) return;
      const data = event.data;
      if (!data || data.type !== 'twingsave-ad-state' || data.slot !== slotKey) return;
      if (iframeRef.current?.contentWindow && event.source !== iframeRef.current.contentWindow) return;
      if (data.ready && typeof data.height === 'number' && data.height >= 36) {
        setAdReady(true);
        setAdHeight(Math.min(Math.max(Math.ceil(data.height), minHeight), 640));
      } else {
        setAdReady(false);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [trimmed, useInlineNative, slotKey, minHeight, effectiveFrameBaseUrl]);

  // Mount Adsterra Native Banner directly on standalone save.twinghisabi.site (zero auth/cookies)
  // and reveal the wrapper card ONLY once visible ad content appears.
  useEffect(() => {
    if (!trimmed || !useInlineNative) return;
    const host = nativeContainerRef.current;
    if (!host) return;

    host.innerHTML = '';
    setAdReady(false);

    try {
      const parsed = new DOMParser().parseFromString(trimmed, 'text/html');
      const nodes = Array.from(parsed.body.childNodes);
      const pendingScripts: HTMLScriptElement[] = [];

      // CRITICAL: Mount target <div id="container-..."> elements FIRST so cached/fast
      // Adsterra /21/ Native scripts always find their container immediately.
      for (const node of nodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const el = node as Element;
        const tag = el.tagName.toUpperCase();

        if (tag === 'DIV') {
          const safeDiv = document.createElement('div');
          const idAttr = el.getAttribute('id') || '';
          if (/^[\w-]+$/.test(idAttr)) safeDiv.id = idAttr;
          safeDiv.style.width = '100%';
          host.appendChild(safeDiv);
        } else if (tag === 'SCRIPT') {
          const src = (el.getAttribute('src') || '').trim();
          if (src && /^https:\/\//i.test(src)) {
            const s = document.createElement('script');
            s.src = src;
            s.async = el.hasAttribute('async') || true;
            if (el.getAttribute('data-cfasync')) {
              s.setAttribute('data-cfasync', el.getAttribute('data-cfasync')!);
            }
            if (el.getAttribute('fetchpriority')) {
              s.setAttribute('fetchpriority', el.getAttribute('fetchpriority')!);
            }
            pendingScripts.push(s);
          }
        }
      }

      for (const scriptEl of pendingScripts) {
        host.appendChild(scriptEl);
      }
    } catch {
      return;
    }

    const checkFilled = () => {
      if (!host) return;
      // Also catches Shadow DOM or container-level rendering where container expands directly
      if (host.scrollHeight >= 52) {
        setAdReady(true);
        return;
      }
      const items = host.querySelectorAll('a, img, iframe, video, div');
      let found = false;
      for (let i = 0; i < items.length; i++) {
        const el = items[i] as HTMLElement;
        const rect = el.getBoundingClientRect();
        if (el.tagName === 'IFRAME' && rect.height >= 40 && rect.width >= 100) {
          found = true;
          break;
        }
        if (el.tagName === 'IMG' && (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth >= 40 && rect.height >= 36) {
          found = true;
          break;
        }
        if (/^container-/.test(el.id || '') && (rect.height >= 40 || el.scrollHeight >= 40)) {
          found = true;
          break;
        }
        if ((el.tagName === 'DIV' || el.tagName === 'A') && !/^container-/.test(el.id || '') && (el.textContent || '').trim().length > 4 && rect.height >= 40 && rect.width >= 100) {
          found = true;
          break;
        }
      }
      if (found) {
        setAdReady(true);
      }
    };

    const observer = new MutationObserver(() => {
      window.setTimeout(checkFilled, 120);
    });
    observer.observe(host, { childList: true, subtree: true, attributes: true });

    let checks = 0;
    const timer = window.setInterval(() => {
      checkFilled();
      checks += 1;
      if (checks >= 40) window.clearInterval(timer);
    }, 400);

    return () => {
      observer.disconnect();
      window.clearInterval(timer);
      host.innerHTML = '';
    };
  }, [trimmed, useInlineNative]);

  // Fallback opaque srcDoc ONLY for main accounting domain preview (/save)
  const previewSrcDoc = useMemo(() => {
    if (!trimmed || useInlineNative || useSameOriginFrame) return '';
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <base target="_blank" rel="noopener noreferrer" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      background: transparent;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      font-family: system-ui, -apple-system, sans-serif;
    }
    img, iframe, ins { max-width: 100% !important; }
  </style>
</head>
<body>${trimmed}</body>
</html>`;
  }, [trimmed, useInlineNative, useSameOriginFrame]);

  if (!trimmed) {
    return null;
  }

  return (
    <div
      translate="no"
      className={`notranslate w-full flex flex-col items-center transition-all duration-300 ${
        adReady ? className : 'm-0 p-0 h-0 overflow-hidden opacity-0 pointer-events-none'
      }`}
      aria-hidden={!adReady}
    >
      {adReady && (
        <div
          className="w-full px-1 pb-1 flex items-center justify-center"
          style={{ maxWidth: `${maxWidth}px` }}
        >
          <span className="text-[10px] font-medium tracking-[0.08em] uppercase text-slate-400/90 select-none">
            {slotLabel === 'Advertisement' ? 'Sponsored' : slotLabel}
          </span>
        </div>
      )}
      <div
        className={`w-full rounded-xl overflow-hidden transition-all duration-300 ${
          adReady ? 'bg-slate-50/70 border border-slate-200/60' : 'border-0 bg-transparent'
        }`}
        style={{ maxWidth: `${maxWidth}px` }}
      >
        {useInlineNative ? (
          <div
            ref={nativeContainerRef}
            className="w-full min-h-[1px] p-1.5"
          />
        ) : useCrossOriginAdHost || useSameOriginFrame ? (
          <div className={adReady ? 'p-1 flex items-center justify-center' : ''}>
            <iframe
              ref={iframeRef}
              title={`Sponsored ${slotLabel}`}
              src={frameSrc}
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
              referrerPolicy="strict-origin-when-cross-origin"
              loading={eager ? 'eager' : 'lazy'}
              style={{ width: '100%', height: `${adReady ? adHeight : minHeight}px`, border: '0', display: 'block' }}
            />
          </div>
        ) : useOpaqueUrlFrame ? (
          <div className={adReady ? 'p-1 flex items-center justify-center' : ''}>
            <iframe
              ref={iframeRef}
              title={`Sponsored ${slotLabel}`}
              src={frameSrc}
              sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
              referrerPolicy="strict-origin-when-cross-origin"
              loading={eager ? 'eager' : 'lazy'}
              style={{ width: '100%', height: `${adReady ? adHeight : minHeight}px`, border: '0', display: 'block' }}
            />
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            title={`Sponsored ${slotLabel}`}
            srcDoc={previewSrcDoc}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            referrerPolicy="strict-origin-when-cross-origin"
            loading={eager ? 'eager' : 'lazy'}
            style={{ width: '100%', height: `${minHeight}px`, border: '0', display: 'block' }}
          />
        )}
      </div>
    </div>
  );
};
