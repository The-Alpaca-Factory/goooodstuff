import { supabase } from '../lib/supabase';
import {
  LISTING_CARD_SELECT,
  DISCOVER_PAGE_SIZE,
  PUBLIC_LISTINGS_VIEW,
} from '../../shared/services/listingCardQuery';
import {
  isPubliclyVisibleListingRow,
  mapDbListingToListing,
  mapPublishedListingRows,
  type DbListingRow,
  type DbSessionRow,
} from '../../shared/services/listingCardMapper';
import { LISTING_PUBLIC_SELECT, SESSION_PUBLIC_COLUMNS } from './listingQuery';
import type { Listing } from '../../shared/types';
import type { DbClient } from '../lib/supabase';
import { rowFrom } from './typedSupabase';

export * from '../../shared/services/listingCardMapper';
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

// A Session named in a link can be past the row limit of the embedded list
async function fetchNamedSession(
  listingId: string,
  sessionId: string,
  client: DbClient,
  signal?: AbortSignal,
) {
  const query = client
    .from('sessions')
    .select(SESSION_PUBLIC_COLUMNS)
    .eq('id', sessionId)
    .eq('listing_id', listingId)
    .gte('starts_at', new Date().toISOString())
    .neq('status', 'cancelled');
  const { data, error } = await (
    signal ? query.abortSignal(signal) : query
  ).maybeSingle();
  // 22P02: the link holds text that is not an ID, so there is no such Session
  if (error && error.code !== '22P02') return { row: null, error };
  return { row: rowFrom<DbSessionRow | null>(data), error: null };
}

export async function fetchPublishedListingBySlug(
  slug: string,
  client: DbClient = supabase,
  signal?: AbortSignal,
  namedSessionId?: string | null,
): Promise<{ listing: Listing | null; error: string | null }> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) {
    return { listing: null, error: null };
  }

  const query = client
    .from('listings')
    .select(LISTING_PUBLIC_SELECT)
    .eq('slug', cleanSlug)
    .eq('status', 'published')
    .gte('sessions.starts_at', new Date().toISOString())
    .neq('sessions.status', 'cancelled')
    .order('starts_at', { referencedTable: 'sessions', ascending: true });
  const { data, error } = await (
    signal ? query.abortSignal(signal) : query
  ).maybeSingle();

  if (error) {
    return { listing: null, error: error.message };
  }

  const row = rowFrom<DbListingRow | null>(data);
  if (
    row &&
    namedSessionId &&
    !row.sessions?.some((session) => session.id === namedSessionId)
  ) {
    const named = await fetchNamedSession(
      row.id,
      namedSessionId,
      client,
      signal,
    );
    if (named.error) return { listing: null, error: named.error.message };
    if (named.row) row.sessions = [...(row.sessions ?? []), named.row];
  }

  return { listing: mapPublicListingRow(row), error: null };
}
