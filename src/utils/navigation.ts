export type ListingOrigin = string;

export interface ListingNavState {
  from?: ListingOrigin;
}

const SIMPLE_ORIGINS: ReadonlySet<string> = new Set(['/profile', '/bookings', '/host']);
const SLUG_PATTERN = /^[a-z0-9-]{1,80}$/;

export function isValidSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_PATTERN.test(value);
}

export function buildDiscoverOrigin(view: 'map' | 'swipe', at: string | null): ListingOrigin {
  const params = new URLSearchParams();
  if (view === 'swipe') params.set('view', 'swipe');
  if (at && isValidSlug(at)) params.set('at', at);
  const query = params.toString();
  return query ? `/discover?${query}` : '/discover';
}

// Parse instead of matching strings so only /discover with known params can ever be a back target.
export function parseListingOrigin(value: unknown): ListingOrigin | null {
  if (typeof value !== 'string') return null;
  if (SIMPLE_ORIGINS.has(value)) return value;
  if (value === '/discover') return value;
  if (!value.startsWith('/discover?')) return null;
  const query = value.slice('/discover?'.length);
  if (/[^A-Za-z0-9=&-]/.test(query)) return null;
  const params = new URLSearchParams(query);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length) return null;
  let view: 'map' | 'swipe' = 'map';
  let at: string | null = null;
  for (const [key, val] of params) {
    if (key === 'view' && val === 'swipe') view = 'swipe';
    else if (key === 'at' && isValidSlug(val)) at = val;
    else return null;
  }
  return buildDiscoverOrigin(view, at);
}

// Back navigation must never loop into a /listings/* or /booking/* step, so fall back to '/discover'
export function getListingOrigin(state: unknown): ListingOrigin {
  if (state && typeof state === 'object' && 'from' in state) {
    return parseListingOrigin((state as { from?: unknown }).from) ?? '/discover';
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
  state: unknown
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
  redirectPath: string | null
): string {
  if (!redirectPath) return basePath;
  const separator = basePath.includes('?') ? '&' : '?';
  return `${basePath}${separator}redirect=${encodeURIComponent(redirectPath)}`;
}
