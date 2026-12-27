import { useMemo } from 'react';
import type { Listing } from '../../../shared/types';
import {
  collectSessionDates,
  computeGuestSummaryStats,
  countBookingsByDate,
  countStatusBuckets,
  filterBookingsByStatus,
  searchGuestBookings,
  type GuestBooking,
  type HostStatusFilter,
} from '../../utils/hostGuestsBuckets';

interface GuestsViewInput {
  listing: Listing | null | undefined;
  allBookings: GuestBooking[];
  selectedDate: string;
  searchQuery: string;
  statusFilter: HostStatusFilter;
}

export function useHostGuestsView({
  listing,
  allBookings,
  selectedDate,
  searchQuery,
  statusFilter,
}: GuestsViewInput) {
  const sessionDates = useMemo(
    () => (listing ? collectSessionDates(listing, allBookings) : []),
    [listing, allBookings],
  );

  const sessionsForSelectedDate = useMemo(() => {
    if (!listing?.sessions || selectedDate === 'all') return [];
    return listing.sessions.filter((s) => s.dateIso === selectedDate);
  }, [listing, selectedDate]);

  const bookingCountByDate = useMemo(
    () => countBookingsByDate(allBookings),
    [allBookings],
  );

  const dateScopedBookings = useMemo(() => {
    if (selectedDate === 'all') return allBookings;
    return allBookings.filter((b) => b.date === selectedDate);
  }, [allBookings, selectedDate]);

  const summaryStats = useMemo(
    () => computeGuestSummaryStats(dateScopedBookings, listing, selectedDate),
    [dateScopedBookings, listing, selectedDate],
  );

  // Before the status filter, so the tab badges count every search match
  const searchScopedBookings = useMemo(
    () => searchGuestBookings(dateScopedBookings, searchQuery),
    [dateScopedBookings, searchQuery],
  );

  const statusCounts = useMemo(
    () => countStatusBuckets(searchScopedBookings),
    [searchScopedBookings],
  );

  const filteredBookings = useMemo(
    () => filterBookingsByStatus(searchScopedBookings, statusFilter),
    [searchScopedBookings, statusFilter],
  );

  return {
    sessionDates,
    sessionsForSelectedDate,
    bookingCountByDate,
    summaryStats,
    statusCounts,
    filteredBookings,
  };
}
