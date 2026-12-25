export type OAuthLoginMethod = 'google' | 'facebook' | 'line';

// The old name stays, so a sign-in that spans a deploy is still counted
const MARKER_KEY = 'goooodstuff_google_sign_in_v1';
const MARKER_TTL_MS = 10 * 60 * 1000;

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

// Set before the redirect, so the return to /login can tell a fresh sign-in from a visit while already signed in
export function markOAuthSignInStarted(
  method: OAuthLoginMethod,
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): void {
  try {
    storage?.setItem(MARKER_KEY, `${now} ${method}`);
  } catch {
    // Without storage the sign-in is only left uncounted
  }
}

// Reads and clears the marker; names the provider only for a sign-in started in this tab in the last 10 minutes
export function takeOAuthSignInStarted(
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): OAuthLoginMethod | null {
  try {
    const raw = storage?.getItem(MARKER_KEY);
    if (!raw) return null;
    storage?.removeItem(MARKER_KEY);
    // A marker without a provider was written by the Google-only version
    const [time, method = 'google'] = raw.split(' ');
    const at = Number(time);
    const fresh =
      Number.isFinite(at) && now - at >= 0 && now - at <= MARKER_TTL_MS;
    return fresh ? (method as OAuthLoginMethod) : null;
  } catch {
    return null;
  }
}
