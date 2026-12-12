import { GUEST_HANDOFF_PARAM } from './guestHandoff';

const RETURN_KEY = 'goooodstuff_sign_in_return_v1';
export const SIGN_IN_RETURN_TTL_MS = 10 * 60 * 1000;

export interface SignInReturn {
  redirectPath: string;
  sessionKey: string;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

// The access token's session_id claim: stable across token refresh, new on every sign-in
export function getSessionKey(
  accessToken: string | null | undefined,
): string | null {
  if (!accessToken) return null;
  const payload = accessToken.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const claims = JSON.parse(atob(padded)) as { session_id?: unknown };
    return typeof claims.session_id === 'string' && claims.session_id
      ? claims.session_id
      : null;
  } catch {
    return null;
  }
}

// Recorded when login sends a signed-in user forward, so a later Back onto that login entry is recognised
export function markSignInReturn(
  value: SignInReturn,
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): void {
  try {
    storage?.setItem(RETURN_KEY, JSON.stringify({ ...value, at: now }));
  } catch {
    // Without storage the user is only sent forward again, as before
  }
}

export function readSignInReturn(
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): SignInReturn | null {
  try {
    const raw = storage?.getItem(RETURN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      redirectPath?: unknown;
      sessionKey?: unknown;
      at?: unknown;
    };
    if (
      typeof parsed.redirectPath !== 'string' ||
      typeof parsed.sessionKey !== 'string' ||
      typeof parsed.at !== 'number'
    ) {
      return null;
    }
    const age = now - parsed.at;
    if (age < 0 || age > SIGN_IN_RETURN_TTL_MS) return null;
    return { redirectPath: parsed.redirectPath, sessionKey: parsed.sessionKey };
  } catch {
    return null;
  }
}

export function clearSignInReturn(
  storage: Storage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(RETURN_KEY);
  } catch {
    // Nothing to clear when storage is blocked
  }
}

// A revisit only within the same sign-in session; a new sign-in never matches an old record
export function isSignInRevisit(
  record: SignInReturn | null,
  redirectPath: string,
  sessionKey: string | null,
): boolean {
  return Boolean(
    record &&
    sessionKey &&
    record.redirectPath === redirectPath &&
    record.sessionKey === sessionKey,
  );
}

const PAY_PATH = /^\/listings\/([^/?#]+)\/pay(?:\?([^#]*))?$/;

// Where Back from a login entry should go, one step before the sign-in destination
export function getSignInBackPath(redirectPath: string): string {
  const match = PAY_PATH.exec(redirectPath);
  if (!match) return '/discover';
  const params = new URLSearchParams(match[2] ?? '');
  params.delete(GUEST_HANDOFF_PARAM);
  const query = params.toString();
  return `/listings/${match[1]}/review${query ? `?${query}` : ''}`;
}
