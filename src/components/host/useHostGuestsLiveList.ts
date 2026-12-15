import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import { fetchMyListingBySlug } from '../../services/hostListingsService';
import {
  applyHostBookingUpdate,
  fetchListingBookingsForHost,
  type HostGuestBooking,
} from '../../services/hostGuestsService';
import type { DbBookingRow } from '../../services/bookingsService';
import { queryKeys } from '../../lib/queryKeys';
import { unwrapService } from '../../lib/queryResult';

interface LiveListOptions {
  slug: string | undefined;
  authLoading: boolean;
  user: User | null;
}

interface ListingData {
  listing: Awaited<ReturnType<typeof fetchMyListingBySlug>>['listing'];
}

interface BookingsData {
  bookings: HostGuestBooking[];
}

export function useHostGuestsLiveList({
  slug,
  authLoading,
  user,
}: LiveListOptions) {
  const client = useQueryClient();
  const userId = user?.id;
  const listingEnabled = Boolean(slug) && !authLoading && Boolean(userId);
  const listingKey = queryKeys.hostListing(userId ?? '', slug ?? '');

  const listingQuery = useQuery<ListingData>({
    queryKey: listingKey,
    queryFn: () => unwrapService(fetchMyListingBySlug(slug ?? '')),
    enabled: listingEnabled,
    staleTime: 0,
  });
  const liveListing = listingQuery.data?.listing ?? null;
  const listingId = liveListing?.id;

  const bookingsKey = queryKeys.hostGuestBookings(
    userId ?? '',
    listingId ?? '',
  );
  const bookingsQuery = useQuery<BookingsData>({
    queryKey: bookingsKey,
    queryFn: () => unwrapService(fetchListingBookingsForHost(listingId ?? '')),
    enabled: listingEnabled && Boolean(listingId),
    staleTime: 0,
  });
  const liveBookings = bookingsQuery.data?.bookings ?? [];

  // Retry shows the loading screen; silent reloads do not.
  const [retrying, setRetrying] = useState(false);
  const loadingLive =
    retrying ||
    (listingEnabled &&
      (listingQuery.isPending ||
        (Boolean(listingId) && bookingsQuery.isPending)));

  const loadError =
    listingQuery.error?.message ?? bookingsQuery.error?.message ?? null;

  const loadLiveGuestList = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!listingEnabled || !userId || !slug) return;
      if (!opts?.silent) setRetrying(true);
      try {
        await client.invalidateQueries({
          queryKey: queryKeys.hostListing(userId, slug),
          exact: true,
        });
        const freshId = client.getQueryData<ListingData>(
          queryKeys.hostListing(userId, slug),
        )?.listing?.id;
        if (freshId) {
          await client.invalidateQueries({
            queryKey: queryKeys.hostGuestBookings(userId, freshId),
            exact: true,
          });
        }
      } finally {
        if (!opts?.silent) setRetrying(false);
      }
    },
    [client, listingEnabled, userId, slug],
  );

  // Cancel reads in flight first so an older response cannot bring the old status back.
  const applyBookingUpdate = useCallback(
    async (row: DbBookingRow) => {
      if (!userId || !listingId) return;
      const key = queryKeys.hostGuestBookings(userId, listingId);
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData<BookingsData>(
        key,
        (prev) =>
          prev && {
            ...prev,
            bookings: prev.bookings.map((b) =>
              b.id === row.id ? applyHostBookingUpdate(b, row) : b,
            ),
          },
      );
    },
    [client, userId, listingId],
  );

  return {
    liveListing,
    liveBookings,
    loadingLive,
    loadError,
    loadLiveGuestList,
    applyBookingUpdate,
  };
}
