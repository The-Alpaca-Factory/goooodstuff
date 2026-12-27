import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import {
  fetchMyListingBySlug,
  type FetchMyListingResult,
} from '../../services/hostListingsService';
import {
  applyHostBookingUpdate,
  fetchListingBookingsForHost,
  type HostGuestBooking,
} from '../../services/hostGuestsService';
import type { DbBookingRow } from '../../services/bookingsService';
import { queryKeys } from '../../lib/queryKeys';
import { unwrapService } from '../../lib/queryResult';
import { ownRead } from '../../lib/ownRead';
import type { Session } from '../../../shared/types';

interface LiveListOptions {
  slug: string | undefined;
  authLoading: boolean;
  user: User | null;
}

type ListingData = Omit<FetchMyListingResult, 'error'>;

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
    queryFn: (context) =>
      unwrapService(ownRead(context, () => fetchMyListingBySlug(slug ?? ''))),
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
    queryFn: (context) =>
      unwrapService(
        ownRead(context, () => fetchListingBookingsForHost(listingId ?? '')),
      ),
    enabled: listingEnabled && Boolean(listingId),
    staleTime: 0,
  });
  const liveBookings = bookingsQuery.data?.bookings ?? [];

  // Retry shows the loading screen; silent reloads do not. The slug keeps a hung Retry from holding another Listing.
  const [retryingSlug, setRetryingSlug] = useState<string | null>(null);
  const loadingLive =
    (slug !== undefined && retryingSlug === slug) ||
    (listingEnabled &&
      (listingQuery.isPending ||
        (Boolean(listingId) && bookingsQuery.isPending)));

  const loadError =
    listingQuery.error?.message ?? bookingsQuery.error?.message ?? null;

  const loadLiveGuestList = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!listingEnabled || !userId || !slug) return;
      if (!opts?.silent) setRetryingSlug(slug);
      try {
        // Without data, invalidate would join a read already in flight, which may predate this action.
        const listingFilter = {
          queryKey: queryKeys.hostListing(userId, slug),
          exact: true,
        };
        await client.cancelQueries(listingFilter);
        await client.invalidateQueries(listingFilter);
        const freshId = client.getQueryData<ListingData>(
          queryKeys.hostListing(userId, slug),
        )?.listing?.id;
        if (freshId) {
          const bookingsFilter = {
            queryKey: queryKeys.hostGuestBookings(userId, freshId),
            exact: true,
          };
          await client.cancelQueries(bookingsFilter);
          await client.invalidateQueries(bookingsFilter);
        }
      } finally {
        if (!opts?.silent) setRetryingSlug((s) => (s === slug ? null : s));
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

  // The server decides Open or Full, so show its row without waiting for the reload.
  const applySessionUpdate = useCallback(
    async (session: Session) => {
      if (!userId || !slug) return;
      const key = queryKeys.hostListing(userId, slug);
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData<ListingData>(key, (prev) => {
        if (!prev?.listing) return prev;
        const sessions = prev.listing.sessions?.map((s) =>
          s.id === session.id ? session : s,
        );
        return { ...prev, listing: { ...prev.listing, sessions } };
      });
    },
    [client, userId, slug],
  );

  return {
    liveListing,
    liveBookings,
    loadingLive,
    loadError,
    loadLiveGuestList,
    applyBookingUpdate,
    applySessionUpdate,
  };
}
