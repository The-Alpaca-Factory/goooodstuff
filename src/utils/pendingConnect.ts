import type { OAuthLoginMethod } from '../checkout/checkout';

const KEY = 'goooodstuff_pending_connect_v1';
const TTL_MS = 10 * 60 * 1000;

export interface PendingConnect {
  userId: string;
  provider: OAuthLoginMethod;
}

// Kept while the page leaves for the provider: success is a new identity, never a URL parameter
export function markPendingConnect(
  pending: PendingConnect,
  now: number = Date.now(),
): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...pending, at: now }));
  } catch {
    // Without storage the connect still works, only without its toast
  }
}

export function readPendingConnect(
  now: number = Date.now(),
): PendingConnect | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const { userId, provider, at } = JSON.parse(raw) as PendingConnect & {
      at: number;
    };
    return now - at <= TTL_MS ? { userId, provider } : null;
  } catch {
    return null;
  }
}

export function clearPendingConnect(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored then
  }
}
