import { beforeEach, describe, expect, it } from 'vitest';
import {
  SIGN_IN_RETURN_TTL_MS,
  clearSignInReturn,
  getSessionKey,
  getSignInBackPath,
  isSignInRevisit,
  markSignInReturn,
  readSignInReturn,
} from '../../../src/checkout/signInReturn';

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

const PAY =
  '/listings/yoga/pay?date=2026-12-20&time=17%3A30&adults=1&handoff=abc';

function token(claims: Record<string, unknown>): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `${encode({ alg: 'HS256' })}.${encode(claims)}.signature`;
}

describe('getSessionKey', () => {
  it('reads the session_id claim', () => {
    expect(getSessionKey(token({ session_id: 's-1', sub: 'u' }))).toBe('s-1');
  });

  it('returns null for a missing or malformed token', () => {
    expect(getSessionKey(null)).toBeNull();
    expect(getSessionKey('not-a-jwt')).toBeNull();
    expect(getSessionKey('a.%%%.c')).toBeNull();
    expect(getSessionKey(token({ sub: 'u' }))).toBeNull();
  });
});

describe('sign-in revisit', () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it('is not a revisit on the first arrival', () => {
    expect(isSignInRevisit(readSignInReturn(storage, 0), PAY, 's-1')).toBe(
      false,
    );
  });

  it('is a revisit in the same session after login sent the user forward', () => {
    markSignInReturn({ redirectPath: PAY, sessionKey: 's-1' }, storage, 1000);
    expect(isSignInRevisit(readSignInReturn(storage, 2000), PAY, 's-1')).toBe(
      true,
    );
  });

  it('is not a revisit after signing in again, even to the same redirect', () => {
    markSignInReturn({ redirectPath: PAY, sessionKey: 's-1' }, storage, 1000);
    expect(isSignInRevisit(readSignInReturn(storage, 2000), PAY, 's-2')).toBe(
      false,
    );
  });

  it('is never a revisit without a session key', () => {
    markSignInReturn({ redirectPath: PAY, sessionKey: 's-1' }, storage, 1000);
    expect(isSignInRevisit(readSignInReturn(storage, 2000), PAY, null)).toBe(
      false,
    );
  });

  it('ignores another destination', () => {
    markSignInReturn({ redirectPath: PAY, sessionKey: 's-1' }, storage, 1000);
    expect(
      isSignInRevisit(readSignInReturn(storage, 2000), '/bookings', 's-1'),
    ).toBe(false);
  });

  it('expires and can be cleared', () => {
    markSignInReturn({ redirectPath: PAY, sessionKey: 's-1' }, storage, 0);
    expect(readSignInReturn(storage, SIGN_IN_RETURN_TTL_MS + 1)).toBeNull();
    clearSignInReturn(storage);
    expect(storage.length).toBe(0);
  });

  it('copes with bad or missing storage', () => {
    storage.setItem('goooodstuff_sign_in_return_v1', 'not json');
    expect(readSignInReturn(storage, 0)).toBeNull();
    storage.setItem(
      'goooodstuff_sign_in_return_v1',
      JSON.stringify({ redirectPath: PAY, at: 0 }),
    );
    expect(readSignInReturn(storage, 0)).toBeNull();
    expect(() =>
      markSignInReturn({ redirectPath: PAY, sessionKey: 's' }, null),
    ).not.toThrow();
    expect(readSignInReturn(null)).toBeNull();
  });
});

describe('getSignInBackPath', () => {
  it('sends Back from a pay redirect to Review without the handoff code', () => {
    expect(getSignInBackPath(PAY)).toBe(
      '/listings/yoga/review?date=2026-12-20&time=17%3A30&adults=1',
    );
  });

  it('handles a pay redirect with no query', () => {
    expect(getSignInBackPath('/listings/yoga/pay')).toBe(
      '/listings/yoga/review',
    );
  });

  it('sends any other redirect to Discover', () => {
    expect(getSignInBackPath('/bookings')).toBe('/discover');
    expect(getSignInBackPath('/listings/yoga')).toBe('/discover');
  });
});
