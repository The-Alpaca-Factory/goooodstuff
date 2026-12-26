// supabase-js keeps the session under this key: sb-<project ref>-auth-token
export function authStorageKey(supabaseUrl: string): string {
  try {
    return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
  } catch {
    return '';
  }
}

// The ID of the User whose saved session cannot be refreshed without a connection. Null when nothing readable is saved.
export function readStoredAuthUserId(
  supabaseUrl: string = (
    import.meta.env.VITE_SUPABASE_URL as string | undefined
  )?.trim() ?? '',
  storage?: Pick<Storage, 'getItem'> | null,
): string | null {
  const key = authStorageKey(supabaseUrl);
  if (!key) return null;
  try {
    // Read here: with site data blocked, the localStorage getter itself throws
    const raw = (
      storage === undefined ? window.localStorage : storage
    )?.getItem(key);
    if (!raw) return null;
    const id = (JSON.parse(raw) as { user?: { id?: unknown } } | null)?.user
      ?.id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

export function readStoredAccessToken(
  supabaseUrl: string = (
    import.meta.env.VITE_SUPABASE_URL as string | undefined
  )?.trim() ?? '',
): string | null {
  const key = authStorageKey(supabaseUrl);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key);
    const token = raw
      ? (JSON.parse(raw) as { access_token?: unknown } | null)?.access_token
      : null;
    return typeof token === 'string' && token ? token : null;
  } catch {
    return null;
  }
}

// Removes the saved session and the keys that auth-js keeps next to it, such as -user and -code-verifier. True when a session was saved.
export function removeStoredAuthSession(
  supabaseUrl: string = (
    import.meta.env.VITE_SUPABASE_URL as string | undefined
  )?.trim() ?? '',
): boolean {
  const key = authStorageKey(supabaseUrl);
  if (!key) return false;
  try {
    const storage = window.localStorage;
    const hadSession = storage.getItem(key) !== null;
    Object.keys(storage)
      .filter((name) => name === key || name.startsWith(`${key}-`))
      .forEach((name) => storage.removeItem(name));
    return hadSession;
  } catch {
    return false;
  }
}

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
