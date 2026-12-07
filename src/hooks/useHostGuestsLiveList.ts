import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import type { useAuth } from '../store/auth';
import { fetchMyListingBySlug } from '../services/hostListingsService';
import {
  fetchListingBookingsForHost,
  type HostGuestBooking,
} from '../services/hostGuestsService';
import type { Listing } from '../types';

interface LiveListOptions {
  slug: string | undefined;
  authLoading: boolean;
  user: ReturnType<typeof useAuth>['user'];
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

      const listingRes = await fetchMyListingBySlug(slug);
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
      if (bookingsRes.error) {
        setLoadError(bookingsRes.error);
      } else {
        setLiveBookings(bookingsRes.bookings);
      }

      setLoadingLive(false);
    },
    [slug, authLoading, user]
  );

  useEffect(() => {
    void loadLiveGuestList();
  }, [loadLiveGuestList]);

  return {
    liveListing,
    liveBookings,
    loadingLive,
    loadError,
    loadLiveGuestList,
  };
}
