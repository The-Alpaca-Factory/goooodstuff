// Dependency-free: main.tsx imports this at boot, so it must not pull in supabase-js, mappers or services.
export const SESSION_PUBLIC_COLUMNS =
  'id, listing_id, starts_at, ends_at, capacity, booked_seats, status, cancel_reason';

export const LISTING_PUBLIC_SELECT = `
  id,
  studio_id,
  slug,
  title,
  tagline,
  category,
  custom_category_label,
  categories,
  custom_categories,
  neighborhood,
  meeting_point,
  meeting_note,
  google_maps_url,
  highlights,
  host_ids,
  pricing_options,
  schedule_config,
  level,
  price,
  youth_allowed,
  youth_price,
  youth_note,
  duration_hours,
  max_group_size,
  cancellation_policy,
  images,
  video,
  about,
  status,
  rating_avg,
  review_count,
  created_at,
  updated_at,
  studio:studios!inner (
    id,
    slug,
    name,
    bio,
    primary_neighborhood,
    verification_status,
    default_meeting_point,
    default_google_maps_url
  ),
  sessions (${SESSION_PUBLIC_COLUMNS})
`;

export const REVIEW_COLUMNS =
  'id, listing_id, booking_id, user_id, reviewer_name, rating, comment, created_at';

export function buildListingBySlugParams(slug: string): URLSearchParams {
  const params = new URLSearchParams();
  params.set('select', LISTING_PUBLIC_SELECT.replace(/\s+/g, ''));
  params.set('slug', `eq.${slug.trim()}`);
  params.set('status', 'eq.published');
  // As fetchPublishedListingBySlug: past Sessions would use up the row limit
  params.set('sessions.starts_at', `gte.${new Date().toISOString()}`);
  params.set('sessions.status', 'neq.cancelled');
  params.set('sessions.order', 'starts_at.asc');
  return params;
}

export function buildReviewsBySlugParams(slug: string): URLSearchParams {
  const params = new URLSearchParams();
  params.set(
    'select',
    `${REVIEW_COLUMNS},listings!inner(slug)`.replace(/\s+/g, ''),
  );
  params.set('listings.slug', `eq.${slug.trim()}`);
  params.set('order', 'created_at.desc,id.asc');
  return params;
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

// Null on any failure, so callers fall back to the supabase-js path
export async function fetchPlainRows(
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
    // The early read is an optimisation; the normal query runs and reports its own error
    return null;
  }
}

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

export interface BootListingFetch {
  slug: string;
  listing: Promise<unknown[] | null> | null;
  reviews: Promise<unknown[] | null> | null;
}

declare global {
  interface Window {
    __bootListing?: BootListingFetch | null;
  }
}

// Starts both requests at boot so they overlap the page chunk download; the Listing queries pick them up later.
export function startBootListingFetch(
  pathname: string,
  basePath: string,
  config: Pick<PlainFetchConfig, 'url' | 'anonKey'>,
): boolean {
  const slug = matchListingSlug(pathname, basePath);
  if (!slug || !config.url || !config.anonKey) return false;
  window.__bootListing = {
    slug,
    listing: fetchPlainRows(config, 'listings', buildListingBySlugParams(slug)),
    reviews: fetchPlainRows(config, 'reviews', buildReviewsBySlugParams(slug)),
  };
  return true;
}

export function takeBootRows(
  slug: string,
  kind: 'listing' | 'reviews',
): Promise<unknown[] | null> | null {
  const boot = typeof window === 'undefined' ? null : window.__bootListing;
  if (!boot || boot.slug !== slug.trim()) return null;
  const rows = boot[kind];
  boot[kind] = null;
  if (!boot.listing && !boot.reviews) window.__bootListing = null;
  return rows;
}

export function hasBootListing(slug: string): boolean {
  return (
    typeof window !== 'undefined' && window.__bootListing?.slug === slug.trim()
  );
}
