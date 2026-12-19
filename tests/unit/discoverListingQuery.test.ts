import { describe, expect, it } from 'vitest';
import { EMPTY_SHEET_FILTERS } from '../../src/utils/discoverFilters';
import {
  countActiveFilters,
  filterDiscoverListings,
  getSoonestKey,
  sortDiscoverListings,
  summarizeCategories,
} from '../../src/utils/discoverListingQuery';
import type { UserProfile } from '../../src/types';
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
});

describe('sortDiscoverListings', () => {
  const a = makeWorkshop({ slug: 'a', rating: 4, reviewCount: 5, price: 900 });
  const b = makeWorkshop({ slug: 'b', rating: 5, reviewCount: 2, price: 300 });
  const c = makeWorkshop({ slug: 'c', rating: 5, reviewCount: 9, price: 600 });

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

  it('summarizes categories', () => {
    expect(summarizeCategories([])).toBe('All listings');
    expect(summarizeCategories(['Craft'])).toBe('Craft');
    expect(summarizeCategories(['Craft', 'Outdoors'])).toBe('Craft, Outdoors');
  });
});
