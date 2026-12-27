import { describe, expect, it } from 'vitest';
import { compareByTopRated } from '../../shared/utils/listingSort';
import { makeWorkshop } from './fixtures';

describe('compareByTopRated', () => {
  it('puts the higher rating first', () => {
    const list = [
      makeWorkshop({ slug: 'a', rating: 4.2 }),
      makeWorkshop({ slug: 'b', rating: 4.9 }),
    ].sort(compareByTopRated);
    expect(list.map((l) => l.slug)).toEqual(['b', 'a']);
  });

  it('breaks a rating tie with the higher review count', () => {
    const list = [
      makeWorkshop({ slug: 'a', rating: 4.5, reviewCount: 3 }),
      makeWorkshop({ slug: 'b', rating: 4.5, reviewCount: 30 }),
    ].sort(compareByTopRated);
    expect(list.map((l) => l.slug)).toEqual(['b', 'a']);
  });

  it('returns 0 when rating and review count match', () => {
    const a = makeWorkshop({ rating: 4, reviewCount: 2 });
    const b = makeWorkshop({ rating: 4, reviewCount: 2 });
    expect(compareByTopRated(a, b)).toBe(0);
  });
});
