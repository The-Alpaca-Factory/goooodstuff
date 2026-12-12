import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { captureException, startErrorTracking } from './services/analytics';
import { startBootListingFetch } from './services/listingQuery';
import { pruneExpiredGuestHandoff } from './utils/guestHandoff';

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

pruneExpiredGuestHandoff();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// After the first render, so the SDK never delays it. Dev only; production waits for consent.
window.addEventListener('load', () => setTimeout(startErrorTracking, 0), {
  once: true,
});
window.addEventListener('error', (e) => captureException(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) =>
  captureException(e.reason),
);
