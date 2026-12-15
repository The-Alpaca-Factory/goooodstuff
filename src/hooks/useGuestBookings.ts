import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '../store/auth';
import { queryKeys } from '../lib/queryKeys';
import { unwrapService } from '../lib/queryResult';
import {
  fetchBookingById,
  fetchMyBookings,
  type LiveBooking,
} from '../services/bookingsService';

// Stale time 0: Booking Status matters more than saving a request, so a cached Booking shows while a fresh read runs
export function useMyBookingsQuery() {
  const { authLoading, user } = useAuthSession();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  return useQuery({
    queryKey: queryKeys.userBookings(userId ?? ''),
    queryFn: async () => {
      const startedAt = Date.now();
      const { bookings } = await unwrapService(fetchMyBookings());
      for (const booking of bookings) {
        const key = queryKeys.userBooking(userId ?? '', booking.id);
        const known = queryClient.getQueryState(key)?.dataUpdatedAt ?? 0;
        // A single read that answered after this list read began is newer: keep it
        if (known <= startedAt) queryClient.setQueryData(key, booking);
      }
      return bookings;
    },
    enabled: !authLoading && userId !== null,
    staleTime: 0,
  });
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
  const { refetchInterval } = options;
  return useQuery({
    queryKey: queryKeys.userBooking(userId ?? '', bookingId ?? ''),
    queryFn: async () =>
      (await unwrapService(fetchBookingById(bookingId ?? ''))).booking,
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
