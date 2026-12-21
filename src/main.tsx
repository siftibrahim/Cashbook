import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {ErrorBoundary} from './components/ErrorBoundary';
import './index.css';
import { isSaveDownloaderRuntime } from './utils/saveSubdomain';
import { trackPageVisit } from './utils/visitorTracker';

const isSaveMode = isSaveDownloaderRuntime();
// Record daily visit asynchronously (never blocks initial render)
trackPageVisit(isSaveMode ? 'twingsave' : 'twinghisabi');

function dismissInstantLoader() {
  try {
    if (typeof (window as any).__TWING_LOADER_DONE__ === 'function') {
      (window as any).__TWING_LOADER_DONE__();
    } else {
      const instantLoader = document.getElementById('app-instant-loader');
      if (instantLoader) {
        instantLoader.style.opacity = '0';
        instantLoader.style.pointerEvents = 'none';
        setTimeout(() => {
          try {
            instantLoader.remove();
          } catch {}
        }, 300);
      }
    }
  } catch {}
}

const rootElement = document.getElementById('root');

if (rootElement && isSaveMode) {
  if (typeof window !== 'undefined') {
    try {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          for (const reg of regs) reg.unregister();
        }).catch(() => {});
      }
      if ('caches' in window) {
        caches.keys().then((keys) => {
          for (const key of keys) {
            if (key.toLowerCase().includes('twing')) caches.delete(key);
          }
        }).catch(() => {});
      }
    } catch {}
  }
  import('./components/downloader/TwingSaveApp').then(({ TwingSaveApp }) => {
    createRoot(rootElement).render(
      <StrictMode>
        <ErrorBoundary>
          <TwingSaveApp />
        </ErrorBoundary>
      </StrictMode>
    );
    dismissInstantLoader();
  });
} else if (rootElement) {
  Promise.all([
    import('./App.tsx'),
    import('./utils/tvNavigation'),
  ]).then(([{ default: App }, { initTvRemoteNavigation, isSmartTv }]) => {
    // Initialize Smart TV Remote & Keyboard Spatial Navigation
    try {
      initTvRemoteNavigation();
    } catch (e) {
      console.debug('TV Navigation init note:', e);
    }

    // Progressive Web App (PWA) Service Worker Management
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      let isIframe = false;
      try {
        isIframe = window.self !== window.top;
      } catch {
        isIframe = true;
      }

      const isDevHost =
        window.location.hostname.includes('localhost') ||
        window.location.hostname.includes('.run.app') ||
        window.location.port === '3000';

      const isTv = isSmartTv();

      if (isIframe || isDevHost || isTv) {
        navigator.serviceWorker.getRegistrations().then((registrations) => {
          for (const reg of registrations) {
            reg.unregister();
          }
        }).catch(() => {});
      } else {
        window.addEventListener('load', () => {
          navigator.serviceWorker
            .register('/service-worker.js', { scope: '/' })
            .then((reg) => {
              console.log('✅ TWING Hisabi PWA ServiceWorker active with scope:', reg.scope);
            })
            .catch((err) => {
              console.warn('ServiceWorker registration notice:', err);
            });
        });
      }
    }

    createRoot(rootElement).render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>
    );
    dismissInstantLoader();
  });
}
