import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import App from './App';
import { queryClient } from './lib/queryClient';
import './index.css';
import { captureException, startErrorTracking } from './services/analytics';
import { startBootListingFetch } from './services/listingQuery';
import { pruneExpiredCheckout } from './checkout/checkout';
import { startInstallCapture } from './pwa/installState';

const RELOAD_FLAG = 'goooodstuff_chunk_reload';
const RELOAD_COOLDOWN_MS = 60_000;

// A deploy removes old hashed chunks, so a stale tab fails to load a lazy page; reload once to get the new build
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem(RELOAD_FLAG) ?? 0);
  if (Date.now() - last < RELOAD_COOLDOWN_MS) return;
  sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
  window.location.reload();
});

if (
  startBootListingFetch(window.location.pathname, import.meta.env.BASE_URL, {
    url:
      (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '',
    anonKey:
      (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ??
      '',
  })
) {
  void import('./pages/ListingDetailPage');
}

pruneExpiredCheckout();
startInstallCapture();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);

// After the first render, so the SDK never delays it. Dev only; production waits for consent.
window.addEventListener('load', () => setTimeout(startErrorTracking, 0), {
  once: true,
});
// Production builds only (PR previews too); the dev server never registers one.
// Late on purpose: the precache download must not compete with the first paint and the LCP photo.
if (import.meta.env.PROD) {
  window.addEventListener(
    'load',
    () => {
      setTimeout(() => {
        void import('./pwa/serviceWorker').then((m) =>
          m.registerServiceWorker(),
        );
      }, 4000);
    },
    { once: true },
  );
}
window.addEventListener('error', (e) => captureException(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) =>
  captureException(e.reason),
);
