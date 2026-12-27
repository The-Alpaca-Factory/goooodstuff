import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  notifyManager,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { queryKeys } from '../lib/queryKeys';
import {
  discoverListingsQueryOptions,
  savedListingsQueryOptions,
} from '../services/listingCardQueries';
import type { SavedSlice } from '../store/appStore';
import type { Listing } from '../../shared/types';

type SavedData = { listings: Listing[] };

function cachedSavedReads(client: QueryClient) {
  return client
    .getQueryCache()
    .findAll({ queryKey: queryKeys.allSavedListings() })
    .map(({ queryKey, state }) => ({
      slugs: queryKey[2] as string[],
      data: state.data as SavedData | undefined,
      usable: !state.isInvalidated,
      updatedAt: state.dataUpdatedAt,
    }))
    .filter((read) => read.data);
}

// Removing a Saved Listing needs no request: an earlier read already covers the slugs that are left
function findCoveringRead(client: QueryClient, slugs: string[]) {
  return cachedSavedReads(client).find(
    (read) => read.usable && slugs.every((slug) => read.slugs.includes(slug)),
  );
}

function pickCached(client: QueryClient, slugs: string[]): SavedData {
  const bySlug = new Map<string, Listing>();
  cachedSavedReads(client)
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .forEach((read) =>
      read.data?.listings.forEach((l) => bySlug.set(l.slug, l)),
    );
  return {
    listings: slugs.flatMap((slug) => bySlug.get(slug) ?? []),
  };
}

// The Saved Listings in saved order. Reads the Discover list from the cache and requests only what it lacks.
// `loading` and `failed` are true only while there is nothing to show.
// An unread account list shows no cards: a partial list must not look complete.
export function useSavedListings(
  savedSlugs: string[],
  status: SavedSlice['savedStatus'] = 'ready',
  retryList?: () => void,
): {
  listings: Listing[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
} {
  const client = useQueryClient();
  const discover = useQuery({
    ...discoverListingsQueryOptions(),
    enabled: false,
  });
  const discoverListings = discover.data?.listings;
  // An invalidated list waits for Discover to open, so its cards may be old and are read by slug here
  const discoverOutdated = useSyncExternalStore(
    useCallback(
      // Batched: a render can add a query to the cache, and React must not be updated during it
      (onChange: () => void) =>
        client.getQueryCache().subscribe(notifyManager.batchCalls(onChange)),
      [client],
    ),
    () =>
      client.getQueryState(queryKeys.discoverListings())?.isInvalidated ??
      false,
  );

  const missing = useMemo(() => {
    const known = new Set(
      discoverOutdated ? [] : discoverListings?.map((l) => l.slug),
    );
    return savedSlugs.filter((slug) => !known.has(slug));
  }, [savedSlugs, discoverListings, discoverOutdated]);

  const options = savedListingsQueryOptions(missing);
  const saved = useQuery({
    ...options,
    enabled: missing.length > 0 && !discover.isLoading,
    initialData: () => {
      const read = findCoveringRead(client, missing);
      return (
        read?.data && {
          listings: read.data.listings.filter((l) => missing.includes(l.slug)),
        }
      );
    },
    placeholderData: () => pickCached(client, missing),
  });
  // A failed first read of a new set has no data and no placeholder, so the cards of earlier reads stay
  const savedListings = useMemo(
    () =>
      (saved.data ?? (saved.isError ? pickCached(client, missing) : undefined))
        ?.listings,
    [client, missing, saved.data, saved.isError],
  );
  const answered = saved.isSuccess && !saved.isPlaceholderData;

  const listings = useMemo(() => {
    const bySlug = new Map(discoverListings?.map((l) => [l.slug, l]));
    // A Listing that the newer read did not return is gone
    if (answered) missing.forEach((slug) => bySlug.delete(slug));
    savedListings?.forEach((l) => bySlug.set(l.slug, l));
    return savedSlugs.flatMap((slug) => bySlug.get(slug) ?? []);
  }, [savedSlugs, discoverListings, savedListings, missing, answered]);

  const nothingToShow = listings.length === 0 && savedSlugs.length > 0;
  const { refetch } = saved;
  const retry = useCallback(() => {
    retryList?.();
    void refetch();
  }, [retryList, refetch]);
  const unread = status !== 'ready';
  return {
    listings: unread ? [] : listings,
    loading:
      status === 'loading' ||
      (!unread && nothingToShow && !answered && !saved.isError),
    failed: status === 'failed' || (!unread && nothingToShow && saved.isError),
    retry,
  };
}
