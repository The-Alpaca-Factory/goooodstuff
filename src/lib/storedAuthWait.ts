import { storageWorks } from './staleAuthAnswers';
import { authStorageKey, readStoredAuthUserId } from './storedAuthUser';

export const STORAGE_SYNC_WAIT_MS = 500;

// Another tab's auth message can arrive before this tab's storage holds the new session.
// Null when there is nothing to wait for; else calls `done` once storage names the User, or at the limit, and returns the cancel.
// After the limit it keeps watching and calls `late` when storage names the User.
export function waitForStoredAuthUser(
  userId: string,
  done: () => void,
  late?: () => void,
): (() => void) | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  if (!authStorageKey(url ?? '')) return null;
  const stored = readStoredAuthUserId();
  if (stored === userId || (stored === null && !storageWorks())) return null;
  let limitPassed = false;
  const cancel = () => {
    clearTimeout(timer);
    window.removeEventListener('storage', onStorage);
  };
  const onStorage = () => {
    if (readStoredAuthUserId() !== userId) return;
    cancel();
    if (limitPassed) late?.();
    else done();
  };
  const timer = setTimeout(() => {
    limitPassed = true;
    done();
  }, STORAGE_SYNC_WAIT_MS);
  window.addEventListener('storage', onStorage);
  return cancel;
}
