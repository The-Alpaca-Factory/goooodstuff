export type ListingOrigin = '/discover' | '/profile' | '/bookings' | '/host';

export interface ListingNavState {
  from?: ListingOrigin;
}

const VALID_ORIGINS: ReadonlySet<string> = new Set<ListingOrigin>([
  '/discover',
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

// Allow only internal app paths so auth redirects cannot open-redirect or loop onto auth screens.
export function parseSafeRedirectPath(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.includes('\\') || /[\r\n\t]/.test(trimmed)) return null;
  if (trimmed === '/login' || trimmed.startsWith('/login?')) return null;
  if (
    trimmed === '/onboarding' ||
    trimmed.startsWith('/onboarding?') ||
    trimmed.startsWith('/onboarding/')
  ) {
    return null;
  }
  return trimmed;
}

export function resolveAuthRedirect(
  search: string,
  state: unknown,
): string | null {
  const params = new URLSearchParams(search);
  const fromQuery = parseSafeRedirectPath(params.get('redirect'));
  if (fromQuery) return fromQuery;
  if (state && typeof state === 'object' && 'from' in state) {
    return parseSafeRedirectPath((state as { from?: unknown }).from);
  }
  return null;
}

export function appendRedirectQuery(
  basePath: string,
  redirectPath: string | null,
): string {
  if (!redirectPath) return basePath;
  const separator = basePath.includes('?') ? '&' : '?';
  return `${basePath}${separator}redirect=${encodeURIComponent(redirectPath)}`;
}
