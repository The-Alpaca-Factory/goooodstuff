export const FOREGROUND_REFRESH_MIN_INTERVAL_MS = 30_000;

// Returns the handler for "the app came back to the foreground": it refreshes at most once per interval.
export function createForegroundRefresh(
  refresh: () => void,
  minIntervalMs: number = FOREGROUND_REFRESH_MIN_INTERVAL_MS,
  now: () => number = Date.now,
): () => boolean {
  let last = now();
  return () => {
    const current = now();
    if (current - last < minIntervalMs) return false;
    last = current;
    refresh();
    return true;
  };
}
