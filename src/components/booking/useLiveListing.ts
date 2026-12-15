import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../../lib/queryKeys';
import { fetchPublishedListingBySlug } from '../../services/listingsService';

let nextReadId = 0;

// Seats must be fresh at Checkout, so the step reads on its own and never reuses the Listing page data.
// Each opened step has its own read key: a read that another screen started cannot be joined, and an old answer cannot be shown.
export function useLiveListing(slug: string | undefined) {
  const [readId] = useState(() => (nextReadId += 1));
  const query = useQuery({
    queryKey: queryKeys.checkoutListing(slug ?? '', readId),
    // A missing Listing and a failed read are the same to the step; a refresh that fails keeps the Listing on screen
    queryFn: async () => {
      const { listing, error } = await fetchPublishedListingBySlug(slug ?? '');
      if (!listing) throw new Error(error ?? 'Listing not found');
      return listing;
    },
    enabled: Boolean(slug),
    staleTime: 0,
    gcTime: 0,
  });
  const { refetch } = query;
  const refreshListing = useCallback(async () => {
    await refetch();
  }, [refetch]);

  return {
    liveListing: query.data ?? null,
    refreshListing,
    // Only before the first read has finished: a later refresh keeps the form mounted
    fetchingListing: Boolean(slug) && query.isPending,
  };
}
