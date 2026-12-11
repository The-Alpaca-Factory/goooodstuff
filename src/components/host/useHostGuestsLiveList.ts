import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured } from '../../lib/supabase';
import type { User } from '@supabase/supabase-js';
import { fetchMyListingBySlug } from '../../services/hostListingsService';
import {
  applyHostBookingUpdate,
  fetchListingBookingsForHost,
  type HostGuestBooking,
} from '../../services/hostGuestsService';
import type { DbBookingRow } from '../../services/bookingsService';
import type { Listing } from '../../types';

interface LiveListOptions {
  slug: string | undefined;
  authLoading: boolean;
  user: User | null;
}

export function useHostGuestsLiveList({
  slug,
  authLoading,
  user,
}: LiveListOptions) {
  const [liveListing, setLiveListing] = useState<Listing | null>(null);
  const [liveBookings, setLiveBookings] = useState<HostGuestBooking[]>([]);
  const [loadingLive, setLoadingLive] = useState<boolean>(isSupabaseConfigured);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Background reloads can overlap after quick actions; only the latest may write state.
  const loadSeq = useRef(0);

  const loadLiveGuestList = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!isSupabaseConfigured || !slug) {
        setLoadingLive(false);
        return;
      }
      if (authLoading) return;
      if (!user) {
        setLiveListing(null);
        setLiveBookings([]);
        setLoadingLive(false);
        return;
      }

      if (!opts?.silent) {
        setLoadingLive(true);
      }
      setLoadError(null);
      const seq = ++loadSeq.current;

      const listingRes = await fetchMyListingBySlug(slug);
      if (seq !== loadSeq.current) return;
      if (listingRes.error) {
        setLoadError(listingRes.error);
        setLoadingLive(false);
        return;
      }

      const foundListing = listingRes.listing;
      setLiveListing(foundListing);

      if (!foundListing?.id) {
        setLiveBookings([]);
        setLoadingLive(false);
        return;
      }

      const bookingsRes = await fetchListingBookingsForHost(foundListing.id);
      if (seq !== loadSeq.current) return;
      if (bookingsRes.error) {
        setLoadError(bookingsRes.error);
      } else {
        setLiveBookings(bookingsRes.bookings);
      }

      setLoadingLive(false);
    },
    [slug, authLoading, user],
  );

  const applyBookingUpdate = useCallback((row: DbBookingRow) => {
    setLiveBookings((prev) =>
      prev.map((b) => (b.id === row.id ? applyHostBookingUpdate(b, row) : b)),
    );
  }, []);

  useEffect(() => {
    void loadLiveGuestList();
  }, [loadLiveGuestList]);

  return {
    liveListing,
    liveBookings,
    loadingLive,
    loadError,
    loadLiveGuestList,
    applyBookingUpdate,
  };
}
