import { connectivity } from './connectivity';
import { onSupabaseLoaded } from './supabase';

// Calls back each time the client may load, or the server may answer, now. No timer: a failure waits for the next one.
export function onRecoverySignal(fn: () => void): () => void {
  const onReturn = () => {
    if (document.visibilityState === 'visible') fn();
  };
  window.addEventListener('online', fn);
  document.addEventListener('visibilitychange', onReturn);
  const offReconnect = connectivity.onReconnect(fn);
  // A query can load the client first
  const offLoaded = onSupabaseLoaded(fn);
  return () => {
    window.removeEventListener('online', fn);
    document.removeEventListener('visibilitychange', onReturn);
    offReconnect();
    offLoaded();
  };
}
