import type { QueryClient } from '@tanstack/react-query';
import { queryClient } from './queryClient';
import { queryKeys } from './queryKeys';

// Kept apart from the Listing queries: the auth provider is in the entry chunk and must not pull in the mappers.
export function invalidateListingData(
  client: QueryClient,
  options: { slug?: string; refetchActive: boolean },
): void {
  const slug = options.slug?.trim();
  const keys = slug
    ? [queryKeys.listing(slug), queryKeys.listingReviews(slug)]
    : [queryKeys.listingDetails(), queryKeys.allListingReviews()];
  for (const queryKey of keys) {
    // A read already in flight started before the change, so its answer must not be kept as fresh.
    // A refresh of what is on screen restarts an observed read as well; otherwise a mounted page keeps its read.
    void client.cancelQueries({
      queryKey,
      predicate: (query) =>
        options.refetchActive || query.getObserversCount() === 0,
    });
    void client.invalidateQueries({
      queryKey,
      refetchType: options.refetchActive ? 'active' : 'none',
    });
  }
}

// Cards stay on screen during the refresh. A list that no page shows is read again when it next opens.
function invalidateListingCards(client: QueryClient): void {
  for (const queryKey of [
    queryKeys.discoverListings(),
    queryKeys.allSavedListings(),
  ]) {
    void client.cancelQueries({ queryKey });
    void client.invalidateQueries({ queryKey });
  }
}

// Call after every change to a Listing or its Seats.
// A mounted Listing page keeps what it shows; the next visit reads again.
export function invalidateListingCache(slug?: string): void {
  invalidateListingData(queryClient, { slug, refetchActive: false });
  invalidateListingCards(queryClient);
}
