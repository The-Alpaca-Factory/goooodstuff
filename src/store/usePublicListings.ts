import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchListingsBySlugs,
  fetchPublishedListings,
} from '../services/listingsService';
import {
  readInjectedListings,
  takeEarlyListings,
} from '../services/prefetchedListings';
import type { Listing } from '../types';

export function usePublicListings(savedSlugs: string[]) {
  const injectedListings = readInjectedListings();
  const listingsFromHtmlRef = useRef(injectedListings !== null);
  const [publicListings, setPublicListings] = useState<Listing[]>(
    () => injectedListings ?? [],
  );
  const [savedExtraListings, setSavedExtraListings] = useState<Listing[]>([]);
  const savedFetchAttemptedRef = useRef(new Set<string>());
  const [listingsLoading, setListingsLoading] = useState<boolean>(false);
  const [listingsLoaded, setListingsLoaded] = useState<boolean>(
    injectedListings !== null,
  );
  const listingsRequestedRef = useRef(listingsFromHtmlRef.current);
  const [savedListingsWanted, setSavedListingsWanted] = useState(false);
  const [listingsError, setListingsError] = useState<string | null>(null);

  const refreshPublicListings = useCallback(async () => {
    listingsRequestedRef.current = true;
    listingsFromHtmlRef.current = false;
    setListingsLoading(true);
    setListingsError(null);
    const early = await takeEarlyListings();
    if (early) {
      setPublicListings(early);
    } else {
      const { listings, error } = await fetchPublishedListings();
      if (error) {
        setListingsError(error);
      } else {
        setPublicListings(listings);
      }
    }
    setListingsLoading(false);
    setListingsLoaded(true);
  }, []);

  // Background reload after a Seat change; skipped when Discover never loaded the list (#263)
  const refreshLoadedListings = useCallback(async () => {
    if (!listingsRequestedRef.current) return;
    try {
      const { listings, error } = await fetchPublishedListings();
      if (!error) setPublicListings(listings);
    } catch {
      // The action already succeeded; the next Discover load fixes the list
    }
  }, []);

  // Only Discover needs the card list; other routes skip the request (#263)
  const ensurePublicListings = useCallback(() => {
    if (listingsRequestedRef.current) return;
    void refreshPublicListings();
  }, [refreshPublicListings]);

  const ensureSavedListings = useCallback(
    () => setSavedListingsWanted(true),
    [],
  );

  // Saved listings outside the first Discover page are fetched by slug (#236)
  useEffect(() => {
    if (!savedListingsWanted || listingsLoading) {
      return;
    }
    const known = new Set(publicListings.map((l) => l.slug));
    const missing = savedSlugs.filter(
      (slug) => !known.has(slug) && !savedFetchAttemptedRef.current.has(slug),
    );
    if (missing.length === 0) return;
    missing.forEach((slug) => savedFetchAttemptedRef.current.add(slug));
    const retry = () =>
      missing.forEach((slug) => savedFetchAttemptedRef.current.delete(slug));
    void fetchListingsBySlugs(missing)
      .then(({ listings, error }) => {
        if (error) retry();
        if (listings.length === 0) return;
        setSavedExtraListings((prev) => [
          ...prev.filter((p) => !listings.some((l) => l.slug === p.slug)),
          ...listings,
        ]);
      })
      .catch(retry);
  }, [savedListingsWanted, listingsLoading, publicListings, savedSlugs]);

  const getListing = useCallback(
    (slug: string | undefined): Listing | undefined => {
      if (!slug) return undefined;
      return (
        publicListings.find((l) => l.slug === slug) ??
        savedExtraListings.find((l) => l.slug === slug)
      );
    },
    [publicListings, savedExtraListings],
  );

  return {
    refreshPublicListings,
    refreshLoadedListings,
    ensurePublicListings,
    ensureSavedListings,
    allListings: publicListings,
    listingsLoading,
    listingsLoaded,
    listingsError,
    getListing,
  };
}
