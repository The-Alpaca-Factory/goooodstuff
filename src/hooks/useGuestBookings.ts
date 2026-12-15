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
  const userId = user?.id ?? null;
  return useQuery({
    queryKey: queryKeys.userBookings(userId ?? ''),
    queryFn: async () => (await unwrapService(fetchMyBookings())).bookings,
    enabled: !authLoading && userId !== null,
    staleTime: 0,
  });
}

export function useBookingQuery(
  bookingId: string | undefined,
  options: {
    refetchInterval?: (read: { booking: LiveBooking | null }) => number | false;
  },
) {
  const { authLoading, user } = useAuthSession();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const { refetchInterval } = options;
  return useQuery({
    queryKey: queryKeys.userBooking(userId ?? '', bookingId ?? ''),
    queryFn: async () =>
      (await unwrapService(fetchBookingById(bookingId ?? ''))).booking,
    enabled: !authLoading && userId !== null && Boolean(bookingId),
    staleTime: 0,
    // The list holds the same columns and mapping as a single Booking, so a row can stand in until the read returns
    initialData: () =>
      queryClient
        .getQueryData<LiveBooking[]>(queryKeys.userBookings(userId ?? ''))
        ?.find((b) => b.id === bookingId),
    initialDataUpdatedAt: () =>
      queryClient.getQueryState(queryKeys.userBookings(userId ?? ''))
        ?.dataUpdatedAt,
    refetchInterval: refetchInterval
      ? (query) => refetchInterval({ booking: query.state.data ?? null })
      : false,
  });
}

// One prefix covers the list and every single Booking, so a write refreshes both
export function useInvalidateBookings() {
  const { user } = useAuthSession();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  return () =>
    userId
      ? queryClient.invalidateQueries({
          queryKey: queryKeys.userBookings(userId),
        })
      : Promise.resolve();
}
