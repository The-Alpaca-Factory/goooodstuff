import { storageWorks } from './staleAuthAnswers';
import { authStorageKey, readStoredAuthUserId } from './storedAuthUser';

export const STORAGE_SYNC_WAIT_MS = 500;

// Another tab's auth message can arrive before this tab's storage holds the new session.
// Null when there is nothing to wait for; else calls `done` once storage names the User, or at the limit, and returns the cancel.
export function waitForStoredAuthUser(
  userId: string,
  done: () => void,
): (() => void) | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  if (!authStorageKey(url ?? '')) return null;
  const stored = readStoredAuthUserId();
  if (stored === userId || (stored === null && !storageWorks())) return null;
  const cancel = () => {
    clearTimeout(timer);
    window.removeEventListener('storage', onStorage);
  };
  const finish = () => {
    cancel();
    done();
  };
  const onStorage = () => {
    if (readStoredAuthUserId() === userId) finish();
  };
  const timer = setTimeout(finish, STORAGE_SYNC_WAIT_MS);
  window.addEventListener('storage', onStorage);
  return cancel;
}
