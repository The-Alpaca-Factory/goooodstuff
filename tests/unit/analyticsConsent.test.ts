import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANALYTICS_CONSENT_VERSION,
  createAnalyticsConsent,
  hasAnalyticsConsent,
  sanitizeAnalyticsConsent,
} from '../../src/utils/analyticsConsent';
import { loadInitialState } from '../../src/store/persistedState';

describe('sanitizeAnalyticsConsent', () => {
  const at = '2026-12-12T10:00:00.000Z';

  it('reads a valid saved choice', () => {
    expect(
      sanitizeAnalyticsConsent({
        choice: 'accepted',
        at,
        version: ANALYTICS_CONSENT_VERSION,
      }),
    ).toEqual({ choice: 'accepted', at, version: ANALYTICS_CONSENT_VERSION });
  });

  it('counts missing, broken or older values as not asked yet', () => {
    expect(sanitizeAnalyticsConsent(undefined)).toBeNull();
    expect(sanitizeAnalyticsConsent('accepted')).toBeNull();
    expect(
      sanitizeAnalyticsConsent({ choice: 'maybe', at, version: 1 }),
    ).toBeNull();
    expect(
      sanitizeAnalyticsConsent({ choice: 'accepted', at: 'x', version: 1 }),
    ).toBeNull();
    expect(
      sanitizeAnalyticsConsent({
        choice: 'accepted',
        at,
        version: ANALYTICS_CONSENT_VERSION - 1,
      }),
    ).toBeNull();
  });
});

describe('createAnalyticsConsent', () => {
  it('stores the choice, the time and the version', () => {
    const now = new Date('2026-12-12T10:00:00.000Z');
    expect(createAnalyticsConsent(true, now)).toEqual({
      choice: 'accepted',
      at: now.toISOString(),
      version: ANALYTICS_CONSENT_VERSION,
    });
    expect(hasAnalyticsConsent(createAnalyticsConsent(false, now))).toBe(false);
    expect(hasAnalyticsConsent(createAnalyticsConsent(true, now))).toBe(true);
    expect(hasAnalyticsConsent(null)).toBe(false);
  });
});

describe('loadInitialState analytics consent', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('window', {
      localStorage: { getItem: (k: string) => store.get(k) ?? null },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('loads old saved state without the field as not asked yet', () => {
    store.set(
      'goooodstuff_poc_v1',
      JSON.stringify({ bookings: [], savedSlugs: ['a'] }),
    );
    const state = loadInitialState();
    expect(state.analyticsConsent).toBeNull();
    expect(state.savedSlugs).toEqual(['a']);
  });

  it('keeps a saved choice', () => {
    const consent = createAnalyticsConsent(false);
    store.set(
      'goooodstuff_poc_v1',
      JSON.stringify({ analyticsConsent: consent }),
    );
    expect(loadInitialState().analyticsConsent).toEqual(consent);
  });
});

import { isConsentPromptOpen } from '../../src/utils/analyticsConsent';

describe('isConsentPromptOpen', () => {
  const saved = {
    choice: 'declined',
    at: new Date().toISOString(),
    version: 1,
  } as const;
  it('is open only where analytics run and no choice is saved', () => {
    expect(isConsentPromptOpen(true, null)).toBe(true);
    expect(isConsentPromptOpen(true, saved)).toBe(false);
    expect(isConsentPromptOpen(false, null)).toBe(false);
  });
});
