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
  bookingHostContact: (userId: string, bookingId: string) =>
    [...user(userId), 'bookings', bookingId, 'hostContact'] as const,
  hostStudio: (userId: string) => [...user(userId), 'host', 'studio'] as const,
  hostScheduleStyle: (userId: string, studioId: string) =>
    [...user(userId), 'host', 'scheduleStyle', studioId] as const,
  hostListings: (userId: string) =>
    [...user(userId), 'host', 'listings'] as const,
  hostListing: (userId: string, slug: string) =>
    [...user(userId), 'host', 'listing', slug.trim()] as const,
  // Prefix of every Listing the Host opened by slug.
  hostListingScope: (userId: string) =>
    [...user(userId), 'host', 'listing'] as const,
  hostBookingSummaries: (userId: string, studioId: string) =>
    [...user(userId), 'host', 'bookingSummaries', studioId] as const,
  hostGuestBookings: (userId: string, listingId: string) =>
    [...user(userId), 'host', 'guests', 'bookings', listingId] as const,
  // Prefix of every Guest List read of this Host.
  hostGuestScope: (userId: string) =>
    [...user(userId), 'host', 'guests'] as const,
  adminStudioQueue: (userId: string) =>
    [...user(userId), 'admin', 'studioQueue'] as const,
  userSavedListings: (userId: string) =>
    [...user(userId), 'savedListings'] as const,
  signInIdentities: (userId: string) =>
    [...user(userId), 'signInIdentities'] as const,
  aiCredits: (userId: string) => [...user(userId), 'aiCredits'] as const,
  // Memory only, never fetched: the last Schedule Import result, gone on sign-out with the other User keys
  lastScheduleImport: (userId: string) =>
    [...user(userId), 'lastScheduleImport'] as const,
  // Memory only: when a request was last left unanswered, so its AI Credit may still be held
  scheduleImportLeft: (userId: string) =>
    [...user(userId), 'scheduleImportLeft'] as const,
  // A signed link to a Static PromptPay QR image: never persisted or logged
  qrLink: (userId: string, reference: string) =>
    [...user(userId), 'qrLink', reference] as const,
  reviewEligibility: (userId: string, listingId: string) =>
    [...user(userId), 'reviewEligibility', listingId] as const,
  // Prefix of the list and the unread count: #562 invalidates it after a read.
  userNotificationsScope: (userId: string) =>
    [...user(userId), 'notifications'] as const,
  userNotifications: (userId: string) =>
    [...user(userId), 'notifications', 'list'] as const,
  userUnreadNotificationCount: (userId: string) =>
    [...user(userId), 'notifications', 'unreadCount'] as const,
  // Signed in, the flags sit under the User so sign-out clears them; signed out, one shared anonymous entry.
  featureFlags: (userId: string | null) =>
    userId
      ? ([...user(userId), 'featureFlags'] as const)
      : (['featureFlags', 'anonymous'] as const),
  discoverListings: () => ['listings', 'discover'] as const,
  savedListings: (slugs: readonly string[]) =>
    ['listings', 'saved', [...slugs].sort()] as const,
  // Prefix of every Saved Listings read
  allSavedListings: () => ['listings', 'saved'] as const,
  listing: (slug: string) => ['listings', 'detail', slug.trim()] as const,
  studioSchedule: (slug: string) =>
    ['listings', 'studioSchedule', slug.trim()] as const,
  listingReviews: (slug: string) =>
    ['listings', 'reviews', slug.trim()] as const,
  // Prefixes of every Listing page read, for an invalidation that does not know the slug
  listingDetails: () => ['listings', 'detail'] as const,
  allListingReviews: () => ['listings', 'reviews'] as const,
  // One read per opened Checkout step: no other read can be joined, so the first answer is always fresh
  checkoutListing: (slug: string, readId: number, payerId = '') =>
    ['listings', 'checkout', slug.trim(), readId, payerId] as const,
};
