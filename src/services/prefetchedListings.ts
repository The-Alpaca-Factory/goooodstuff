import type { Listing } from '../../shared/types';
import { mapPublishedListingRows } from '../../shared/services/listingCardMapper';
import { INJECTED_LISTINGS_ELEMENT_ID } from '../../shared/services/listingCardQuery';

declare global {
  interface Window {
    __earlyListings?: Promise<unknown> | null;
  }
}

let injected: Listing[] | null | undefined;

// The Worker puts the card rows into the HTML of /discover, so the first render needs no request (#252)
export function readInjectedListings(): Listing[] | null {
  if (injected !== undefined) return injected;
  injected = null;
  if (typeof document === 'undefined') return injected;
  const text = document.getElementById(
    INJECTED_LISTINGS_ELEMENT_ID,
  )?.textContent;
  if (!text) return injected;
  try {
    const listings = mapPublishedListingRows(JSON.parse(text), new Date());
    injected = listings.length > 0 ? listings : null;
  } catch {
    // Bad injected JSON: the page fetches the list itself
    injected = null;
  }
  return injected;
}

export function resetInjectedListingsForTests(): void {
  injected = undefined;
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
