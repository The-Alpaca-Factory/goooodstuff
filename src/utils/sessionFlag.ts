// Once-per-browser-session values. Blocked storage reads as not set and never throws.
export const GUSTAV_SEEN = 'goooodstuff_gustav_seen';
export const SIGNUP_BAR_CLOSED = 'goooodstuff_signup_bar_closed';

export function hasSessionFlag(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

export function setSessionFlag(key: string): void {
  try {
    window.sessionStorage.setItem(key, '1');
  } catch {
    // The screen then shows again, which is harmless
  }
}
