import { authStorageKey, readStoredAuthUserId } from './storedAuthUser';

export const STORAGE_SYNC_WAIT_MS = 500;

// False with blocked or full storage: auth-js then keeps the session in memory, so storage never agrees
function canWriteStorage(): boolean {
  try {
    const probe = 'goooodstuff_storage_probe';
    window.localStorage.setItem(probe, probe);
    const read = window.localStorage.getItem(probe) === probe;
    window.localStorage.removeItem(probe);
    return read;
  } catch {
    return false;
  }
}

// Another tab's auth message can arrive before this tab's storage holds the new session.
// Null when there is nothing to wait for; else calls `done` once storage names the User, or at the limit, and returns the cancel.
export function waitForStoredAuthUser(
  userId: string,
  done: () => void,
): (() => void) | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
  if (!authStorageKey(url ?? '')) return null;
  const stored = readStoredAuthUserId();
  if (stored === userId || (stored === null && !canWriteStorage())) return null;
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
