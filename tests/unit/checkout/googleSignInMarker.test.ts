import { describe, expect, it } from 'vitest';
import {
  markGoogleSignInStarted,
  takeGoogleSignInStarted,
} from '../../../src/checkout/googleSignInMarker';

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

describe('Google sign-in marker', () => {
  it('is true once after a recent start, then cleared', () => {
    const storage = memoryStorage();
    markGoogleSignInStarted(storage, 1_000);
    expect(takeGoogleSignInStarted(storage, 61_000)).toBe(true);
    expect(takeGoogleSignInStarted(storage, 61_000)).toBe(false);
  });

  it('is false with no start or after 10 minutes', () => {
    const storage = memoryStorage();
    expect(takeGoogleSignInStarted(storage, 0)).toBe(false);
    markGoogleSignInStarted(storage, 0);
    expect(takeGoogleSignInStarted(storage, 10 * 60 * 1000 + 1)).toBe(false);
  });

  it('is false without storage', () => {
    markGoogleSignInStarted(null);
    expect(takeGoogleSignInStarted(null)).toBe(false);
  });
});
