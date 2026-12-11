import { fetchPublishedListingBySlug } from './listingsService';
import { fetchListingReviewsBySlug } from './reviewsService';

export const LISTING_CACHE_TTL_MS = 30_000;

interface Entry<T> {
  at: number;
  promise: Promise<T>;
}

type Result = { error: string | null };

function createCache<T extends Result>(
  load: (slug: string) => Promise<T>,
  ttlMs: number,
  now: () => number,
) {
  const entries = new Map<string, Entry<T>>();

  return {
    get(slug: string): Promise<T> {
      const key = slug.trim();
      const hit = entries.get(key);
      if (hit && now() - hit.at < ttlMs) return hit.promise;

      const entry: Entry<T> = {
        at: now(),
        promise: load(key).then(
          (result) => {
            if (result.error && entries.get(key) === entry) entries.delete(key);
            return result;
          },
          (error: unknown) => {
            if (entries.get(key) === entry) entries.delete(key);
            throw error;
          },
        ),
      };
      entries.set(key, entry);
      return entry.promise;
    },
    delete(slug: string) {
      entries.delete(slug.trim());
    },
    clear() {
      entries.clear();
    },
  };
}

type ListingResult = Awaited<ReturnType<typeof fetchPublishedListingBySlug>>;
type ReviewsResult = Awaited<ReturnType<typeof fetchListingReviewsBySlug>>;

export function createListingCaches(
  loaders: {
    listing: (slug: string) => Promise<ListingResult>;
    reviews: (slug: string) => Promise<ReviewsResult>;
  },
  ttlMs = LISTING_CACHE_TTL_MS,
  now: () => number = Date.now,
) {
  const listings = createCache(loaders.listing, ttlMs, now);
  const reviews = createCache(loaders.reviews, ttlMs, now);
  return {
    listing: (slug: string) => listings.get(slug),
    reviews: (slug: string) => reviews.get(slug),
    prefetch(slug: string) {
      if (!slug.trim()) return;
      void listings.get(slug).catch(() => undefined);
      void reviews.get(slug).catch(() => undefined);
    },
    invalidate(slug: string) {
      listings.delete(slug);
      reviews.delete(slug);
    },
    clear() {
      listings.clear();
      reviews.clear();
    },
  };
}

const caches = createListingCaches({
  listing: (slug) => fetchPublishedListingBySlug(slug),
  reviews: (slug) => fetchListingReviewsBySlug(slug),
});

export const fetchListingCached = caches.listing;
export const fetchReviewsCached = caches.reviews;
export const prefetchListing = caches.prefetch;
export const invalidateListingCache = caches.invalidate;
export const clearListingCacheForTests = caches.clear;

// Only the detail route itself: /book, /review and /pay load their own data.
export function matchListingSlug(
  pathname: string,
  basePath: string,
): string | null {
  const base = basePath.replace(/\/+$/, '');
  if (base && pathname !== base && !pathname.startsWith(`${base}/`)) {
    return null;
  }
  const match = /^\/listings\/([^/]+)\/?$/.exec(pathname.slice(base.length));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

// Runs at boot so the listing request overlaps the page chunk download instead of waiting for it.
export function prefetchListingForPath(
  pathname: string,
  basePath: string,
): boolean {
  const slug = matchListingSlug(pathname, basePath);
  if (!slug) return false;
  prefetchListing(slug);
  return true;
}
