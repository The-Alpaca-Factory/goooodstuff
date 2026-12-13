import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_STATE,
  loadInitialState,
  STORAGE_KEY,
} from '../../src/store/persistedState';
import { makeBooking, makeWorkshop } from './fixtures';

const consent = {
  choice: 'accepted',
  at: '2026-12-01T00:00:00.000Z',
  version: 1,
};

describe('loadInitialState', () => {
  let store: Map<string, string>;

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('window', {
      localStorage: { getItem: (key: string) => store.get(key) ?? null },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses the same storage key as before', () => {
    expect(STORAGE_KEY).toBe('goooodstuff_poc_v1');
  });

  it('keeps every remaining field from full old saved data', () => {
    store.set(
      STORAGE_KEY,
      JSON.stringify({
        bookings: [makeBooking()],
        hostWorkshops: [makeWorkshop()],
        hostPromptPayQr: { qrImageUrl: 'qr.png' },
        savedSlugs: ['pottery-ari', 'matcha-thonglor'],
        analyticsConsent: consent,
        profile: {
          name: 'Nok',
          email: 'nok@example.com',
          role: 'host',
          isAuthenticated: true,
          studioName: 'Ari Studio',
          interests: ['Craft'],
          savedAreas: ['Ari'],
        },
      }),
    );
    const state = loadInitialState();
    expect(state.savedSlugs).toEqual(['pottery-ari', 'matcha-thonglor']);
    expect(state.analyticsConsent).toEqual(consent);
    expect(state.profile).toMatchObject({
      name: 'Nok',
      email: 'nok@example.com',
      role: 'host',
      isAuthenticated: true,
      studioName: 'Ari Studio',
      interests: ['Craft'],
      savedAreas: ['Ari'],
    });
  });

  it('drops the three removed fields', () => {
    store.set(
      STORAGE_KEY,
      JSON.stringify({
        bookings: [makeBooking()],
        hostWorkshops: [makeWorkshop()],
        hostPromptPayQr: { qrImageUrl: 'qr.png' },
      }),
    );
    expect(Object.keys(loadInitialState()).sort()).toEqual([
      'analyticsConsent',
      'profile',
      'savedSlugs',
    ]);
  });

  it('falls back to empty state for corrupt data', () => {
    store.set(STORAGE_KEY, '{not json');
    expect(loadInitialState()).toEqual(DEFAULT_STATE);
  });
});
