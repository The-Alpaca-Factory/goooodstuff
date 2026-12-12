import { isLiveBooking } from '../services/bookingsService';
import type { HostGuestBooking } from '../services/hostGuestsService';
import type { Booking, Listing, Session } from '../types';

export type HostStatusFilter =
  | 'all'
  | 'pending'
  | 'confirmed'
  | 'checked_in'
  | 'refund_pending'
  | 'rejected_cancelled';

export type GuestBooking = Booking | HostGuestBooking;

export const STATUS_FILTERS: Array<{ id: HostStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'checked_in', label: 'Checked In' },
  { id: 'refund_pending', label: 'Refund Pending' },
  { id: 'rejected_cancelled', label: 'Rejected / Cancelled' },
];

export function classifyBookingBucket(
  booking: GuestBooking,
): Exclude<HostStatusFilter, 'all'> {
  if (isLiveBooking(booking)) {
    switch (booking.dbStatus) {
      case 'pending_verification':
        return 'pending';
      case 'confirmed':
        return 'confirmed';
      case 'checked_in':
        return 'checked_in';
      case 'cancelled_refund_pending':
        return 'refund_pending';
      case 'rejected':
      case 'refunded':
      case 'cancelled':
        return 'rejected_cancelled';
    }
  }
  if (booking.status === 'completed') return 'checked_in';
  if (booking.status === 'cancelled') return 'rejected_cancelled';
  return 'confirmed';
}

export function isBookingOverdue(booking: GuestBooking): boolean {
  return 'isOverdueSlip' in booking && Boolean(booking.isOverdueSlip);
}

export function collectSessionDates(
  listing: Listing,
  bookings: GuestBooking[],
): string[] {
  const dateSet = new Set<string>(Object.keys(listing.slots));
  if (Array.isArray(listing.sessions)) {
    for (const s of listing.sessions) {
      if (s.dateIso) {
        dateSet.add(s.dateIso);
      }
    }
  }
  for (const b of bookings) {
    if (b.date) dateSet.add(b.date);
  }
  return Array.from(dateSet).sort();
}

export function countBookingsByDate(
  bookings: GuestBooking[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const b of bookings) {
    counts[b.date] = (counts[b.date] ?? 0) + 1;
  }
  return counts;
}

export function countSessionAffectedBookings(
  session: Session,
  bookings: HostGuestBooking[],
): number {
  return bookings.filter(
    (b) =>
      b.sessionId === session.id &&
      (b.dbStatus === 'confirmed' || b.dbStatus === 'pending_verification'),
  ).length;
}

export function computeGuestSummaryStats(
  bookings: GuestBooking[],
  listing: Listing | null | undefined,
  selectedDate: string,
) {
  let bookedSeats = 0;
  let checkedInBookings = 0;
  let revenue = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let refundPendingCount = 0;

  for (const b of bookings) {
    const bucket = classifyBookingBucket(b);
    if (bucket !== 'rejected_cancelled' && bucket !== 'refund_pending') {
      bookedSeats += b.adults + b.youths;
      revenue += b.totalPrice;
    }
    if (bucket === 'checked_in') {
      checkedInBookings += 1;
    }
    if (bucket === 'pending') {
      pendingCount += 1;
      if (isBookingOverdue(b)) {
        overdueCount += 1;
      }
    }
    if (bucket === 'refund_pending') {
      refundPendingCount += 1;
    }
  }

  let capacityForScope = listing?.maxGroupSize ?? 0;
  if (listing?.sessions && listing.sessions.length > 0) {
    const relevantSessions = listing.sessions.filter(
      (s) =>
        s.status !== 'cancelled' &&
        (selectedDate === 'all' || s.dateIso === selectedDate),
    );
    if (relevantSessions.length > 0) {
      capacityForScope = relevantSessions.reduce(
        (sum, s) => sum + s.capacity,
        0,
      );
    }
  }

  return {
    bookedSeats,
    capacityForScope,
    checkedInBookings,
    revenue,
    pendingCount,
    overdueCount,
    refundPendingCount,
  };
}

export type GuestSummaryStats = ReturnType<typeof computeGuestSummaryStats>;

export function searchGuestBookings(
  bookings: GuestBooking[],
  searchQuery: string,
): GuestBooking[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return bookings;
  return bookings.filter((b) => {
    const haystack = [
      b.guestName,
      b.ticketCode,
      b.guestContact,
      b.guestEmail,
      b.guestPhone,
      b.guestNote,
      b.notes,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function countStatusBuckets(bookings: GuestBooking[]) {
  let pending = 0;
  let overduePending = 0;
  let confirmed = 0;
  let checked_in = 0;
  let refund_pending = 0;
  let rejected_cancelled = 0;

  for (const b of bookings) {
    const bucket = classifyBookingBucket(b);
    if (bucket === 'pending') {
      pending += 1;
      if (isBookingOverdue(b)) overduePending += 1;
    } else if (bucket === 'confirmed') {
      confirmed += 1;
    } else if (bucket === 'checked_in') {
      checked_in += 1;
    } else if (bucket === 'refund_pending') {
      refund_pending += 1;
    } else {
      rejected_cancelled += 1;
    }
  }

  return {
    all: bookings.length,
    pending,
    overduePending,
    confirmed,
    checked_in,
    refund_pending,
    rejected_cancelled,
  };
}

export type StatusCounts = ReturnType<typeof countStatusBuckets>;

export function filterBookingsByStatus(
  bookings: GuestBooking[],
  statusFilter: HostStatusFilter,
): GuestBooking[] {
  const scoped =
    statusFilter === 'all'
      ? bookings
      : bookings.filter((b) => classifyBookingBucket(b) === statusFilter);
  return sortFraudFirst(scoped);
}

// Array.prototype.sort is stable, so the rest keeps its order
function sortFraudFirst(bookings: GuestBooking[]): GuestBooking[] {
  const isFraud = (b: GuestBooking) =>
    isLiveBooking(b) &&
    b.dbStatus === 'pending_verification' &&
    b.slipCheck?.status === 'fraud';
  if (!bookings.some(isFraud)) return bookings;
  return [...bookings].sort((a, b) => Number(isFraud(b)) - Number(isFraud(a)));
}
