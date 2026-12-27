// Dependency-free so the Vite plugin can build the same early Discover request as the service
export const DISCOVER_PAGE_SIZE = 50;

// A view that holds only publicly visible listings, so LIMIT counts only rows Discover can show (#236)
export const PUBLIC_LISTINGS_VIEW = 'public_listings';

// The Worker writes the card rows into this JSON data block of /discover (#252)
export const INJECTED_LISTINGS_ELEMENT_ID = 'gs-listings';
export const INJECTED_LISTING_HERO_ELEMENT_ID = 'gs-listing-hero';

// A new card column needs a `create or replace view` migration that appends it to public_listings
export const LISTING_CARD_COLUMNS = `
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
  price,
  pricing_options,
  youth_allowed,
  youth_price,
  duration_hours,
  max_group_size,
  images,
  status,
  rating_avg,
  review_count,
  created_at,
  studio:studios!inner (
    id,
    name,
    verification_status
  )
`;

export const LISTING_CARD_SELECT = `${LISTING_CARD_COLUMNS.trimEnd()},
  sessions (
    id,
    listing_id,
    starts_at,
    ends_at,
    capacity,
    booked_seats,
    status
  )
`;

export function buildDiscoverListingsParams(now: Date): URLSearchParams {
  const params = new URLSearchParams();
  params.set('select', LISTING_CARD_SELECT.replace(/\s+/g, ''));
  params.set('status', 'eq.published');
  params.set('sessions.starts_at', `gte.${now.toISOString()}`);
  params.set('sessions.status', 'neq.cancelled');
  params.set('sessions.order', 'starts_at.asc');
  params.set('order', 'created_at.desc');
  params.set('limit', String(DISCOVER_PAGE_SIZE));
  return params;
}
