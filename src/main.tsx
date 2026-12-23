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
import { captureNotificationOpen } from './pwa/notificationOpen';
import { reloadOnce } from './pwa/reload';
import { connectivity } from './lib/connectivity';
import { prepareLanguage } from './i18n/boot';

// A deploy removes old hashed chunks, so a stale tab fails to load a lazy page; reload once to get the new build
// A chunk that fails offline is not a stale deploy; the offline screen reloads once the phone is back
window.addEventListener('vite:preloadError', () => {
  if (!navigator.onLine || !connectivity.getSnapshot().online) return;
  reloadOnce();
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

captureNotificationOpen();
pruneExpiredCheckout();
startInstallCapture();

const render = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
// English renders at once. Thai waits for its messages, so a Thai reader sees no English first.
const language = prepareLanguage();
if (language) void language.then(render);
else render();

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
        void import('./pwa/updates').then((m) => m.startUpdateDetection());
      }, 4000);
    },
    { once: true },
  );
}
window.addEventListener('error', (e) => captureException(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) =>
  captureException(e.reason),
);
