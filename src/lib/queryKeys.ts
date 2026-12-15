import type { QueryKey } from '@tanstack/react-query';

// Every key under this prefix holds one User's data and has the User ID second, so one call removes it.
const USER_SCOPE = 'user';

const user = (userId: string) => [USER_SCOPE, userId] as const;

export function isUserScopedKey(key: QueryKey): boolean {
  return key[0] === USER_SCOPE;
}

export function userIdOfKey(key: QueryKey): unknown {
  return key[1];
}

export const queryKeys = {
  // One prefix for the list and each Booking: invalidate it all, or pass exact: true for the list only.
  userBookings: (userId: string) => [...user(userId), 'bookings'] as const,
  userBooking: (userId: string, bookingId: string) =>
    [...user(userId), 'bookings', bookingId] as const,
  hostStudio: (userId: string) => [...user(userId), 'host', 'studio'] as const,
  hostListings: (userId: string) =>
    [...user(userId), 'host', 'listings'] as const,
  hostListing: (userId: string, slug: string) =>
    [...user(userId), 'host', 'listing', slug.trim()] as const,
  hostBookingSummaries: (userId: string, studioId: string) =>
    [...user(userId), 'host', 'bookingSummaries', studioId] as const,
  hostGuestBookings: (userId: string, listingId: string) =>
    [...user(userId), 'host', 'guests', 'bookings', listingId] as const,
  adminStudioQueue: (userId: string) =>
    [...user(userId), 'admin', 'studioQueue'] as const,
  reviewEligibility: (userId: string, slug: string) =>
    [...user(userId), 'reviewEligibility', slug.trim()] as const,
  discoverListings: () => ['listings', 'discover'] as const,
  savedListings: (slugs: readonly string[]) =>
    ['listings', 'saved', [...slugs].sort()] as const,
  listing: (slug: string) => ['listings', 'detail', slug.trim()] as const,
  listingReviews: (slug: string) =>
    ['listings', 'reviews', slug.trim()] as const,
};
