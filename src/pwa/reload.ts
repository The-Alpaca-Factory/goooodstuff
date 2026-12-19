export const RELOAD_FLAG = 'goooodstuff_chunk_reload';
export const RELOAD_COOLDOWN_MS = 60_000;

interface ReloadDeps {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  now?: () => number;
  reload?: () => void;
}

// The one place that reloads the page by itself. A stale chunk and a new worker both end here,
// so they share one loop guard: after a reload, an automatic one waits out the cooldown.
// A Tap on Update is the User's own choice, so it skips the check but still sets the stamp.
export function reloadOnce(
  { userInitiated = false }: { userInitiated?: boolean } = {},
  {
    storage = safeSessionStorage(),
    now = Date.now,
    reload = () => window.location.reload(),
  }: ReloadDeps = {},
): boolean {
  const last = Number(read(storage) ?? 0);
  if (!userInitiated && now() - last < RELOAD_COOLDOWN_MS) return false;
  try {
    storage?.setItem(RELOAD_FLAG, String(now()));
  } catch {
    // Without storage the guard cannot work, so an automatic reload must not run
    if (!userInitiated) return false;
  }
  reload();
  return true;
}

function read(storage: ReloadDeps['storage']): string | null {
  try {
    return storage?.getItem(RELOAD_FLAG) ?? null;
  } catch {
    return null;
  }
}

function safeSessionStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
