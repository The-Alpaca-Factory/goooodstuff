import { GUEST_HANDOFF_PARAM } from './guestHandoff';

const RETURN_KEY = 'goooodstuff_sign_in_return_v1';
export const SIGN_IN_RETURN_TTL_MS = 10 * 60 * 1000;

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

// Recorded when login sends a signed-in user forward, so a later Back onto that login entry is recognised
export function markSignInReturn(
  redirectPath: string,
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): void {
  try {
    storage?.setItem(RETURN_KEY, JSON.stringify({ redirectPath, at: now }));
  } catch {
    // Without storage the user is only sent forward again, as before
  }
}

export function isSignInRevisit(
  redirectPath: string,
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): boolean {
  try {
    const raw = storage?.getItem(RETURN_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { redirectPath?: unknown; at?: unknown };
    if (parsed.redirectPath !== redirectPath) return false;
    if (typeof parsed.at !== 'number') return false;
    const age = now - parsed.at;
    return age >= 0 && age <= SIGN_IN_RETURN_TTL_MS;
  } catch {
    return false;
  }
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
