import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '../store/auth';
import { queryKeys } from '../lib/queryKeys';
import { unwrapService } from '../lib/queryResult';
import { ownRead } from '../lib/ownRead';
import {
  fetchBookingById,
  fetchBookingHostContact,
  fetchMyBookings,
  type LiveBooking,
} from '../services/bookingsService';
import {
  saveBookingListOffline,
  saveBookingOffline,
} from '../services/offlineBookingsSync';
import { countBookingsByTab } from '../utils/bookingsList';

// Stale time 0: Booking Status matters more than saving a request, so a cached Booking shows while a fresh read runs
export function useMyBookingsQuery() {
  const { authLoading, user } = useAuthSession();
  const userId = user?.id ?? null;
  return useQuery({
    queryKey: queryKeys.userBookings(userId ?? ''),
    queryFn: async (context) => {
      const { bookings } = await unwrapService(
        ownRead(context, () => fetchMyBookings()),
      );
      if (userId) void saveBookingListOffline(userId, bookings);
      return bookings;
    },
    enabled: !authLoading && userId !== null,
    staleTime: 0,
  });
}

// The tab counts of My Bookings; null until a read succeeds, so no wrong 0 shows
export function useBookingTabCounts() {
  const { data } = useMyBookingsQuery();
  return data ? countBookingsByTab(data) : null;
}

export function useBookingQuery(
  bookingId: string | undefined,
  options: {
    refetchInterval?: (read: {
      booking: LiveBooking | null;
      failed: boolean;
      dataUpdatedAt: number;
    }) => number | false;
  },
) {
  const { authLoading, user } = useAuthSession();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const { refetchInterval } = options;
  const query = useQuery({
    queryKey: queryKeys.userBooking(userId ?? '', bookingId ?? ''),
    queryFn: async (context) => {
      const { booking } = await unwrapService(
        ownRead(context, () => fetchBookingById(bookingId ?? '')),
      );
      if (userId && bookingId) {
        void saveBookingOffline(userId, bookingId, booking);
      }
      return booking;
    },
    enabled: !authLoading && userId !== null && Boolean(bookingId),
    staleTime: 0,
    refetchInterval: refetchInterval
      ? (query) =>
          refetchInterval({
            booking: query.state.data ?? null,
            failed: query.state.status === 'error',
            dataUpdatedAt: query.state.dataUpdatedAt,
          })
      : false,
  });

  // The list holds the same columns and mapping as a single Booking. Whichever was read later stands in before this visit's first read, so an older
  // single entry never beats a newer list; after it, the single read wins (a list that answers late may be older). Nothing is written to the cache: a read that was cancelled or whose User left cannot leave a trace.
  const list = queryClient.getQueryState<LiveBooking[]>(
    queryKeys.userBookings(userId ?? ''),
  );
  const row = list?.data?.find((b) => b.id === bookingId);
  if (
    row &&
    list &&
    !query.isFetchedAfterMount &&
    list.dataUpdatedAt > query.dataUpdatedAt
  ) {
    return {
      ...query,
      data: row,
      dataUpdatedAt: list.dataUpdatedAt,
      isPending: false,
    };
  }
  return query;
}

export function useBookingHostContactQuery(
  bookingId: string | undefined,
  enabled: boolean,
) {
  const { authLoading, user } = useAuthSession();
  const userId = user?.id ?? null;
  return useQuery({
    queryKey: queryKeys.bookingHostContact(userId ?? '', bookingId ?? ''),
    queryFn: async (context) => {
      const { hostContact, error } = await ownRead(context, () =>
        fetchBookingHostContact(bookingId ?? ''),
      );
      if (error) return null;
      return hostContact;
    },
    enabled: !authLoading && userId !== null && Boolean(bookingId) && enabled,
    retry: false,
  });
}

// One prefix covers the list and every single Booking, so a write refreshes both. The cancel starts at once, before the first await.
export function useInvalidateBookings() {
  const { user } = useAuthSession();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  // Cancel first: a read that began before the write would otherwise answer with the old status and be joined by the next mount
  return async () => {
    if (!userId) return;
    const queryKey = queryKeys.userBookings(userId);
    await queryClient.cancelQueries({ queryKey });
    await queryClient.invalidateQueries({ queryKey });
  };
}
