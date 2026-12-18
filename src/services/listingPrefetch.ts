import { queryOptions } from '@tanstack/react-query';
import { queryClient } from '../lib/queryClient';
import { queryKeys } from '../lib/queryKeys';
import { unwrapService } from '../lib/queryResult';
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

export { invalidateListingCache } from '../lib/listingInvalidation';

const LISTING_STALE_MS = 30_000;

type ListingResult = Awaited<ReturnType<typeof fetchPublishedListingBySlug>>;
type ReviewsResult = Awaited<ReturnType<typeof fetchListingReviewsBySlug>>;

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

const plainLoaders =
  supabaseUrl && supabaseAnonKey
    ? createPlainLoaders({ url: supabaseUrl, anonKey: supabaseAnonKey })
    : null;

interface EarlyRead {
  listing: Promise<ListingResult | null>;
  reviews: Promise<ReviewsResult | null>;
  claimed: Set<'listing' | 'reviews'>;
}

const earlyReads = new Map<string, EarlyRead>();

// A direct link started its requests in main.tsx. Each query claims its part once, so nothing is sent twice.
function claimEarlyRead(
  slug: string,
  kind: 'listing' | 'reviews',
): EarlyRead | null {
  if (!plainLoaders) return null;
  let read = earlyReads.get(slug);
  if (!read) {
    if (!hasBootListing(slug)) return null;
    // A failed early read falls back to the normal query, which shows its own error
    read = {
      listing: plainLoaders.earlyListing(slug).catch(() => null),
      reviews: plainLoaders.earlyReviews(slug).catch(() => null),
      claimed: new Set(),
    };
    earlyReads.set(slug, read);
  }
  if (read.claimed.has(kind)) return null;
  read.claimed.add(kind);
  if (read.claimed.size === 2) earlyReads.delete(slug);
  return read;
}

async function loadListing(slug: string) {
  const early = await claimEarlyRead(slug, 'listing')?.listing;
  if (early) return { listing: early.listing };
  return unwrapService(fetchPublishedListingBySlug(slug));
}

async function loadReviews(slug: string) {
  const read = claimEarlyRead(slug, 'reviews');
  if (read) {
    // An owner can see more reviews than anon, so early reviews count only when the early Listing was found.
    // When it was not, the signed-in request starts at once and does not wait for the early reviews.
    if (await read.listing) {
      const reviews = await read.reviews;
      if (reviews) return { reviews: reviews.reviews };
    }
  }
  return unwrapService(fetchListingReviewsBySlug(slug));
}

export function listingQueryOptions(slug: string) {
  const key = slug.trim();
  return queryOptions({
    queryKey: queryKeys.listing(key),
    queryFn: () => loadListing(key),
    staleTime: LISTING_STALE_MS,
  });
}

export function listingReviewsQueryOptions(slug: string) {
  const key = slug.trim();
  return queryOptions({
    queryKey: queryKeys.listingReviews(key),
    queryFn: () => loadReviews(key),
    staleTime: LISTING_STALE_MS,
  });
}

export function prefetchListing(slug: string): void {
  if (!slug.trim()) return;
  void queryClient.prefetchQuery(listingQueryOptions(slug));
  void queryClient.prefetchQuery(listingReviewsQueryOptions(slug));
}
