import type { Listing } from '../types';

export function compareByTopRated(a: Listing, b: Listing): number {
  return b.rating - a.rating || b.reviewCount - a.reviewCount;
}
