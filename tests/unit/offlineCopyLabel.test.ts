import { describe, expect, it } from 'vitest';
import { formatSavedCopyLabel } from '../../src/utils/offlineCopy';
import {
  authStorageKey,
  readStoredAuthUserId,
} from '../../src/lib/storedAuthUser';

describe('formatSavedCopyLabel', () => {
  const now = Date.parse('2026-12-20T08:00:00Z');
  it('shows the time on the same day in Bangkok', () => {
    expect(
      formatSavedCopyLabel(Date.parse('2026-12-20T07:32:00Z'), 'en', now),
    ).toBe('Saved copy, updated 14:32');
  });
  it('adds the day otherwise', () => {
    expect(
      formatSavedCopyLabel(Date.parse('2026-12-18T07:32:00Z'), 'en', now),
    ).toBe('Saved copy, updated 18 Dec, 14:32');
  });
});

describe('readStoredAuthUserId', () => {
  const url = 'http://127.0.0.1:54701';
  const get = (v: string | null) => ({ getItem: () => v });
  it('uses the supabase-js key', () => {
    expect(authStorageKey(url)).toBe('sb-127-auth-token');
  });
  it('reads the saved User ID', () => {
    expect(
      readStoredAuthUserId(url, get(JSON.stringify({ user: { id: 'u1' } }))),
    ).toBe('u1');
  });
  it('returns null for nothing, junk or a missing User', () => {
    expect(readStoredAuthUserId(url, get(null))).toBeNull();
    expect(readStoredAuthUserId(url, get('{bad'))).toBeNull();
    expect(readStoredAuthUserId(url, get('{"x":1}'))).toBeNull();
  });
});

import { isNetworkFailureMessage } from '../../src/utils/offlineCopy';

describe('isNetworkFailureMessage', () => {
  it('knows a fetch with no answer', () => {
    expect(isNetworkFailureMessage('TypeError: Failed to fetch')).toBe(true);
    expect(isNetworkFailureMessage('Load failed')).toBe(true);
  });
  it('does not take a server error for one', () => {
    expect(isNetworkFailureMessage('permission denied')).toBe(false);
  });
});
