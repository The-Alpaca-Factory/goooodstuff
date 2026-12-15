import {
  buildListingBySlugParams,
  buildReviewsBySlugParams,
  fetchPlainRows,
  hasBootListing,
  takeBootRows,
  type PlainFetchConfig,
} from './listingQuery';
import {
  fetchPublishedListingBySlug,
  mapPublicListingRow,
} from './listingsService';
import {
  fetchListingReviewsBySlug,
  mapDbReviewRow,
  type DbReviewRow,
} from './reviewsService';
import { rowFrom } from './typedSupabase';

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

  function prune() {
    for (const [key, entry] of entries) {
      if (now() - entry.at >= ttlMs) entries.delete(key);
    }
  }

  return {
    // Tries `early` first and falls back to `load` when it yields null, all in one cache entry
    seed(slug: string, early: () => Promise<T | null>): void {
      const key = slug.trim();
      const hit = entries.get(key);
      if (hit && now() - hit.at < ttlMs) return;
      const entry: Entry<T> = {
        at: now(),
        promise: early()
          .catch(() => null)
          .then((result) => result ?? load(key))
          .then(
            (result) => {
              if (result.error && entries.get(key) === entry)
                entries.delete(key);
              return result;
            },
            (error: unknown) => {
              if (entries.get(key) === entry) entries.delete(key);
              throw error;
            },
          ),
      };
      prune();
      entries.set(key, entry);
      entry.promise.catch(() => undefined);
    },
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
      prune();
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

interface Loaders {
  listing: (slug: string) => Promise<ListingResult>;
  reviews: (slug: string) => Promise<ReviewsResult>;
  earlyListing?: (slug: string) => Promise<ListingResult | null>;
  earlyReviews?: (slug: string) => Promise<ReviewsResult | null>;
}

export function createListingCaches(
  loaders: Loaders,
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
    prefetchEarly(slug: string) {
      if (!slug.trim()) return;
      const { earlyListing, earlyReviews } = loaders;
      if (!earlyListing || !earlyReviews) {
        this.prefetch(slug);
        return;
      }
      const key = slug.trim();
      let listingEarly: Promise<ListingResult | null> | undefined;
      const startListing = () => (listingEarly ??= earlyListing(key));
      listings.seed(slug, startListing);
      // An owner can see more reviews than anon, so reviews are kept only when the anon listing was found
      reviews.seed(slug, async () => {
        const reviewsEarly = earlyReviews(key);
        return (await startListing()) ? reviewsEarly : null;
      });
    },
    // Without a slug, drops every entry: the cache holds at most one TTL of data
    invalidate(slug?: string) {
      if (!slug?.trim()) {
        listings.clear();
        reviews.clear();
        return;
      }
      listings.delete(slug);
      reviews.delete(slug);
    },
    clear() {
      listings.clear();
      reviews.clear();
    },
  };
}

export function createPlainLoaders(config: PlainFetchConfig) {
  const rowsFor = (
    slug: string,
    kind: 'listing' | 'reviews',
    table: string,
    params: URLSearchParams,
  ) => takeBootRows(slug, kind) ?? fetchPlainRows(config, table, params);

  return {
    async earlyListing(slug: string): Promise<ListingResult | null> {
      const rows = await rowsFor(
        slug,
        'listing',
        'listings',
        buildListingBySlugParams(slug),
      );
      const listing = rows ? mapPublicListingRow(rows[0] ?? null) : null;
      return listing ? { listing, error: null } : null;
    },
    async earlyReviews(slug: string): Promise<ReviewsResult | null> {
      const rows = await rowsFor(
        slug,
        'reviews',
        'reviews',
        buildReviewsBySlugParams(slug),
      );
      return rows
        ? {
            reviews: rowFrom<DbReviewRow[]>(rows).map(mapDbReviewRow),
            error: null,
          }
        : null;
    },
  };
}

const supabaseUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

const caches = createListingCaches({
  listing: (slug) => fetchPublishedListingBySlug(slug),
  reviews: (slug) => fetchListingReviewsBySlug(slug),
  ...(supabaseUrl && supabaseAnonKey
    ? createPlainLoaders({ url: supabaseUrl, anonKey: supabaseAnonKey })
    : {}),
});

// A deep link started its requests in main.tsx; adopt them before the first read so nothing is sent twice
export function fetchListingCached(slug: string) {
  if (hasBootListing(slug)) caches.prefetchEarly(slug);
  return caches.listing(slug);
}
export function fetchReviewsCached(slug: string) {
  if (hasBootListing(slug)) caches.prefetchEarly(slug);
  return caches.reviews(slug);
}
export const prefetchListing = caches.prefetch;
export const invalidateListingCache = caches.invalidate;
export const clearListingCacheForTests = caches.clear;
