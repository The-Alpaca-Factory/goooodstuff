import type { NotificationItem } from './notificationText';

const STUDIO_EVENTS = new Set(['host_approved', 'host_rejected']);
const HOST_BOOKING_EVENTS = new Set(['slip_uploaded', 'guest_cancelled']);
const GUEST_EVENTS = new Set([
  'booking_approved',
  'booking_rejected',
  'session_cancelled',
  'booking_refunded',
]);

// null means the linked Booking or Studio is gone, or the event has no screen
export function getNotificationPath(item: NotificationItem): string | null {
  if (STUDIO_EVENTS.has(item.event)) {
    return item.studioId ? '/host/studio' : null;
  }
  if (HOST_BOOKING_EVENTS.has(item.event)) {
    if (!item.bookingId || !item.listingSlug) return null;
    const base = `/host/${encodeURIComponent(item.listingSlug)}/guests`;
    return item.sessionId
      ? `${base}?session=${encodeURIComponent(item.sessionId)}`
      : base;
  }
  if (GUEST_EVENTS.has(item.event)) {
    return item.bookingId
      ? `/booking/${encodeURIComponent(item.bookingId)}/ticket`
      : null;
  }
  return null;
}

export function resolveSessionDate(
  sessionId: string | null,
  sessions: readonly { id: string; dateIso: string }[],
  bookings: readonly object[],
): string | null {
  if (!sessionId) return null;
  const session = sessions.find((s) => s.id === sessionId);
  if (session?.dateIso) return session.dateIso;
  for (const b of bookings) {
    const { sessionId: id, date } = b as { sessionId?: string; date?: string };
    if (id === sessionId && date) return date;
  }
  return null;
}
