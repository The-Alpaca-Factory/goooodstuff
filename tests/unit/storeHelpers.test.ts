import { describe, expect, it } from 'vitest';
import {
  buildBooking,
  buildWalkInBooking,
} from '../../src/store/bookingBuilders';
import {
  buildHostListing,
  computeBudgetTier,
  computeDurationBucket,
  computeDurationLabel,
  computeTimeOfDay,
  normalizeSessionTimes,
} from '../../src/store/hostListing';
import { buildContactSync } from '../../src/store/profileOnboarding';
import {
  generateTicketCode,
  generateUniqueSlug,
  slugifyTitle,
} from '../../src/store/storeIds';
import type { CreateHostListingInput } from '../../src/types';
import { makeWorkshop } from './fixtures';

function makeInput(
  overrides: Partial<CreateHostListingInput> = {},
): CreateHostListingInput {
  return {
    title: '  Clay Night  ',
    category: 'Craft',
    hostName: ' Nok ',
    neighborhood: ' Ari ',
    meetingPoint: '',
    tagline: '',
    price: 900.4,
    youthAllowed: true,
    durationHours: 2,
    maxGroupSize: 6,
    mapPos: { x: 50, y: 50 },
    images: [],
    slots: { '2026-08-21': ['18:00', '14:00', '14:00'] },
    about: { intro: '', steps: [], included: [' tools ', ''], goodToKnow: [] },
    status: 'published',
    ...overrides,
  };
}

describe('slug generators', () => {
  it('slugifies a title and falls back for empty results', () => {
    expect(slugifyTitle('  Clay & Wine Night! ')).toBe('clay-wine-night');
    expect(slugifyTitle('!!!')).toBe('workshop');
    expect(slugifyTitle('a'.repeat(80))).toHaveLength(48);
  });

  it('adds a numeric suffix when the slug is taken', () => {
    const taken = [makeWorkshop({ slug: 'clay-night' })];
    const pub = [makeWorkshop({ slug: 'clay-night-2' })];
    expect(generateUniqueSlug('Clay Night', [])).toBe('clay-night');
    expect(generateUniqueSlug('Clay Night', taken)).toBe('clay-night-2');
    expect(generateUniqueSlug('Clay Night', taken, pub)).toBe('clay-night-3');
  });

  it('makes ticket codes in the GS-12345 format', () => {
    expect(generateTicketCode()).toMatch(/^GS-\d{5}$/);
  });
});

describe('listing field helpers', () => {
  it('maps price to a budget tier', () => {
    expect(computeBudgetTier(600)).toBe('฿');
    expect(computeBudgetTier(601)).toBe('฿฿');
    expect(computeBudgetTier(1050)).toBe('฿฿');
    expect(computeBudgetTier(1051)).toBe('฿฿฿');
  });

  it('labels and buckets durations', () => {
    expect(computeDurationLabel(0.5)).toBe('30 min');
    expect(computeDurationLabel(1)).toBe('1 hr');
    expect(computeDurationLabel(2.5)).toBe('2.5 hrs');
    expect(computeDurationLabel(3)).toBe('3 hrs');
    expect(computeDurationBucket(1)).toBe('Under 1 hr');
    expect(computeDurationBucket(2)).toBe('1–2 hr');
    expect(computeDurationBucket(2.5)).toBe('2+ hr');
  });

  it('maps a start time to a time of day', () => {
    expect(computeTimeOfDay('09:30')).toBe('Morning');
    expect(computeTimeOfDay('14:00')).toBe('Afternoon');
    expect(computeTimeOfDay('18:00')).toBe('Evening');
    expect(computeTimeOfDay('xx')).toBe('Afternoon');
  });

  it('cleans session times and adds a fallback day when none remain', () => {
    expect(
      normalizeSessionTimes({
        '2026-08-21': [' 18:00', '14:00', '14:00', ' '],
      }),
    ).toEqual({ '2026-08-21': ['14:00', '18:00'] });
    const fallback = normalizeSessionTimes({ '': ['10:00'], '2026-08-22': [] });
    expect(Object.values(fallback)).toEqual([['14:00']]);
  });
});

describe('buildHostListing', () => {
  it('cleans input and fills defaults', () => {
    const listing = buildHostListing('clay-night', makeInput());
    expect(listing.slug).toBe('clay-night');
    expect(listing.title).toBe('Clay Night');
    expect(listing.price).toBe(900);
    expect(listing.youthPrice).toBe(450);
    expect(listing.budgetTier).toBe('฿฿');
    expect(listing.neighborhood).toBe('Ari');
    expect(listing.meetingPoint).toBe('Ari');
    expect(listing.hostName).toBe('Nok');
    expect(listing.tagline).toBe('Hands-on craft workshop in Ari.');
    expect(listing.slots).toEqual({ '2026-08-21': ['14:00', '18:00'] });
    expect(listing.defaultDate).toBe('2026-08-21');
    expect(listing.defaultTime).toBe('14:00');
    expect(listing.timeOfDay).toBe('Afternoon');
    expect(listing.about.included).toEqual(['tools']);
    expect(listing.images).toHaveLength(1);
    expect(listing.isHostCreated).toBe(true);
    expect(listing.distanceKm).toBe(0.7);
  });

  it('uses safe fallbacks for empty and extreme values', () => {
    const listing = buildHostListing(
      's',
      makeInput({
        title: ' ',
        price: -5,
        durationHours: 0,
        maxGroupSize: 0,
        youthAllowed: false,
        mapPos: { x: 500, y: -20 },
      }),
    );
    expect(listing.title).toBe('Untitled Workshop');
    expect(listing.price).toBe(0);
    expect(listing.durationHours).toBe(2);
    expect(listing.maxGroupSize).toBe(8);
    expect(listing.youthNote).toBe('Adults only (18+)');
    expect(listing.mapPos).toEqual({ x: 95, y: 5 });
  });

  it('keeps rating, reviews and createdAt from the existing listing', () => {
    const existing = makeWorkshop({
      rating: 4.2,
      reviewCount: 3,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    const listing = buildHostListing(existing.slug, makeInput(), existing);
    expect(listing.rating).toBe(4.2);
    expect(listing.reviewCount).toBe(3);
    expect(listing.createdAt).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('booking builders', () => {
  const base = {
    activitySlug: 'clay-ari',
    activityTitle: 'Clay Night',
    activityImage: '',
    category: 'Craft' as const,
    neighborhood: 'Ari',
    meetingPoint: 'Ari BTS',
    hostName: 'Nok',
    date: '2026-08-20',
    time: '18:00',
    durationLabel: '2 hr',
    adults: 1,
    youths: 0,
    unitAdultPrice: 900,
    unitYouthPrice: 450,
    totalPrice: 900,
    paymentMethod: 'promptpay' as const,
  };

  it('falls back to the profile name and picks the first contact', () => {
    const booking = buildBooking(
      { ...base, guestName: ' ', guestPhone: ' 081 ', guestEmail: 'a@b.co' },
      'Fallback',
    );
    expect(booking.guestName).toBe('Fallback');
    expect(booking.guestContact).toBe('081');
    expect(booking.status).toBe('upcoming');
    expect(booking.checkedIn).toBe(false);
    expect(booking.isWalkIn).toBe(false);
  });

  it('builds a walk-in booking with prices from the listing', () => {
    const listing = makeWorkshop({ youthAllowed: true });
    const booking = buildWalkInBooking(
      {
        activitySlug: listing.slug,
        guestName: ' ',
        dateIso: '2026-08-20',
        time: '18:00',
        adults: 1,
        youth: 2,
        checkInNow: true,
      },
      listing,
    );
    expect(booking.guestName).toBe('Walk-in Guest');
    expect(booking.totalPrice).toBe(900 + 2 * 450);
    expect(booking.status).toBe('completed');
    expect(booking.checkedIn).toBe(true);
    expect(booking.paymentMethod).toBe('walk_in');
  });

  it('counts one adult when a walk-in has no guests', () => {
    const listing = makeWorkshop({ youthAllowed: false });
    const booking = buildWalkInBooking(
      {
        activitySlug: listing.slug,
        guestName: 'A',
        dateIso: '2026-08-20',
        time: '18:00',
        adults: 0,
        youth: 3,
      },
      listing,
    );
    expect(booking.adults).toBe(1);
    expect(booking.youths).toBe(0);
  });
});

describe('buildContactSync', () => {
  it('sets email, phone or only contact', () => {
    expect(buildContactSync('')).toEqual({});
    expect(buildContactSync('a@b.co')).toEqual({
      contact: 'a@b.co',
      email: 'a@b.co',
    });
    expect(buildContactSync('+66812345678')).toEqual({
      contact: '+66812345678',
      phone: '+66812345678',
    });
    expect(buildContactSync('line_id')).toEqual({ contact: 'line_id' });
  });
});
