import { describe, expect, it } from 'vitest';
import { EMPTY_SHEET_FILTERS } from '../../src/utils/discoverFilters';
import {
  countActiveFilters,
  filterDiscoverListings,
  getSoonestKey,
  sortDiscoverListings,
} from '../../src/utils/discoverListingQuery';
import type { UserProfile } from '../../shared/types';
import { makeWorkshop } from './fixtures';

const profile: UserProfile = {
  name: 'Test',
  tagline: '',
  email: '',
  phone: '',
  interests: [],
  savedAreas: [],
  onboardingCompleted: true,
};

describe('getSoonestKey', () => {
  it('prefers the next session over the slot dates', () => {
    const l = makeWorkshop({
      slots: { '2026-09-01': ['11:00'] },
      nextSession: {
        id: 's1',
        dateIso: '2026-09-05',
        startTime: '13:00',
        endTime: '15:00',
        startsAt: '2026-09-05T06:00:00.000Z',
        capacity: 8,
        remainingSeats: 8,
        status: 'open',
      },
    });
    expect(getSoonestKey(l, null)).toBe('2026-09-05 13:00');
  });

  it('uses the selected date slot first', () => {
    const l = makeWorkshop({ slots: { '2026-08-21': ['09:00'] } });
    expect(getSoonestKey(l, '2026-08-21')).toBe('2026-08-21 09:00');
  });

  it('falls back to the earliest slot date, then to a far-future key', () => {
    const l = makeWorkshop({
      slots: { '2026-09-02': ['10:00'], '2026-09-01': ['11:00'] },
      nextSession: undefined,
    });
    expect(getSoonestKey(l, null)).toBe('2026-09-01 11:00');
    const empty = makeWorkshop({ slots: {}, defaultTime: '18:00' });
    expect(getSoonestKey(empty, null)).toBe('9999-12-31 18:00');
  });
});

describe('filterDiscoverListings', () => {
  const clay = makeWorkshop({
    slug: 'clay',
    title: 'Clay Night',
    category: 'Craft',
  });
  const walk = makeWorkshop({
    slug: 'walk',
    title: 'River Walk',
    category: 'Outdoors',
    distanceKm: 8,
    slots: { '2026-08-22': ['07:00'] },
  });
  const all = [clay, walk];

  it('returns everything for empty filters', () => {
    expect(
      filterDiscoverListings(all, '', null, EMPTY_SHEET_FILTERS),
    ).toHaveLength(2);
  });

  it('matches search text case-insensitively', () => {
    const res = filterDiscoverListings(
      all,
      '  RIVER ',
      null,
      EMPTY_SHEET_FILTERS,
    );
    expect(res.map((l) => l.slug)).toEqual(['walk']);
  });

  it('requires a slot on the selected date', () => {
    const res = filterDiscoverListings(
      all,
      '',
      '2026-08-22',
      EMPTY_SHEET_FILTERS,
    );
    expect(res.map((l) => l.slug)).toEqual(['walk']);
  });

  it('applies the near-me radius of 3 km', () => {
    const res = filterDiscoverListings(all, '', null, {
      ...EMPTY_SHEET_FILTERS,
      where: 'near-me',
    });
    expect(res.map((l) => l.slug)).toEqual(['clay']);
  });

  it('filters by category', () => {
    const res = filterDiscoverListings(all, '', null, {
      ...EMPTY_SHEET_FILTERS,
      categories: ['Outdoors'],
    });
    expect(res.map((l) => l.slug)).toEqual(['walk']);
  });

  it.each([
    ['time of day', { timeOfDay: ['Morning' as const] }],
    ['budget', { budgetTiers: ['฿' as const] }],
    ['duration', { durationBuckets: ['2+ hr' as const] }],
  ])('filters by %s', (_name, filters) => {
    const match = makeWorkshop({
      slug: 'match',
      timeOfDay: 'Morning',
      budgetTier: '฿',
      durationBucket: '2+ hr',
    });
    const res = filterDiscoverListings([clay, match], '', null, {
      ...EMPTY_SHEET_FILTERS,
      ...filters,
    });
    expect(res.map((l) => l.slug)).toEqual(['match']);
  });

  it('matches any selected category in multi-select categories and searches customCategories', () => {
    const multi = makeWorkshop({
      slug: 'multi',
      title: 'Matcha & Clay',
      category: 'Craft',
      categories: ['Craft', 'Food', 'Social'],
      customCategories: ['Matcha Whisking', 'Stoneware'],
    });
    const foodOnly = filterDiscoverListings([clay, multi], '', null, {
      ...EMPTY_SHEET_FILTERS,
      categories: ['Food'],
    });
    expect(foodOnly.map((l) => l.slug)).toEqual(['multi']);

    const byCustomSearch = filterDiscoverListings(
      [clay, multi],
      'whisking',
      null,
      EMPTY_SHEET_FILTERS,
    );
    expect(byCustomSearch.map((l) => l.slug)).toEqual(['multi']);
  });

  it('shows a Kids Listing when the Kids filter is on', () => {
    const kids = makeWorkshop({
      slug: 'kids',
      category: 'Craft',
      categories: ['Craft', 'Kids'],
    });
    const res = filterDiscoverListings([clay, kids], '', null, {
      ...EMPTY_SHEET_FILTERS,
      categories: ['Kids'],
    });
    expect(res.map((l) => l.slug)).toEqual(['kids']);
  });
});

describe('sortDiscoverListings', () => {
  const a = makeWorkshop({ slug: 'a', rating: 4, reviewCount: 5, price: 900 });
  const b = makeWorkshop({ slug: 'b', rating: 5, reviewCount: 2, price: 300 });
  const c = makeWorkshop({ slug: 'c', rating: 5, reviewCount: 9, price: 600 });

  // Each pair ties above the level under test, and every level below it favours the loser
  it.each([
    [
      'personalization score',
      { neighborhood: 'Ari', rating: 4, isHostCreated: false, reviewCount: 1 },
      {
        neighborhood: 'Sathorn',
        rating: 5,
        isHostCreated: true,
        reviewCount: 9,
      },
    ],
    [
      'rating',
      { rating: 5, isHostCreated: false, reviewCount: 1 },
      { rating: 4, isHostCreated: true, reviewCount: 9 },
    ],
    [
      'host-created',
      { isHostCreated: true, reviewCount: 1 },
      { isHostCreated: false, reviewCount: 9 },
    ],
    ['review count', { reviewCount: 9 }, { reviewCount: 1 }],
  ])('sorts for-you by %s', (_level, winner, loser) => {
    const res = sortDiscoverListings(
      [
        makeWorkshop({ slug: 'loser', ...loser }),
        makeWorkshop({ slug: 'winner', ...winner }),
      ],
      'for-you',
      null,
      { ...profile, savedAreas: ['Ari'] },
    );
    expect(res.map((l) => l.slug)).toEqual(['winner', 'loser']);
  });

  it('sorts top-rated by rating then review count', () => {
    const res = sortDiscoverListings([a, b, c], 'top-rated', null, profile);
    expect(res.map((l) => l.slug)).toEqual(['c', 'b', 'a']);
  });

  it('sorts by price and does not mutate the input', () => {
    const input = [a, b, c];
    const res = sortDiscoverListings(input, 'price-low', null, profile);
    expect(res.map((l) => l.slug)).toEqual(['b', 'c', 'a']);
    expect(input.map((l) => l.slug)).toEqual(['a', 'b', 'c']);
  });

  it('sorts soonest by slot key', () => {
    const early = makeWorkshop({
      slug: 'early',
      slots: { '2026-08-01': ['09:00'] },
    });
    const late = makeWorkshop({
      slug: 'late',
      slots: { '2026-09-01': ['09:00'] },
    });
    const res = sortDiscoverListings([late, early], 'soonest', null, profile);
    expect(res.map((l) => l.slug)).toEqual(['early', 'late']);
  });

  it.each(['for-you', 'top-rated', 'price-low', 'soonest'] as const)(
    'sorts %s with bookable first, then sold out, then no upcoming dates',
    (sortBy) => {
      const best = { neighborhood: 'Ari', rating: 5, reviewCount: 99 };
      const noDates = makeWorkshop({
        ...best,
        slug: 'no-dates',
        price: 100,
        slots: {},
        nextSlot: null,
      });
      const soldOut = makeWorkshop({
        ...best,
        slug: 'sold-out',
        price: 200,
        slots: {},
        nextSlot: { dateIso: '2026-08-01', time: '09:00' },
      });
      const bookable = makeWorkshop({
        slug: 'bookable',
        neighborhood: 'Sathorn',
        rating: 1,
        price: 900,
        slots: { '2026-09-01': ['09:00'] },
      });
      const res = sortDiscoverListings(
        [noDates, soldOut, bookable],
        sortBy,
        null,
        { ...profile, savedAreas: ['Ari'] },
      );
      expect(res.map((l) => l.slug)).toEqual([
        'bookable',
        'sold-out',
        'no-dates',
      ]);
    },
  );
});

describe('filter summaries', () => {
  it('counts active filters', () => {
    expect(countActiveFilters(EMPTY_SHEET_FILTERS)).toBe(0);
    expect(
      countActiveFilters({
        ...EMPTY_SHEET_FILTERS,
        categories: ['Craft', 'Outdoors'],
        where: 'near-me',
      }),
    ).toBe(3);
  });
});
