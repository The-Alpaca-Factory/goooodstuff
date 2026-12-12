import { beforeEach, describe, expect, it } from 'vitest';
import {
  SIGN_IN_RETURN_TTL_MS,
  getSignInBackPath,
  isSignInRevisit,
  markSignInReturn,
} from '../../src/utils/signInReturn';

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

describe('sign-in revisit', () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it('is not a revisit on the first arrival', () => {
    expect(isSignInRevisit(PAY, storage, 0)).toBe(false);
  });

  it('is a revisit after login already sent the user forward', () => {
    markSignInReturn(PAY, storage, 1000);
    expect(isSignInRevisit(PAY, storage, 2000)).toBe(true);
  });

  it('ignores another destination', () => {
    markSignInReturn(PAY, storage, 1000);
    expect(isSignInRevisit('/bookings', storage, 2000)).toBe(false);
  });

  it('expires', () => {
    markSignInReturn(PAY, storage, 0);
    expect(isSignInRevisit(PAY, storage, SIGN_IN_RETURN_TTL_MS + 1)).toBe(
      false,
    );
  });

  it('copes with bad or missing storage', () => {
    storage.setItem('goooodstuff_sign_in_return_v1', 'not json');
    expect(isSignInRevisit(PAY, storage, 0)).toBe(false);
    expect(() => markSignInReturn(PAY, null)).not.toThrow();
    expect(isSignInRevisit(PAY, null)).toBe(false);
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
