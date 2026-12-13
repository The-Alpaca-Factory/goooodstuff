import { useEffect, useState } from 'react';
import { fetchPublishedListingBySlug } from '../../services/listingsService';
import type { Listing } from '../../types';

export function useLiveListing(
  slug: string | undefined,
  storeListing: Listing | undefined,
) {
  const [liveListing, setLiveListing] = useState<Listing | null>(null);
  const [fetchingListing, setFetchingListing] = useState<boolean>(
    !storeListing || Boolean(storeListing.cardOnly),
  );

  useEffect(() => {
    if (!slug) {
      setLiveListing(null);
      setFetchingListing(false);
      return;
    }

    let cancelled = false;
    setFetchingListing(!storeListing || Boolean(storeListing.cardOnly));

    fetchPublishedListingBySlug(slug).then(({ listing }) => {
      if (cancelled) return;
      if (listing) {
        setLiveListing(listing);
      }
      setFetchingListing(false);
    });

    return () => {
      cancelled = true;
    };
  }, [slug, storeListing]);

  return { liveListing, setLiveListing, fetchingListing };
}
