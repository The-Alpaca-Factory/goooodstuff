import { DEFAULT_LANGUAGE, type Language } from '../shared/i18n/language';
import type { NotificationKind } from '../shared/pwa/notificationKinds';
import { formatClockTime, formatDayMonth } from '../shared/utils/format';
import { isPushEnabled, sendPush, type PushMessage } from './push';
import { readPushLanguages, type PushLanguages } from './pushLanguage';
import { PUSH_TEXTS } from './pushTexts';
import { errorFields, log } from './log';
import type { BookingLifecycleEvent } from './routes/bookingLifecycle';
import type { RouteContext } from './types';

export interface BookingPushRows {
  booking: { id: string; guest_user_id: string | null };
  studio: { owner_id: string };
  listing: { title: string; slug: string } | null;
  session: { starts_at: string } | null;
}

// Stable names with no IDs, for analytics (#454); the list they must belong to is in shared/pwa/notificationKinds.ts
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

// Emails share formatBangkok, so Thai has its own path and English stays as it was
function formatSessionTime(iso: string, language: Language): string {
  if (language === 'en') return formatBangkok(iso);
  const bangkokDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
  }).format(new Date(iso));
  return `${formatDayMonth(bangkokDate, language)}, ${formatClockTime(iso)}`;
}

// Only the Listing title and the Session time: a lock screen is public, so no Guest name, contact, amount or reason
function summary(rows: BookingPushRows, language: Language): string {
  const title = rows.listing?.title ?? PUSH_TEXTS[language].unnamedListing;
  return rows.session
    ? `${title} · ${formatSessionTime(rows.session.starts_at, language)}`
    : title;
}

// Paths are app paths; the service worker adds the base path when it opens one
const ticketPath = (bookingId: string) => `/booking/${bookingId}/ticket`;
const guestListPath = (rows: BookingPushRows) =>
  rows.listing?.slug ? `/host/${rows.listing.slug}/guests` : '/host';

type TextKey = Exclude<keyof (typeof PUSH_TEXTS)['en'], 'unnamedListing'>;

export function buildBookingPushes(
  event: BookingLifecycleEvent,
  rows: BookingPushRows,
  source: PushSource = 'route',
  languages: PushLanguages = new Map(),
): BookingPush[] {
  const { booking, studio } = rows;
  const tag = `${event}:${booking.id}`;
  const build = (
    userId: string,
    text: TextKey,
    path: string,
    messageTag: string,
  ): BookingPush => {
    const language = languages.get(userId) ?? DEFAULT_LANGUAGE;
    return {
      userId,
      message: {
        title: PUSH_TEXTS[language][text],
        body: summary(rows, language),
        kind: PUSH_KINDS[text],
        path,
        tag: messageTag,
      },
    };
  };
  const toGuest = (text: TextKey): BookingPush[] =>
    booking.guest_user_id
      ? [build(booking.guest_user_id, text, ticketPath(booking.id), tag)]
      : [];
  const toHost = (text: TextKey, hostTag = tag): BookingPush[] => [
    build(studio.owner_id, text, guestListPath(rows), hostTag),
  ];

  switch (event) {
    case 'slip_uploaded':
      return toHost('slipToReview');
    case 'free_booking_confirmed':
      return toHost('newBookingHost');
    case 'guest_cancelled':
      return toHost('guestCancelledHost');
    case 'booking_approved':
      return [
        ...toGuest('bookingConfirmed'),
        ...(source === 'slip_check'
          ? toHost('newBookingHost', `booking_confirmed_host:${booking.id}`)
          : []),
      ];
    case 'booking_rejected':
      return toGuest('slipRejected');
    case 'session_cancelled':
      return toGuest('sessionCancelled');
    case 'booking_refunded':
      return toGuest('refundSent');
    case 'slip_overdue':
      return [];
  }
}

type PushContext = Pick<
  RouteContext,
  'env' | 'fetch' | 'createServiceClient' | 'waitUntil'
>;

async function deliverBookingPushes(
  ctx: PushContext,
  event: BookingLifecycleEvent,
  rows: BookingPushRows,
  source: PushSource,
): Promise<void> {
  try {
    const recipients = buildBookingPushes(event, rows, source).map(
      (push) => push.userId,
    );
    if (recipients.length === 0) return;
    const languages = await readPushLanguages(ctx, recipients);
    for (const { userId, message } of buildBookingPushes(
      event,
      rows,
      source,
      languages,
    )) {
      sendPush(ctx, userId, message);
    }
  } catch (err) {
    log('error', 'booking push failed', { event, ...errorFields(err) });
  }
}

// Never throws and never waits: a push problem must not change the email or the response
export function sendBookingPushes(
  ctx: PushContext,
  event: BookingLifecycleEvent,
  rows: BookingPushRows,
  source: PushSource = 'route',
): void {
  if (!isPushEnabled(ctx.env)) return;
  ctx.waitUntil(deliverBookingPushes(ctx, event, rows, source));
}
