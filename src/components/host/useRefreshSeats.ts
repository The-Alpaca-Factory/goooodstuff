import { useCallback } from 'react';
import { invalidateListingCache } from '../../services/listingPrefetch';

// After a Host action that changes Seats: Discover and the Listing page read again on their next visit
export function useRefreshSeats(listingSlug?: string) {
  return useCallback(() => invalidateListingCache(listingSlug), [listingSlug]);
}
