export type ListingOrigin = '/discover' | '/profile' | '/bookings' | '/host';

export interface GuestDetails {
  name?: string;
  contact?: string;
  note?: string;
  // Who the details belong to; see src/checkout/checkoutOwner.ts
  ownerId?: string;
  unconfirmed?: boolean;
  epoch?: string;
  // A confirmed User's hidden details, kept beside what was typed since; merged for that User only
  unseen?: GuestDetails;
}

export interface ListingNavState {
  from?: ListingOrigin;
  // Kept in history state, not the URL, so the Guest's personal data stays out of history, logs and shared links
  guest?: GuestDetails;
}

const MAX_GUEST_FIELD = 1000;

function readGuestField(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, MAX_GUEST_FIELD);
  return trimmed || undefined;
}

export function getGuestDetails(state: unknown): GuestDetails {
  if (!state || typeof state !== 'object' || !('guest' in state)) return {};
  const guest = (state as { guest?: unknown }).guest;
  if (!guest || typeof guest !== 'object') return {};
  const raw = guest as Record<string, unknown>;
  const details: GuestDetails = {};
  const name = readGuestField(raw.name);
  const contact = readGuestField(raw.contact);
  const note = readGuestField(raw.note);
  if (name) details.name = name;
  if (contact) details.contact = contact;
  if (note) details.note = note;
  const ownerId = readGuestField(raw.ownerId);
  const epoch = readGuestField(raw.epoch);
  if (ownerId) details.ownerId = ownerId;
  if (ownerId && raw.unconfirmed === true) details.unconfirmed = true;
  if (epoch) details.epoch = epoch;
  const unseen = raw.unseen ? getGuestDetails({ guest: raw.unseen }) : {};
  if (unseen.ownerId && !unseen.unconfirmed) details.unseen = unseen;
  return details;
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

export function createListingNavState(
  from: ListingOrigin,
  guest?: GuestDetails,
): ListingNavState {
  return guest ? { from, guest } : { from };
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

export type NotificationsOrigin =
  | '/host'
  | '/discover'
  | '/bookings'
  | '/profile';

const NOTIFICATIONS_ORIGINS: ReadonlySet<string> = new Set<NotificationsOrigin>(
  ['/host', '/discover', '/bookings', '/profile'],
);

export function createNotificationsNavState(from: NotificationsOrigin) {
  return { from };
}

export function getNotificationsOrigin(state: unknown): NotificationsOrigin {
  if (state && typeof state === 'object' && 'from' in state) {
    const candidate = (state as { from?: unknown }).from;
    if (typeof candidate === 'string' && NOTIFICATIONS_ORIGINS.has(candidate)) {
      return candidate as NotificationsOrigin;
    }
  }
  return '/discover';
}

// Set on the screen a Notification opens, so its back control returns to /notifications
export function createNotificationTapState(from: NotificationsOrigin) {
  return { fromNotifications: from };
}

export function getNotificationsReturn(
  state: unknown,
): ReturnType<typeof createNotificationsNavState> | null {
  if (state && typeof state === 'object' && 'fromNotifications' in state) {
    const candidate = (state as { fromNotifications?: unknown })
      .fromNotifications;
    if (typeof candidate === 'string' && NOTIFICATIONS_ORIGINS.has(candidate)) {
      return createNotificationsNavState(candidate as NotificationsOrigin);
    }
  }
  return null;
}

export function getNotificationsOriginForPath(
  pathname: string,
): NotificationsOrigin {
  if (pathname === '/host' || pathname.startsWith('/host/')) return '/host';
  if (pathname === '/bookings' || pathname === '/profile') return pathname;
  return '/discover';
}
