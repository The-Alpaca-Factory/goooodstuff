import {
  parseGuestDetails,
  type GuestDetails,
} from '../../shared/utils/navigation';

const HANDOFF_KEY = 'goooodstuff_guest_handoff_v2';
// Query parameter that carries the one-time code back from sign-in
export const GUEST_HANDOFF_PARAM = 'handoff';
// Matches the email sign-in link's lifetime (otp_expiry in supabase/config.toml)
export const GUEST_HANDOFF_TTL_MS = 60 * 60 * 1000;

interface StoredHandoff {
  path: string;
  nonce: string;
  savedAt: number;
  guest: GuestDetails;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

// localStorage, not sessionStorage: the email sign-in link usually opens a new tab
export function createHandoffNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Returns the one-time code that must come back in the URL; without it nobody else on the device can read the copy
export function saveGuestHandoff(
  path: string,
  guest: GuestDetails,
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
  nonce: string = createHandoffNonce(),
): string | null {
  if (!storage || Object.keys(guest).length === 0) return null;
  const value: StoredHandoff = { path, nonce, savedAt: now, guest };
  try {
    storage.setItem(HANDOFF_KEY, JSON.stringify(value));
    return nonce;
  } catch {
    // Storage can be full or blocked; the Guest can still type the details again
    return null;
  }
}

export function readGuestHandoff(
  path: string,
  nonce: string | null,
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): GuestDetails {
  if (!storage || !nonce) return {};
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
  if (stored.path !== path || stored.nonce !== nonce) return {};
  if (typeof stored.savedAt !== 'number') return {};
  const age = now - stored.savedAt;
  if (age < 0 || age > GUEST_HANDOFF_TTL_MS) return {};
  return parseGuestDetails(stored.guest);
}

// Drops an expired copy so a booking draft does not stay on a shared device
export function pruneExpiredGuestHandoff(
  storage: Storage | null = defaultStorage(),
  now: number = Date.now(),
): void {
  if (!storage) return;
  try {
    const raw = storage.getItem(HANDOFF_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<StoredHandoff> | null;
    const savedAt = parsed?.savedAt;
    if (
      typeof savedAt !== 'number' ||
      now - savedAt < 0 ||
      now - savedAt > GUEST_HANDOFF_TTL_MS
    ) {
      storage.removeItem(HANDOFF_KEY);
    }
  } catch {
    clearGuestHandoff(storage);
  }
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
