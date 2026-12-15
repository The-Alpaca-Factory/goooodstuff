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
    // A read already in flight started before the change; cancel it so its answer is not stored as fresh.
    void client.cancelQueries({
      queryKey,
      predicate: (query) => query.getObserversCount() === 0,
    });
    void client.invalidateQueries({
      queryKey,
      refetchType: options.refetchActive ? 'active' : 'none',
    });
  }
}

// A mounted page keeps what it shows; the next visit reads again.
export function invalidateListingCache(slug?: string): void {
  invalidateListingData(queryClient, { slug, refetchActive: false });
}
