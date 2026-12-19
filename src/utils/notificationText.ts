import { formatStudioTimestamp } from './format';

export interface NotificationItem {
  id: string;
  event: string;
  createdAt: string;
  readAt: string | null;
  listingTitle: string | null;
  sessionStartsAt: string | null;
  studioName: string | null;
  hasBookingLink: boolean;
  hasStudioLink: boolean;
  bookingId: string | null;
  studioId: string | null;
  listingSlug: string | null;
  sessionId: string | null;
}

export interface NotificationText {
  title: string;
  detail: string | null;
}

const EVENT_TITLES: Record<string, string> = {
  slip_uploaded: 'New Transfer Slip to check',
  guest_cancelled: 'A Guest cancelled a Booking',
  host_approved: 'Your Studio was approved',
  host_rejected: 'Your Studio was not approved',
  booking_approved: 'Your Booking was approved',
  booking_rejected: 'Your Booking was not approved',
  session_cancelled: 'The Host cancelled a Session you booked',
  booking_refunded: 'Your Booking was refunded',
};

const STUDIO_EVENTS = new Set(['host_approved', 'host_rejected']);

const FALLBACK_TITLE = 'You have a new notification';
const MISSING_DETAIL = 'This item is no longer available.';

export function buildNotificationText(
  item: NotificationItem,
): NotificationText {
  const title = EVENT_TITLES[item.event];
  if (!title) return { title: FALLBACK_TITLE, detail: null };

  if (STUDIO_EVENTS.has(item.event)) {
    const name = item.studioName?.trim();
    return {
      title,
      detail: name || (item.hasStudioLink ? null : MISSING_DETAIL),
    };
  }

  const parts = [
    item.listingTitle?.trim() || null,
    item.sessionStartsAt ? formatStudioTimestamp(item.sessionStartsAt) : null,
  ].filter((part): part is string => Boolean(part) && part !== '—');
  if (parts.length === 0) {
    return { title, detail: item.hasBookingLink ? null : MISSING_DETAIL };
  }
  return { title, detail: parts.join(' · ') };
}

export function formatRelativeTime(
  iso: string,
  now: Date = new Date(),
): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const seconds = Math.max(0, Math.floor((now.getTime() - then) / 1000));
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return formatStudioTimestamp(iso).split(',')[0];
}

export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 9 ? '9+' : String(Math.floor(count));
}
