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
  const savedExtraRef = useRef<Listing[]>([]);
  savedExtraRef.current = savedExtraListings;
  const [listingsLoading, setListingsLoading] = useState<boolean>(false);
  const [listingsLoaded, setListingsLoaded] = useState<boolean>(
    injectedListings !== null,
  );
  const listingsRequestedRef = useRef(listingsFromHtmlRef.current);
  const [savedListingsWanted, setSavedListingsWanted] = useState(false);
  const [listingsError, setListingsError] = useState<string | null>(null);

  // Overlapping loads can resolve out of order; a result applies only if no newer request has applied one
  const requestSeqRef = useRef(0);
  const appliedSeqRef = useRef(0);

  const refreshPublicListings = useCallback(async () => {
    listingsRequestedRef.current = true;
    listingsFromHtmlRef.current = false;
    const seq = ++requestSeqRef.current;
    setListingsLoading(true);
    setListingsError(null);
    const early = await takeEarlyListings();
    let result: { listings: Listing[]; error: string | null } = {
      listings: early ?? [],
      error: null,
    };
    if (!early) result = await fetchPublishedListings();
    if (seq > appliedSeqRef.current) {
      if (result.error) {
        setListingsError(result.error);
      } else {
        appliedSeqRef.current = seq;
        setListingsError(null);
        setPublicListings(result.listings);
      }
    }
    setListingsLoading(false);
    setListingsLoaded(true);
  }, []);

  // Background reload after a Seat change; skipped when Discover never loaded the list (#263)
  const refreshLoadedListings = useCallback(async () => {
    // A Saved Listing outside the first page is read by slug, so it needs its own read
    const savedSlugsLoaded = savedExtraRef.current.map((l) => l.slug);
    if (savedSlugsLoaded.length > 0) {
      void fetchListingsBySlugs(savedSlugsLoaded)
        .then(({ listings, error }) => {
          if (error || listings.length === 0) return;
          setSavedExtraListings((prev) =>
            prev.map((p) => listings.find((l) => l.slug === p.slug) ?? p),
          );
        })
        .catch(() => {});
    }
    if (!listingsRequestedRef.current) return;
    const seq = ++requestSeqRef.current;
    try {
      const { listings, error } = await fetchPublishedListings();
      if (error || seq <= appliedSeqRef.current) return;
      appliedSeqRef.current = seq;
      setListingsError(null);
      setPublicListings(listings);
    } catch {
      // The cancel or edit already succeeded; the old list stays until the next refresh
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
