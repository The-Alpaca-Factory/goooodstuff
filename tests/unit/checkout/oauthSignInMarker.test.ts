import { describe, expect, it } from 'vitest';
import {
  markOAuthSignInStarted,
  takeOAuthSignInStarted,
} from '../../../src/checkout/oauthSignInMarker';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('OAuth sign-in marker', () => {
  it.each(['facebook', 'line'] as const)('names %s', (method) => {
    const storage = memoryStorage();
    markOAuthSignInStarted(method, storage, 0);
    expect(takeOAuthSignInStarted(storage, 1)).toBe(method);
  });

  it('reads a marker without a provider as Google', () => {
    const storage = memoryStorage();
    storage.setItem('goooodstuff_google_sign_in_v1', '1000');
    expect(takeOAuthSignInStarted(storage, 2_000)).toBe('google');
  });

  it('is true once after a recent start, then cleared', () => {
    const storage = memoryStorage();
    markOAuthSignInStarted('google', storage, 1_000);
    expect(takeOAuthSignInStarted(storage, 61_000)).toBe('google');
    expect(takeOAuthSignInStarted(storage, 61_000)).toBeNull();
  });

  it('is false with no start or after 10 minutes', () => {
    const storage = memoryStorage();
    expect(takeOAuthSignInStarted(storage, 0)).toBeNull();
    markOAuthSignInStarted('google', storage, 0);
    expect(takeOAuthSignInStarted(storage, 10 * 60 * 1000 + 1)).toBeNull();
  });

  it('is false without storage', () => {
    markOAuthSignInStarted('google', null);
    expect(takeOAuthSignInStarted(null)).toBeNull();
  });
});
