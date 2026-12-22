import { queryOptions } from '@tanstack/react-query';
import { queryKeys } from '../lib/queryKeys';
import { unwrapService } from '../lib/queryResult';
import {
  fetchListingsBySlugs,
  fetchPublishedListings,
} from './listingsService';
import { readInjectedListings, takeEarlyListings } from './prefetchedListings';

async function loadDiscoverListings() {
  const early = await takeEarlyListings()?.catch(() => null);
  if (early) return { listings: early };
  return unwrapService(fetchPublishedListings());
}

// Loaded once per app session: only an invalidation makes the cards stale, so they do not move while a Guest scrolls.
export function discoverListingsQueryOptions() {
  return queryOptions({
    queryKey: queryKeys.discoverListings(),
    queryFn: loadDiscoverListings,
    initialData: () => {
      const listings = readInjectedListings();
      return listings ? { listings } : undefined;
    },
    staleTime: Infinity,
    // A dropped entry would start again from the old rows in the HTML
    gcTime: Infinity,
  });
}

export function savedListingsQueryOptions(slugs: readonly string[]) {
  return queryOptions({
    queryKey: queryKeys.savedListings(slugs),
    queryFn: () => unwrapService(fetchListingsBySlugs([...slugs])),
    enabled: slugs.length > 0,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}
