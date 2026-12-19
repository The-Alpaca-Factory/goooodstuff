import type { NotificationKind } from '../src/pwa/notificationKinds';
import { sendPush, type PushMessage } from './push';
import { errorFields, log } from './log';
import type { BookingLifecycleEvent } from './routes/bookingLifecycle';
import type { RouteContext } from './types';

export interface BookingPushRows {
  booking: { id: string; guest_user_id: string | null };
  studio: { owner_id: string };
  listing: { title: string; slug: string } | null;
  session: { starts_at: string } | null;
}

// Stable names with no IDs, for analytics (#454); the list they must belong to is in src/pwa/notificationKinds.ts
export const PUSH_KINDS = {
  slipToReview: 'slip_to_review',
  newBookingHost: 'new_booking_host',
  guestCancelledHost: 'booking_cancelled',
  bookingConfirmed: 'booking_confirmed',
  slipRejected: 'slip_rejected',
  sessionCancelled: 'session_cancelled',
  refundSent: 'refund_sent',
} as const satisfies Record<string, NotificationKind>;

export type PushKind = (typeof PUSH_KINDS)[keyof typeof PUSH_KINDS];

export interface BookingPush {
  userId: string;
  message: PushMessage;
}

// 'route' is a user request; 'slip_check' is the Slip Check job, whose pass also tells the Host
export type PushSource = 'route' | 'slip_check';

export function formatBangkok(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

// Only the Listing title and the Session time: a lock screen is public, so no Guest name, contact, amount or reason
function summary(rows: BookingPushRows): string {
  const title = rows.listing?.title ?? 'your listing';
  return rows.session
    ? `${title} · ${formatBangkok(rows.session.starts_at)}`
    : title;
}

// Paths are app paths; the service worker adds the base path when it opens one
const ticketPath = (bookingId: string) => `/booking/${bookingId}/ticket`;
const guestListPath = (rows: BookingPushRows) =>
  rows.listing?.slug ? `/host/${rows.listing.slug}/guests` : '/host';

export function buildBookingPushes(
  event: BookingLifecycleEvent,
  rows: BookingPushRows,
  source: PushSource = 'route',
): BookingPush[] {
  const { booking, studio } = rows;
  const body = summary(rows);
  const tag = `${event}:${booking.id}`;
  const toGuest = (title: string, kind: PushKind): BookingPush[] =>
    booking.guest_user_id
      ? [
          {
            userId: booking.guest_user_id,
            message: { title, body, kind, path: ticketPath(booking.id), tag },
          },
        ]
      : [];
  const toHost = (
    title: string,
    kind: PushKind,
    hostTag = tag,
  ): BookingPush[] => [
    {
      userId: studio.owner_id,
      message: {
        title,
        body,
        kind,
        path: guestListPath(rows),
        tag: hostTag,
      },
    },
  ];

  switch (event) {
    case 'slip_uploaded':
      return toHost('Transfer Slip to review', PUSH_KINDS.slipToReview);
    case 'free_booking_confirmed':
      return toHost('New booking confirmed', PUSH_KINDS.newBookingHost);
    case 'guest_cancelled':
      return toHost('A Guest cancelled', PUSH_KINDS.guestCancelledHost);
    case 'booking_approved':
      return [
        ...toGuest('Booking confirmed', PUSH_KINDS.bookingConfirmed),
        ...(source === 'slip_check'
          ? toHost(
              'New booking confirmed',
              PUSH_KINDS.newBookingHost,
              `booking_confirmed_host:${booking.id}`,
            )
          : []),
      ];
    case 'booking_rejected':
      return toGuest('Transfer Slip rejected', PUSH_KINDS.slipRejected);
    case 'session_cancelled':
      return toGuest('Session cancelled', PUSH_KINDS.sessionCancelled);
    case 'booking_refunded':
      return toGuest('Refund sent', PUSH_KINDS.refundSent);
    case 'slip_overdue':
      return [];
  }
}

type PushContext = Pick<
  RouteContext,
  'env' | 'fetch' | 'createServiceClient' | 'waitUntil'
>;

// Never throws and never waits: a push problem must not change the email or the response
export function sendBookingPushes(
  ctx: PushContext,
  event: BookingLifecycleEvent,
  rows: BookingPushRows,
  source: PushSource = 'route',
): void {
  try {
    for (const { userId, message } of buildBookingPushes(event, rows, source)) {
      sendPush(ctx, userId, message);
    }
  } catch (err) {
    log('error', 'booking push failed', { event, ...errorFields(err) });
  }
}
