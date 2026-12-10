import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadInitialState } from '../../src/store/persistedState';
import { sanitizePromptPayQr } from '../../src/store/persistedState';
import { getPersonalizationScore } from '../../src/utils/personalization';
import type { Listing, UserProfile } from '../../src/types';
import { makeBooking } from './fixtures';

const STORAGE_KEY = 'goooodstuff_poc_v1';

let store: Map<string, string>;

function save(value: unknown) {
  store.set(
    STORAGE_KEY,
    typeof value === 'string' ? value : JSON.stringify(value),
  );
}

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
      clear: () => store.clear(),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('loadInitialState', () => {
  it('returns the default state when nothing is saved', () => {
    const state = loadInitialState();
    expect(state.bookings).toEqual([]);
    expect(state.savedSlugs).toEqual([]);
    expect(state.hostWorkshops).toEqual([]);
    expect(state.hostPromptPayQr).toBeNull();
    expect(state.profile.role).toBe('guest');
    expect(state.profile.isAuthenticated).toBe(false);
  });

  it('returns the default state for invalid JSON', () => {
    save('{not json');
    expect(loadInitialState()).toEqual(loadInitialStateWithEmptyStore());
  });

  it('keeps v1 bookings that use legacy payment methods', () => {
    const bookings = [
      makeBooking({ id: 'b1', ticketCode: 'GS-1', paymentMethod: 'apple-pay' }),
      makeBooking({ id: 'b2', ticketCode: 'GS-2', paymentMethod: 'paypal' }),
    ];
    save({
      bookings,
      savedSlugs: ['pottery-ari'],
      profile: { name: 'Nok', role: 'host', isAuthenticated: 1 },
      hostWorkshops: [],
      hostPromptPayQr: { qrImageUrl: ' data:image/png;base64,abc ' },
    });
    const state = loadInitialState();
    expect(state.bookings).toEqual(bookings);
    expect(state.savedSlugs).toEqual(['pottery-ari']);
    expect(state.profile.name).toBe('Nok');
    expect(state.profile.role).toBe('host');
    expect(state.profile.isAuthenticated).toBe(true);
    expect(state.hostPromptPayQr).toEqual({
      qrImageUrl: 'data:image/png;base64,abc',
    });
  });

  it('reads the old explorer role as guest', () => {
    save({ profile: { name: 'Nok', role: 'explorer' } });
    expect(loadInitialState().profile.role).toBe('guest');
  });

  it('fills missing and invalid fields with defaults', () => {
    save({
      bookings: 'oops',
      profile: {
        role: 'admin',
        interests: 'Food',
        savedAreas: null,
        contact: '   ',
        studioName: ' Clay Studio ',
        customCategories: ['Pottery', ' pottery ', '', 3, 'Kayak'],
      },
      hostPromptPayQr: { qrImageUrl: '' },
    });
    const state = loadInitialState();
    const defaults = loadInitialStateWithEmptyStore();
    expect(state.bookings).toEqual([]);
    expect(state.savedSlugs).toEqual([]);
    expect(state.hostWorkshops).toEqual([]);
    expect(state.hostPromptPayQr).toBeNull();
    expect(state.profile.name).toBe(defaults.profile.name);
    expect(state.profile.role).toBe('guest');
    expect(state.profile.interests).toEqual(defaults.profile.interests);
    expect(state.profile.savedAreas).toEqual(defaults.profile.savedAreas);
    expect(state.profile.contact).toBeUndefined();
    expect(state.profile.studioName).toBe('Clay Studio');
    expect(state.profile.customCategories).toEqual(['Pottery', 'Kayak']);
  });

  it('uses a default profile when the saved profile is not an object', () => {
    save({ profile: 'broken' });
    expect(loadInitialState().profile).toEqual(
      loadInitialStateWithEmptyStore().profile,
    );
  });

  it('preserves valid v1 studioVerificationStatus values and drops invalid ones', () => {
    for (const status of [
      'unverified',
      'pending',
      'approved',
      'rejected',
    ] as const) {
      save({
        profile: {
          name: 'Ploy',
          role: 'host',
          studioName: 'Ari Clay',
          studioVerificationStatus: status,
        },
      });
      const state = loadInitialState();
      expect(state.profile.studioVerificationStatus).toBe(status);
      expect(state.profile.studioName).toBe('Ari Clay');
    }

    save({
      profile: {
        name: 'Ploy',
        role: 'host',
        studioVerificationStatus: 'unknown_legacy_status',
      },
    });
    expect(loadInitialState().profile.studioVerificationStatus).toBeUndefined();
  });

  it('loads saved studio verification fields and ignores invalid ones', () => {
    save({
      profile: {
        role: 'host',
        studioName: 'Ari Clay',
        studioVerificationStatus: 'pending',
        studioVerificationLink: ' https://instagram.com/ariclay ',
        studioVerificationNote: '  Weekend studio  ',
        studioRejectionNote: null,
      },
    });
    const valid = loadInitialState();
    expect(valid.profile.studioVerificationStatus).toBe('pending');
    expect(valid.profile.studioVerificationLink).toBe(
      'https://instagram.com/ariclay',
    );
    expect(valid.profile.studioVerificationNote).toBe('Weekend studio');
    expect(valid.profile.studioRejectionNote).toBeNull();

    save({
      profile: {
        role: 'host',
        studioVerificationStatus: 'bogus',
        studioVerificationLink: '   ',
        studioVerificationNote: '   ',
      },
    });
    const invalid = loadInitialState();
    expect(invalid.profile.studioVerificationStatus).toBeUndefined();
    expect(invalid.profile.studioVerificationLink).toBeUndefined();
    expect(invalid.profile.studioVerificationNote).toBeNull();
  });
});

function loadInitialStateWithEmptyStore() {
  const saved = new Map(store);
  store.clear();
  const state = loadInitialState();
  store = saved;
  return state;
}

describe('sanitizePromptPayQr', () => {
  it('returns undefined for non-objects', () => {
    expect(sanitizePromptPayQr(null)).toBeUndefined();
    expect(sanitizePromptPayQr(undefined)).toBeUndefined();
    expect(sanitizePromptPayQr('url')).toBeUndefined();
  });

  it('returns undefined without a QR image URL', () => {
    expect(sanitizePromptPayQr({})).toBeUndefined();
    expect(sanitizePromptPayQr({ qrImageUrl: '   ' })).toBeUndefined();
    expect(sanitizePromptPayQr({ qrImageUrl: 5 })).toBeUndefined();
  });

  it('trims values and drops empty optional fields', () => {
    expect(
      sanitizePromptPayQr({
        qrImageUrl: ' https://x.test/qr.png ',
        accountName: ' Clay Studio ',
        promptPayId: '  ',
      }),
    ).toEqual({
      qrImageUrl: 'https://x.test/qr.png',
      accountName: 'Clay Studio',
    });
  });

  it('keeps the PromptPay ID', () => {
    expect(
      sanitizePromptPayQr({ qrImageUrl: 'qr', promptPayId: ' 0812345678 ' }),
    ).toEqual({ qrImageUrl: 'qr', promptPayId: '0812345678' });
  });
});

function makeListing(overrides: Partial<Listing> = {}): Listing {
  return {
    title: 'Wheel Pottery',
    tagline: 'Throw your first bowl',
    category: 'Craft',
    neighborhood: 'Ari',
    ...overrides,
  } as Listing;
}

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    name: 'Nok',
    tagline: '',
    email: '',
    phone: '',
    interests: [],
    savedAreas: [],
    onboardingCompleted: true,
    ...overrides,
  };
}

describe('getPersonalizationScore', () => {
  it('scores 0 with no match', () => {
    expect(getPersonalizationScore(makeListing(), makeProfile())).toEqual({
      score: 0,
      matchedInterest: false,
      matchedArea: false,
    });
  });

  it('scores 2 for a preset interest match', () => {
    const result = getPersonalizationScore(
      makeListing(),
      makeProfile({ interests: ['Craft'] }),
    );
    expect(result).toEqual({
      score: 2,
      matchedInterest: true,
      matchedArea: false,
    });
  });

  it('scores 1 for an area match, ignoring case and spaces', () => {
    const result = getPersonalizationScore(
      makeListing({ neighborhood: 'Ari Soi 4' }),
      makeProfile({ savedAreas: [' ari '] }),
    );
    expect(result).toEqual({
      score: 1,
      matchedInterest: false,
      matchedArea: true,
    });
  });

  it('scores 3 for an interest and area match', () => {
    const result = getPersonalizationScore(
      makeListing(),
      makeProfile({ interests: ['Craft'], savedAreas: ['Ari'] }),
    );
    expect(result.score).toBe(3);
  });

  it('matches a custom category against the custom label', () => {
    const result = getPersonalizationScore(
      makeListing({ category: 'Other', customCategoryLabel: 'Kayaking' }),
      makeProfile({ customCategories: ['kayak'] }),
    );
    expect(result.matchedInterest).toBe(true);
  });

  it('matches a custom category against the title only for Other', () => {
    const profile = makeProfile({ customCategories: ['pottery'] });
    expect(
      getPersonalizationScore(makeListing({ category: 'Other' }), profile)
        .matchedInterest,
    ).toBe(true);
    expect(
      getPersonalizationScore(makeListing({ category: 'Craft' }), profile)
        .matchedInterest,
    ).toBe(false);
  });

  it('ignores empty saved areas and custom categories', () => {
    const result = getPersonalizationScore(
      makeListing({ category: 'Other' }),
      makeProfile({ savedAreas: ['  '], customCategories: ['  '] }),
    );
    expect(result.score).toBe(0);
  });
});
