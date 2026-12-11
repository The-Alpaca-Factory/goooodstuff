import {
  buildListingBySlugParams,
  fetchPublishedListingBySlug,
  mapPublicListingRow,
} from './listingsService';
import {
  buildReviewsBySlugParams,
  fetchListingReviewsBySlug,
  mapDbReviewRow,
  type DbReviewRow,
} from './reviewsService';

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
      if (earlyListing) listings.seed(slug, () => earlyListing(slug.trim()));
      else void listings.get(slug).catch(() => undefined);
      if (earlyReviews) reviews.seed(slug, () => earlyReviews(slug.trim()));
      else void reviews.get(slug).catch(() => undefined);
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

export interface PlainFetchConfig {
  url: string;
  anonKey: string;
  fetchImpl?: typeof fetch;
}

export function buildPlainRestUrl(
  config: PlainFetchConfig,
  table: string,
  params: URLSearchParams,
): string {
  const query = new URLSearchParams(params);
  // A query-param key keeps this a simple CORS request, so the browser skips the OPTIONS preflight
  query.set('apikey', config.anonKey);
  return `${config.url.replace(/\/+$/, '')}/rest/v1/${table}?${query.toString()}`;
}

async function plainRows(
  config: PlainFetchConfig,
  table: string,
  params: URLSearchParams,
): Promise<unknown[] | null> {
  try {
    const response = await (config.fetchImpl ?? fetch)(
      buildPlainRestUrl(config, table, params),
    );
    if (!response.ok) return null;
    const rows: unknown = await response.json();
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

// Plain fetch, no supabase-js: any failure or missing row yields null so the page falls back to the client path
export function createPlainLoaders(config: PlainFetchConfig) {
  return {
    async earlyListing(slug: string): Promise<ListingResult | null> {
      const rows = await plainRows(
        config,
        'listings',
        buildListingBySlugParams(slug),
      );
      const listing = rows ? mapPublicListingRow(rows[0] ?? null) : null;
      return listing ? { listing, error: null } : null;
    },
    async earlyReviews(slug: string): Promise<ReviewsResult | null> {
      const rows = await plainRows(
        config,
        'reviews',
        buildReviewsBySlugParams(slug),
      );
      return rows
        ? {
            reviews: (rows as DbReviewRow[]).map(mapDbReviewRow),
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

export const fetchListingCached = caches.listing;
export const fetchReviewsCached = caches.reviews;
export const prefetchListing = caches.prefetch;
export const prefetchListingEarly = caches.prefetchEarly;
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
  prefetchListingEarly(slug);
  return true;
}
