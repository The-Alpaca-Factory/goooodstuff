const MARKER_KEY = 'goooodstuff_google_sign_in_v1';
const MARKER_TTL_MS = 10 * 60 * 1000;

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

// Set before the Google redirect, so the return to /login can tell a fresh Google sign-in from a visit while already signed in
export function markGoogleSignInStarted(
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): void {
  try {
    storage?.setItem(MARKER_KEY, String(now));
  } catch {
    // Without storage the sign-in is only left uncounted
  }
}

// Reads and clears the marker; true only for a Google sign-in started in this tab in the last 10 minutes
export function takeGoogleSignInStarted(
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): boolean {
  try {
    const raw = storage?.getItem(MARKER_KEY);
    if (!raw) return false;
    storage?.removeItem(MARKER_KEY);
    const at = Number(raw);
    return Number.isFinite(at) && now - at >= 0 && now - at <= MARKER_TTL_MS;
  } catch {
    return false;
  }
}
