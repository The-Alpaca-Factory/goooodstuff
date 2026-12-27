// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { PricingOption } from '../../shared/types';
import {
  buildInitialOptionQuantities,
  clampOptionQuantities,
  encodeSelectedOptionsParam,
  getTotalOptionSeats,
  optionQuantitiesToInputs,
  parseSelectedOptionsParam,
  resolveSelectedBookingOptions,
} from '../../src/utils/bookingOptions';
import {
  formatListingPriceLabel,
  getListingPriceSubtext,
  hasVaryingPackagePrices,
} from '../../shared/utils/format';
import { getSafeGoogleMapsUrl } from '../../shared/utils/url';
import {
  mapDbListingToListing,
  type DbListingRow,
} from '../../shared/services/listingCardMapper';
import { loadInitialState, STORAGE_KEY } from '../../src/store/persistedState';

const OPTIONS: PricingOption[] = [
  { id: 'opt-30', name: '30 ml Perfume', price: 1290, seatsPerUnit: 1 },
  { id: 'opt-50', name: '50 ml Perfume', price: 1690, seatsPerUnit: 1 },
  { id: 'opt-buddy', name: 'Buddy Pack', price: 2400, seatsPerUnit: 2 },
];

describe('bookingOptions seat math and capacity clamping', () => {
  it('computes combined seats across mixed packages and Buddy Packs', () => {
    const qty = { 'opt-30': 1, 'opt-buddy': 2 };
    expect(getTotalOptionSeats(qty, OPTIONS)).toBe(5);
    expect(optionQuantitiesToInputs(qty, OPTIONS)).toEqual([
      { id: 'opt-30', quantity: 1 },
      { id: 'opt-buddy', quantity: 2 },
    ]);
    expect(resolveSelectedBookingOptions(qty, OPTIONS)).toEqual([
      {
        id: 'opt-30',
        name: '30 ml Perfume',
        unitPrice: 1290,
        seatsPerUnit: 1,
        quantity: 1,
      },
      {
        id: 'opt-buddy',
        name: 'Buddy Pack',
        unitPrice: 2400,
        seatsPerUnit: 2,
        quantity: 2,
      },
    ]);
  });

  it('clamps quantities down when remaining seats drop below selected seats', () => {
    const qty = { 'opt-30': 2, 'opt-50': 1, 'opt-buddy': 2 }; // 7 seats total
    const clamped = clampOptionQuantities(qty, OPTIONS, 4);
    expect(getTotalOptionSeats(clamped, OPTIONS)).toBeLessThanOrEqual(4);
    expect(clamped).toEqual({ 'opt-30': 2, 'opt-50': 1 });

    expect(clampOptionQuantities(qty, OPTIONS, 0)).toEqual({});
  });

  it('encodes and safely parses options URL params', () => {
    const encoded = encodeSelectedOptionsParam(
      { 'opt-30': 1, 'opt-buddy': 1 },
      OPTIONS,
    );
    expect(encoded).toBeTruthy();
    expect(parseSelectedOptionsParam(encoded, OPTIONS)).toEqual({
      'opt-30': 1,
      'opt-buddy': 1,
    });
    expect(parseSelectedOptionsParam('not-json', OPTIONS)).toEqual({});
    expect(
      parseSelectedOptionsParam(
        JSON.stringify([
          { id: 'unknown', quantity: 2 },
          { id: 'opt-30', quantity: 0 },
        ]),
        OPTIONS,
      ),
    ).toEqual({});
  });

  it('defaults to the first option that fits remaining seats when no URL param is set', () => {
    const buddyFirst: PricingOption[] = [
      { id: 'buddy', name: 'Buddy Pack', price: 1500, seatsPerUnit: 2 },
      { id: 'solo', name: 'Solo', price: 850, seatsPerUnit: 1 },
    ];
    expect(buildInitialOptionQuantities(buddyFirst, 1, null)).toEqual({
      solo: 1,
    });
    expect(buildInitialOptionQuantities(buddyFirst, 3, null)).toEqual({
      buddy: 1,
    });
    expect(buildInitialOptionQuantities(buddyFirst, 0, null)).toEqual({});
  });
});

describe('"From ฿..." price formatting', () => {
  it('displays "From ฿..." when pricingOptions have multiple tiers with different prices', () => {
    expect(hasVaryingPackagePrices({ pricingOptions: OPTIONS })).toBe(true);
    expect(
      formatListingPriceLabel({ price: 1290, pricingOptions: OPTIONS }, 'en'),
    ).toBe('From ฿1,290');
    expect(getListingPriceSubtext({ pricingOptions: OPTIONS }, 'en')).toBe(
      'package options',
    );
  });

  it('does not show "From" when package tiers share the same price or there is only one tier', () => {
    const samePrice: PricingOption[] = [
      { id: 'a', name: 'Morning', price: 900, seatsPerUnit: 1 },
      { id: 'b', name: 'Afternoon', price: 900, seatsPerUnit: 1 },
    ];
    expect(hasVaryingPackagePrices({ pricingOptions: samePrice })).toBe(false);
    expect(
      formatListingPriceLabel({ price: 900, pricingOptions: samePrice }, 'en'),
    ).toBe('฿900');

    const buddyOnly: PricingOption[] = [
      { id: 'b', name: 'Buddy Pack', price: 1600, seatsPerUnit: 2 },
    ];
    expect(
      formatListingPriceLabel({ price: 1600, pricingOptions: buddyOnly }, 'en'),
    ).toBe('฿1,600');
    expect(getListingPriceSubtext({ pricingOptions: buddyOnly }, 'en')).toBe(
      'per package',
    );
  });

  it('uses "From ฿0" when mixed free and paid packages exist', () => {
    const mixed: PricingOption[] = [
      { id: 'free', name: 'Observer', price: 0, seatsPerUnit: 1 },
      { id: 'full', name: 'Kit', price: 450, seatsPerUnit: 1 },
    ];
    expect(
      formatListingPriceLabel({ price: 0, pricingOptions: mixed }, 'en'),
    ).toBe('From ฿0');
  });
});

describe('Google Maps URL validation and Studio fallback', () => {
  it('allows only valid https:// URLs without whitespace', () => {
    expect(getSafeGoogleMapsUrl('https://maps.app.goo.gl/abc')).toBe(
      'https://maps.app.goo.gl/abc',
    );
    expect(getSafeGoogleMapsUrl('http://maps.google.com/?q=1')).toBeNull();
    expect(getSafeGoogleMapsUrl('javascript:alert(1)')).toBeNull();
    expect(
      getSafeGoogleMapsUrl('https://maps.google.com/ has space'),
    ).toBeNull();
  });

  it('falls back to Studio default_google_maps_url when the Listing inherits Studio location', () => {
    const baseRow: DbListingRow = {
      id: 'l1',
      studio_id: 's1',
      slug: 's',
      title: 'Clay',
      tagline: 't',
      category: 'Craft',
      custom_category_label: null,
      neighborhood: 'Ari',
      meeting_point: 'Studio Ari',
      meeting_note: '',
      google_maps_url: null,
      level: 'All levels',
      price: 500,
      youth_allowed: false,
      youth_price: 0,
      youth_note: null,
      duration_hours: 2,
      max_group_size: 8,
      cancellation_policy: 'non_refundable',
      images: [],
      about: {},
      status: 'published',
      rating_avg: 0,
      review_count: 0,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
      studio: {
        id: 's1',
        name: 'Ari Studio',
        bio: '',
        primary_neighborhood: 'Ari',
        verification_status: 'approved',
        default_meeting_point: 'Studio Ari',
        default_google_maps_url: 'https://maps.app.goo.gl/studio-default',
      },
      sessions: [],
    };

    expect(mapDbListingToListing(baseRow).googleMapsUrl).toBe(
      'https://maps.app.goo.gl/studio-default',
    );

    expect(
      mapDbListingToListing({
        ...baseRow,
        meeting_point: 'Different Cafe',
      }).googleMapsUrl,
    ).toBeUndefined();
  });
});

describe('legacy goooodstuff_poc_v1 localStorage compatibility', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('loads legacy goooodstuff_poc_v1 state with old explorer role and extra fields safely', () => {
    const consent = {
      choice: 'accepted',
      at: '2026-12-01T00:00:00.000Z',
      version: 1,
    };
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        savedSlugs: ['ari-pottery'],
        profile: {
          name: 'Mint',
          role: 'explorer',
          interests: ['Craft'],
          savedAreas: ['Ari'],
        },
        bookings: [{ id: 'legacy-1', paymentMethod: 'card' }],
        analyticsConsent: consent,
      }),
    );

    const loaded = loadInitialState();
    expect(loaded.savedSlugs).toEqual(['ari-pottery']);
    expect(loaded.profile.name).toBe('Mint');
    expect(loaded.profile.role).toBe('guest');
    expect(loaded.analyticsConsent).toEqual(consent);
  });
});
