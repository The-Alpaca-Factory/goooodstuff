export type ListingOrigin = '/discover' | '/discover?view=swipe' | '/profile' | '/bookings' | '/host';

export interface ListingNavState {
  from?: ListingOrigin;
}

const VALID_ORIGINS: ReadonlySet<string> = new Set<ListingOrigin>([
  '/discover',
  '/discover?view=swipe',
  '/profile',
  '/bookings',
  '/host',
]);

// Back navigation must never loop into a /listings/* or /booking/* step, so fall back to '/discover'
export function getListingOrigin(state: unknown): ListingOrigin {
  if (state && typeof state === 'object' && 'from' in state) {
    const candidate = (state as { from?: unknown }).from;
    if (typeof candidate === 'string' && VALID_ORIGINS.has(candidate)) {
      return candidate as ListingOrigin;
    }
  }
  return '/discover';
}

export function createListingNavState(from: ListingOrigin): ListingNavState {
  return { from };
}

export function getListingPath(slug: string, sub?: string): string {
  const encoded = encodeURIComponent(slug);
  return sub ? `/listings/${encoded}/${sub}` : `/listings/${encoded}`;
}
