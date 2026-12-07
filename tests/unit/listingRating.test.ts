import { describe, expect, it } from 'vitest';
import {
  averageRatingOverride,
  resolveDisplayedRating,
} from '../../src/utils/listingRating';

describe('resolveDisplayedRating', () => {
  const listing = { id: 'l1', rating: 4.5, reviewCount: 10 };

  it('uses the listing values without an override', () => {
    expect(resolveDisplayedRating(listing, null)).toEqual({
      rating: 4.5,
      reviewCount: 10,
    });
  });

  it('uses the override for the same listing', () => {
    expect(
      resolveDisplayedRating(listing, {
        listingId: 'l1',
        rating: 4.8,
        reviewCount: 11,
      }),
    ).toEqual({ rating: 4.8, reviewCount: 11 });
  });

  it('ignores an override for another listing', () => {
    expect(
      resolveDisplayedRating(listing, {
        listingId: 'other',
        rating: 1,
        reviewCount: 1,
      }),
    ).toEqual({ rating: 4.5, reviewCount: 10 });
  });
});

describe('averageRatingOverride', () => {
  it('returns null for no reviews', () => {
    expect(averageRatingOverride('l1', [])).toBeNull();
  });

  it('rounds the average to two decimals', () => {
    expect(
      averageRatingOverride('l1', [
        { rating: 5 },
        { rating: 4 },
        { rating: 4 },
      ]),
    ).toEqual({ listingId: 'l1', rating: 4.33, reviewCount: 3 });
  });
});
