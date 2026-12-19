// The one list of notification kinds. The Worker, the service worker and the page all import it, so a kind
// outside it can never reach an analytics event. Add a kind here when a new message type is sent.
export const NOTIFICATION_KINDS = [
  'booking_confirmed',
  'booking_cancelled',
  'slip_rejected',
  'new_booking_host',
  'slip_to_review',
  'session_cancelled',
  'refund_sent',
] as const;

export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

export function isNotificationKind(value: unknown): value is NotificationKind {
  return (
    typeof value === 'string' &&
    (NOTIFICATION_KINDS as readonly string[]).includes(value)
  );
}
