import type { Listing } from '../types';
import { mapPublishedListingRows } from './listingsService';

declare global {
  interface Window {
    __earlyListings?: Promise<unknown> | null;
  }
}

// The inline script from vite-plugins/earlyListingsFetch.ts starts the request before any bundle loads
export function takeEarlyListings(): Promise<Listing[] | null> | null {
  const early = window.__earlyListings;
  window.__earlyListings = null;
  if (!early) return null;
  return early.then(
    (rows) => mapPublishedListingRows(rows, new Date()),
    () => null,
  );
}
