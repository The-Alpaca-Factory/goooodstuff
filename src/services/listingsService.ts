import { supabase } from '../lib/supabase';
import {
  LISTING_CARD_SELECT,
  DISCOVER_PAGE_SIZE,
  PUBLIC_LISTINGS_VIEW,
} from './listingCardQuery';
import {
  isPubliclyVisibleListingRow,
  mapDbListingToListing,
  mapPublishedListingRows,
  type DbListingRow,
} from './listingCardMapper';
import { LISTING_PUBLIC_SELECT } from './listingQuery';
import type { Listing } from '../types';
import type { DbClient } from '../lib/supabase';
import { rowFrom } from './typedSupabase';

export * from './listingCardMapper';
export {
  LISTING_PUBLIC_SELECT,
  buildListingBySlugParams,
} from './listingQuery';

export async function fetchPublishedListings(
  client: DbClient = supabase,
): Promise<{ listings: Listing[]; error: string | null }> {
  const now = new Date();
  const { data, error } = await client
    .from(PUBLIC_LISTINGS_VIEW)
    .select(LISTING_CARD_SELECT)
    .gte('sessions.starts_at', now.toISOString())
    .neq('sessions.status', 'cancelled')
    .order('starts_at', { referencedTable: 'sessions', ascending: true })
    .order('created_at', { ascending: false })
    .limit(DISCOVER_PAGE_SIZE);

  if (error) {
    return { listings: [], error: error.message };
  }

  return { listings: mapPublishedListingRows(data, now), error: null };
}

export async function fetchListingsBySlugs(
  slugs: string[],
  client: DbClient = supabase,
): Promise<{ listings: Listing[]; error: string | null }> {
  if (slugs.length === 0) {
    return { listings: [], error: null };
  }

  const now = new Date();
  const { data, error } = await client
    .from(PUBLIC_LISTINGS_VIEW)
    .select(LISTING_CARD_SELECT)
    .in('slug', slugs)
    .gte('sessions.starts_at', now.toISOString())
    .neq('sessions.status', 'cancelled')
    .order('starts_at', { referencedTable: 'sessions', ascending: true });

  if (error) {
    return { listings: [], error: error.message };
  }

  return { listings: mapPublishedListingRows(data, now), error: null };
}

export function mapPublicListingRow(row: unknown): Listing | null {
  const dbRow = rowFrom<DbListingRow | null>(row);
  if (!dbRow || !isPubliclyVisibleListingRow(dbRow)) return null;
  return mapDbListingToListing(dbRow, new Date());
}

export async function fetchPublishedListingBySlug(
  slug: string,
  client: DbClient = supabase,
  signal?: AbortSignal,
): Promise<{ listing: Listing | null; error: string | null }> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) {
    return { listing: null, error: null };
  }

  const query = client
    .from('listings')
    .select(LISTING_PUBLIC_SELECT)
    .eq('slug', cleanSlug)
    .eq('status', 'published');
  const { data, error } = await (
    signal ? query.abortSignal(signal) : query
  ).maybeSingle();

  if (error) {
    return { listing: null, error: error.message };
  }

  return { listing: mapPublicListingRow(data), error: null };
}
