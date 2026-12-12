import { getGuestDetails, type GuestDetails } from './navigation';

const HANDOFF_KEY = 'goooodstuff_guest_handoff_v1';
export const GUEST_HANDOFF_TTL_MS = 30 * 60 * 1000;

interface StoredHandoff {
  path: string;
  savedAt: number;
  guest: GuestDetails;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

// sessionStorage survives the OAuth and sign-up redirects in this tab, which history state does not
export function saveGuestHandoff(
  path: string,
  guest: GuestDetails,
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): void {
  if (!storage || Object.keys(guest).length === 0) return;
  const value: StoredHandoff = { path, savedAt: now, guest };
  try {
    storage.setItem(HANDOFF_KEY, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked; the Guest can still type the details again
  }
}

export function readGuestHandoff(
  path: string,
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): GuestDetails {
  if (!storage) return {};
  let parsed: unknown;
  try {
    const raw = storage.getItem(HANDOFF_KEY);
    if (!raw) return {};
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object') return {};
  const stored = parsed as Partial<StoredHandoff>;
  if (stored.path !== path) return {};
  if (typeof stored.savedAt !== 'number') return {};
  const age = now - stored.savedAt;
  if (age < 0 || age > GUEST_HANDOFF_TTL_MS) return {};
  return getGuestDetails({ guest: stored.guest });
}

export function clearGuestHandoff(
  storage: Storage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(HANDOFF_KEY);
  } catch {
    // Nothing to clear when storage is blocked
  }
}
