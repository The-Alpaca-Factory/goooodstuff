import type { Listing } from '../types';

export function compareByTopRated(a: Listing, b: Listing): number {
  return b.rating - a.rating || b.reviewCount - a.reviewCount;
}

function availabilityRank(listing: Listing): number {
  if (Object.values(listing.slots).some((times) => times.length > 0)) return 0;
  return listing.nextSlot ? 1 : 2;
}

/** Bookable Listings first, then sold out, then those with no upcoming dates */
export function compareByAvailability(a: Listing, b: Listing): number {
  return availabilityRank(a) - availabilityRank(b);
}
