import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { getSupabase } from './lib/supabase';

const RELOAD_FLAG = 'goooodstuff_chunk_reload';
const RELOAD_COOLDOWN_MS = 60_000;

// A deploy removes old hashed chunks, so a stale tab fails to load a lazy page; reload once to get the new build
window.addEventListener('vite:preloadError', () => {
  const last = Number(sessionStorage.getItem(RELOAD_FLAG) ?? 0);
  if (Date.now() - last < RELOAD_COOLDOWN_MS) return;
  sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
  window.location.reload();
});

// supabase-js reads sign-in tokens from the URL when it starts, so it must load before the router can rewrite the URL
const isAuthCallback = /[?&#](code|access_token|error)=/.test(
  window.location.search + window.location.hash,
);

void (isAuthCallback ? getSupabase() : Promise.resolve()).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
