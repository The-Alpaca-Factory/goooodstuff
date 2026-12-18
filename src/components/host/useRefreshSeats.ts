import { useCallback } from 'react';
import { invalidateListingCache } from '../../services/listingPrefetch';
import { useAppStore } from '../../store/appStore';

// After a Host action that changes Seats: Discover re-reads and the Listing page reads again on its next visit
export function useRefreshSeats(listingSlug?: string) {
  const { refreshLoadedListings } = useAppStore();
  return useCallback(() => {
    invalidateListingCache(listingSlug);
    void refreshLoadedListings();
  }, [listingSlug, refreshLoadedListings]);
}
