import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { connectivity } from '../../lib/connectivity';
import { queryKeys } from '../../lib/queryKeys';
import { fetchPublishedListingBySlug } from '../../services/listingsService';
import type { Listing } from '../../types';

let nextReadId = 0;

// Seats must be fresh at Checkout, so the step reads on its own and never reuses the Listing page data.
// Each opened step has its own read key: a read that another screen started cannot be joined, and an old answer cannot be shown.
export function useLiveListing(slug: string | undefined) {
  const [readId] = useState(() => (nextReadId += 1));
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.checkoutListing(slug ?? '', readId),
    // A missing Listing and a failed read are the same to the step; a refresh that fails keeps the Listing on screen
    queryFn: async (context) => {
      // Only a later read is abortable: taking the signal on the first one would restart it on a remount
      let abort: AbortController | undefined;
      if (queryClient.getQueryData(context.queryKey) !== undefined) {
        // Its own controller: the request then fails with an AbortError, which is not counted as a lost connection
        abort = new AbortController();
        context.signal.addEventListener('abort', () => abort?.abort());
      }
      const { listing, error } = await fetchPublishedListingBySlug(
        slug ?? '',
        undefined,
        abort?.signal,
      );
      if (listing) return { listing, gone: false };
      // Deleted or no longer public, as against a failed read: the Listing on screen stays, marked as gone
      const shown = queryClient.getQueryData<{ listing: Listing }>(
        context.queryKey,
      );
      if (!error && shown) return { listing: shown.listing, gone: true };
      throw new Error(error ?? 'Listing not found');
    },
    enabled: Boolean(slug),
    staleTime: 0,
    gcTime: 0,
  });
  const { refetch } = query;
  const refreshListing = useCallback(async () => {
    await refetch();
  }, [refetch]);
  const hasListing = Boolean(query.data);
  // A quiet read: only over a Listing on screen, so no loader shows. It replaces a running read, which may hang or be old.
  const recheckListing = useCallback(() => {
    if (!hasListing || !connectivity.getSnapshot().online) return;
    void refetch();
  }, [hasListing, refetch]);
  // A fresh read to decide on; null when there is none to be had
  const readListing = useCallback(async () => {
    if (!hasListing || !connectivity.getSnapshot().online) return null;
    const { data, isError } = await refetch();
    return isError ? null : (data ?? null);
  }, [hasListing, refetch]);
  const cancelListingRead = useCallback(() => {
    void queryClient.cancelQueries({
      queryKey: queryKeys.checkoutListing(slug ?? '', readId),
      exact: true,
    });
  }, [queryClient, slug, readId]);

  return {
    liveListing: query.data?.listing ?? null,
    // The last read found no public Listing
    listingGone: query.data?.gone ?? false,
    refreshListing,
    recheckListing,
    readListing,
    // Changes with each read that succeeds
    readAt: query.dataUpdatedAt,
    cancelListingRead,
    // Only before the first read has finished: a later refresh keeps the form mounted
    fetchingListing: Boolean(slug) && query.isPending,
  };
}
