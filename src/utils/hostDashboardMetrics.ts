import type { Booking, Listing } from '../types';

export type HostStatusFilter = 'all' | 'published' | 'paused';

export interface HostGuestMetrics {
  bookedGuests: number;
  checkedInGuests: number;
  pendingSlipsCount: number;
  overdueSlipsCount: number;
}

export interface HostLiveSummary {
  bookedSeats?: number;
  checkedInSeats?: number;
  pendingSlipsCount?: number;
  overdueSlipsCount?: number;
}

export function getCancellationChipLabel(listing: Listing): string {
  if (
    listing.cancellationPolicyCode === 'non_refundable' ||
    /non-refundable/i.test(listing.cancellationPolicy)
  ) {
    return 'Non-refundable';
  }
  return '24h free cancel';
}

export function countListingsByStatus(listings: Listing[]) {
  const published = listings.filter((w) => w.status !== 'paused').length;
  const paused = listings.filter((w) => w.status === 'paused').length;
  return { all: listings.length, published, paused };
}

export function filterListingsByStatus(
  listings: Listing[],
  filter: HostStatusFilter,
): Listing[] {
  if (filter === 'all') return listings;
  if (filter === 'published') {
    return listings.filter((w) => w.status !== 'paused');
  }
  return listings.filter((w) => w.status === 'paused');
}

export function getLiveGuestMetrics(
  listing: Listing,
  liveSummary: HostLiveSummary | undefined,
): HostGuestMetrics {
  const bookedFromSessions = Array.isArray(listing.sessions)
    ? listing.sessions.reduce((sum, s) => sum + (s.bookedSeats || 0), 0)
    : 0;
  return {
    bookedGuests: liveSummary?.bookedSeats ?? bookedFromSessions,
    checkedInGuests: liveSummary?.checkedInSeats ?? 0,
    pendingSlipsCount: liveSummary?.pendingSlipsCount ?? 0,
    overdueSlipsCount: liveSummary?.overdueSlipsCount ?? 0,
  };
}

export function getLocalGuestMetrics(bookings: Booking[]): HostGuestMetrics {
  let bookedGuests = 0;
  let checkedInGuests = 0;

  for (const b of bookings) {
    if (b.status === 'cancelled') continue;
    const count = b.adults + b.youths;
    bookedGuests += count;
    if (b.checkedIn || b.status === 'completed') {
      checkedInGuests += count;
    }
  }

  return {
    bookedGuests,
    checkedInGuests,
    pendingSlipsCount: 0,
    overdueSlipsCount: 0,
  };
}
