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
import type { Listing } from '../types';
import type { DbClient } from '../lib/supabase';

export * from './listingCardMapper';

export const LISTING_PUBLIC_SELECT = `
  id,
  studio_id,
  slug,
  title,
  tagline,
  category,
  custom_category_label,
  neighborhood,
  meeting_point,
  meeting_note,
  level,
  price,
  youth_allowed,
  youth_price,
  youth_note,
  duration_hours,
  max_group_size,
  cancellation_policy,
  images,
  about,
  promptpay_qr_url,
  promptpay_account_name,
  promptpay_id,
  status,
  rating_avg,
  review_count,
  created_at,
  updated_at,
  studio:studios!inner (
    id,
    name,
    bio,
    primary_neighborhood,
    verification_status
  ),
  sessions (
    id,
    listing_id,
    starts_at,
    ends_at,
    capacity,
    booked_seats,
    status,
    cancel_reason
  )
`;

export async function fetchPublishedListings(
  client: DbClient | null = supabase,
): Promise<{ listings: Listing[]; error: string | null }> {
  if (!client) {
    return { listings: [], error: null };
  }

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
  client: DbClient | null = supabase,
): Promise<{ listings: Listing[]; error: string | null }> {
  if (!client || slugs.length === 0) {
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

// Shared with the boot-time plain fetch so both paths send the same query
export function buildListingBySlugParams(slug: string): URLSearchParams {
  const params = new URLSearchParams();
  params.set('select', LISTING_PUBLIC_SELECT.replace(/\s+/g, ''));
  params.set('slug', `eq.${slug.trim()}`);
  params.set('status', 'eq.published');
  return params;
}

export function mapPublicListingRow(row: unknown): Listing | null {
  const dbRow = row as DbListingRow | null;
  if (!dbRow || !isPubliclyVisibleListingRow(dbRow)) return null;
  return mapDbListingToListing(dbRow, new Date());
}

export async function fetchPublishedListingBySlug(
  slug: string,
  client: DbClient | null = supabase,
): Promise<{ listing: Listing | null; error: string | null }> {
  const cleanSlug = slug.trim();
  if (!client || !cleanSlug) {
    return { listing: null, error: null };
  }

  const { data, error } = await client
    .from('listings')
    .select(LISTING_PUBLIC_SELECT)
    .eq('slug', cleanSlug)
    .eq('status', 'published')
    .maybeSingle();

  if (error) {
    return { listing: null, error: error.message };
  }

  return { listing: mapPublicListingRow(data), error: null };
}
