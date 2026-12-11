import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as defaultSupabase } from '../lib/supabase';
import {
  createWorkerNotifier,
  createTransportNotifier,
  type BookingNotificationContext,
  type BookingNotifier,
} from '../lib/bookingNotifications';
import type { EmailTransport } from '../lib/emailTransport';
import { extractBangkokDateAndTime, formatDateShort } from '../data/listings';
import type { DbBookingRow, LiveBooking } from './bookingsService';
import type { DbGuestProfileSummary } from './hostGuestsService';

export const FREE_CANCELLATION_CUTOFF_HOURS = 24;
export const FREE_CANCELLATION_CUTOFF_MS =
  FREE_CANCELLATION_CUTOFF_HOURS * 60 * 60 * 1000;

export interface CancellationNotificationOptions {
  client?: SupabaseClient | null;
  emailTransport?: EmailTransport | null;
  notifier?: BookingNotifier | null;
  notificationContext?: Partial<BookingNotificationContext>;
}

export interface GuestCancellationEligibility {
  canCancel: boolean;
  reasonLabel: string | null;
}

export interface CancellationBookingResult {
  booking: DbBookingRow | null;
  error: string | null;
  notificationDispatched: boolean;
  notificationError: string | null;
}

export interface HostCancelSessionResult {
  bookings: DbBookingRow[];
  error: string | null;
  notificationsDispatched: number;
  notificationErrors: string[];
}

interface DbBookingNotificationRow {
  id: string;
  ticket_code: string;
  guest_name: string;
  guest_contact: string;
  adults: number;
  youths: number;
  total: number;
  session?:
    | {
        id: string;
        starts_at: string;
        cancel_reason?: string | null;
      }
    | Array<{
        id: string;
        starts_at: string;
        cancel_reason?: string | null;
      }>
    | null;
  listing?:
    | {
        id: string;
        slug: string;
        title: string;
        meeting_point: string;
      }
    | Array<{
        id: string;
        slug: string;
        title: string;
        meeting_point: string;
      }>
    | null;
  studio?:
    | {
        id: string;
        name: string;
      }
    | Array<{
        id: string;
        name: string;
      }>
    | null;
  guest?: DbGuestProfileSummary | DbGuestProfileSummary[] | null;
}

const BOOKING_NOTIFY_SELECT_GUEST = `
  id,
  ticket_code,
  guest_name,
  guest_contact,
  adults,
  youths,
  total,
  session:sessions (
    id,
    starts_at,
    cancel_reason
  ),
  listing:listings (
    id,
    slug,
    title,
    meeting_point
  ),
  studio:studios (
    id,
    name
  )
`;

const BOOKING_NOTIFY_SELECT_HOST = `
  id,
  ticket_code,
  guest_name,
  guest_contact,
  adults,
  youths,
  total,
  session:sessions (
    id,
    starts_at,
    cancel_reason
  ),
  listing:listings (
    id,
    slug,
    title,
    meeting_point
  ),
  studio:studios (
    id,
    name
  ),
  guest:profiles!bookings_guest_user_id_fkey (
    id,
    display_name,
    email,
    contact_phone_or_line
  )
`;

function unwrapJoin<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function isEmailTransport(value: unknown): value is EmailTransport {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    'send' in (value as Record<string, unknown>) &&
    typeof (value as { send?: unknown }).send === 'function'
  );
}

function normalizeOptions(
  emailTransportOrOptions?:
    | EmailTransport
    | CancellationNotificationOptions
    | null,
  clientOverride?: SupabaseClient | null,
): {
  client: SupabaseClient | null;
  emailTransport: EmailTransport | null | undefined;
  notifier: BookingNotifier | null | undefined;
  notificationContext: Partial<BookingNotificationContext> | undefined;
} {
  if (isEmailTransport(emailTransportOrOptions)) {
    return {
      client: clientOverride !== undefined ? clientOverride : defaultSupabase,
      emailTransport: emailTransportOrOptions,
      notifier: undefined,
      notificationContext: undefined,
    };
  }

  const opts = emailTransportOrOptions ?? {};
  return {
    client:
      clientOverride !== undefined
        ? clientOverride
        : opts.client !== undefined
          ? opts.client
          : defaultSupabase,
    emailTransport: opts.emailTransport,
    notifier: opts.notifier,
    notificationContext: opts.notificationContext,
  };
}

function looksLikeEmail(value: string | null | undefined): boolean {
  const trimmed = value?.trim() ?? '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

async function resolveCancellationContext(
  client: SupabaseClient,
  bookingId: string,
  role: 'guest' | 'host',
  overrides?: Partial<BookingNotificationContext>,
): Promise<BookingNotificationContext> {
  const selectClause =
    role === 'host' ? BOOKING_NOTIFY_SELECT_HOST : BOOKING_NOTIFY_SELECT_GUEST;

  const { data } = await client
    .from('bookings')
    .select(selectClause)
    .eq('id', bookingId)
    .maybeSingle();

  const row = data as unknown as DbBookingNotificationRow | null;
  const session = unwrapJoin(row?.session);
  const listing = unwrapJoin(row?.listing);
  const studio = unwrapJoin(row?.studio);
  const guest = unwrapJoin(row?.guest);

  let sessionDateLabel = overrides?.sessionDateLabel ?? null;
  let sessionTimeLabel = overrides?.sessionTimeLabel ?? null;
  if ((!sessionDateLabel || !sessionTimeLabel) && session?.starts_at) {
    const bkk = extractBangkokDateAndTime(session.starts_at);
    sessionDateLabel = sessionDateLabel ?? formatDateShort(bkk.dateIso);
    sessionTimeLabel = sessionTimeLabel ?? bkk.time;
  }

  let hostEmail = overrides?.hostEmail ?? null;
  if (!hostEmail && role === 'host') {
    const { data: userData } = await client.auth.getUser();
    hostEmail = userData.user?.email ?? null;
  }

  const fallbackGuestContactEmail =
    row?.guest_contact && looksLikeEmail(row.guest_contact)
      ? row.guest_contact.trim()
      : null;

  return {
    hostEmail,
    guestEmail:
      overrides?.guestEmail ??
      guest?.email?.trim() ??
      fallbackGuestContactEmail ??
      null,
    guestContact: overrides?.guestContact ?? row?.guest_contact ?? null,
    listingTitle: overrides?.listingTitle ?? listing?.title ?? 'your listing',
    listingSlug: overrides?.listingSlug ?? listing?.slug ?? null,
    studioName: overrides?.studioName ?? studio?.name ?? null,
    sessionDateLabel,
    sessionTimeLabel,
    meetingPoint: overrides?.meetingPoint ?? listing?.meeting_point ?? null,
    cancelReason: overrides?.cancelReason ?? session?.cancel_reason ?? null,
  };
}

// Mirrors the guest_cancel_booking RPC rules, so the UI and the server agree
export function getGuestCancellationEligibility(
  booking: Pick<
    LiveBooking,
    'dbStatus' | 'cancellationPolicySnapshot' | 'startsAt'
  >,
  nowMs: number = Date.now(),
): GuestCancellationEligibility {
  if (
    booking.dbStatus !== 'confirmed' &&
    booking.dbStatus !== 'pending_verification'
  ) {
    return { canCancel: false, reasonLabel: null };
  }

  if (booking.cancellationPolicySnapshot === 'reschedule_48h') {
    return {
      canCancel: false,
      reasonLabel: 'Reschedule only (48h+ notice to host)',
    };
  }

  if (booking.cancellationPolicySnapshot !== 'free_24h') {
    return { canCancel: false, reasonLabel: 'Non-refundable' };
  }

  const startsAtMs = new Date(booking.startsAt).getTime();
  if (
    Number.isNaN(startsAtMs) ||
    startsAtMs - nowMs <= FREE_CANCELLATION_CUTOFF_MS
  ) {
    return {
      canCancel: false,
      reasonLabel: 'Within 24h cutoff — non-refundable',
    };
  }

  return { canCancel: true, reasonLabel: null };
}

// The Host gets the Guest's contact so they can send the PromptPay refund
export async function guestCancelBooking(
  bookingId: string,
  emailTransportOrOptions?:
    | EmailTransport
    | CancellationNotificationOptions
    | null,
  clientOverride?: SupabaseClient | null,
): Promise<CancellationBookingResult> {
  const {
    client,
    emailTransport,
    notifier: explicitNotifier,
    notificationContext,
  } = normalizeOptions(emailTransportOrOptions, clientOverride);

  if (!client) {
    return {
      booking: null,
      error: 'Supabase is not configured.',
      notificationDispatched: false,
      notificationError: null,
    };
  }

  const { data, error } = await client.rpc('guest_cancel_booking', {
    p_booking_id: bookingId,
  });

  if (error) {
    return {
      booking: null,
      error: error.message,
      notificationDispatched: false,
      notificationError: null,
    };
  }

  if (!data) {
    return {
      booking: null,
      error: 'Unable to cancel booking. Please try again.',
      notificationDispatched: false,
      notificationError: null,
    };
  }

  const booking = data as unknown as DbBookingRow;

  let notificationDispatched = false;
  let notificationError: string | null = null;

  const notifier: BookingNotifier | null =
    explicitNotifier !== undefined
      ? explicitNotifier
      : emailTransport
        ? createTransportNotifier(emailTransport, async () =>
            resolveCancellationContext(client, booking.id, 'guest', {
              ...notificationContext,
              guestContact:
                notificationContext?.guestContact ?? booking.guest_contact,
            }),
          )
        : createWorkerNotifier(client);

  if (notifier) {
    try {
      await notifier('guest_cancelled', {
        id: booking.id,
        ticket_code: booking.ticket_code,
        guest_name: booking.guest_name,
        guest_contact: booking.guest_contact,
        adults: booking.adults,
        youths: booking.youths,
        total: booking.total,
      });
      notificationDispatched = true;
    } catch (err) {
      notificationError =
        err instanceof Error ? err.message : 'Host cancellation email failed';
    }
  }

  return {
    booking,
    error: null,
    notificationDispatched,
    notificationError,
  };
}

// Overrides non_refundable snapshots, because the Host cancelled the Session
export async function hostCancelSession(
  sessionId: string,
  reason: string,
  emailTransportOrOptions?:
    | EmailTransport
    | CancellationNotificationOptions
    | null,
  clientOverride?: SupabaseClient | null,
): Promise<HostCancelSessionResult> {
  const {
    client,
    emailTransport,
    notifier: explicitNotifier,
    notificationContext,
  } = normalizeOptions(emailTransportOrOptions, clientOverride);

  if (!client) {
    return {
      bookings: [],
      error: 'Supabase is not configured.',
      notificationsDispatched: 0,
      notificationErrors: [],
    };
  }

  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return {
      bookings: [],
      error:
        'Please enter a cancellation reason before cancelling this session.',
      notificationsDispatched: 0,
      notificationErrors: [],
    };
  }

  const { data, error } = await client.rpc('host_cancel_session', {
    p_session_id: sessionId,
    p_reason: trimmedReason,
  });

  if (error) {
    return {
      bookings: [],
      error: error.message,
      notificationsDispatched: 0,
      notificationErrors: [],
    };
  }

  const affectedBookings = Array.isArray(data)
    ? (data as unknown as DbBookingRow[])
    : data
      ? [data as unknown as DbBookingRow]
      : [];

  let notificationsDispatched = 0;
  const notificationErrors: string[] = [];

  for (const booking of affectedBookings) {
    // Walk-in bookings without a user profile or email address cannot be emailed
    const isWalkInWithoutEmail =
      !booking.guest_user_id &&
      !looksLikeEmail(booking.guest_contact) &&
      !notificationContext?.guestEmail;

    if (isWalkInWithoutEmail) {
      continue;
    }

    const notifier: BookingNotifier | null =
      explicitNotifier !== undefined
        ? explicitNotifier
        : emailTransport
          ? createTransportNotifier(emailTransport, async () =>
              resolveCancellationContext(client, booking.id, 'host', {
                ...notificationContext,
                cancelReason: trimmedReason,
              }),
            )
          : createWorkerNotifier(client);

    if (!notifier) continue;

    try {
      await notifier('session_cancelled', {
        id: booking.id,
        ticket_code: booking.ticket_code,
        guest_name: booking.guest_name,
        guest_contact: booking.guest_contact,
        adults: booking.adults,
        youths: booking.youths,
        total: booking.total,
        cancel_reason: trimmedReason,
      });
      notificationsDispatched += 1;
    } catch (err) {
      notificationErrors.push(
        err instanceof Error
          ? err.message
          : `Failed to email guest for booking ${booking.ticket_code}`,
      );
    }
  }

  return {
    bookings: affectedBookings,
    error: null,
    notificationsDispatched,
    notificationErrors,
  };
}

export async function hostMarkBookingRefunded(
  bookingId: string,
  emailTransportOrOptions?:
    | EmailTransport
    | CancellationNotificationOptions
    | null,
  clientOverride?: SupabaseClient | null,
): Promise<CancellationBookingResult> {
  const {
    client,
    emailTransport,
    notifier: explicitNotifier,
    notificationContext,
  } = normalizeOptions(emailTransportOrOptions, clientOverride);

  if (!client) {
    return {
      booking: null,
      error: 'Supabase is not configured.',
      notificationDispatched: false,
      notificationError: null,
    };
  }

  const { data, error } = await client.rpc('host_mark_booking_refunded', {
    p_booking_id: bookingId,
  });

  if (error) {
    return {
      booking: null,
      error: error.message,
      notificationDispatched: false,
      notificationError: null,
    };
  }

  if (!data) {
    return {
      booking: null,
      error: 'Unable to mark booking as refunded. Please try again.',
      notificationDispatched: false,
      notificationError: null,
    };
  }

  const booking = data as unknown as DbBookingRow;

  let notificationDispatched = false;
  let notificationError: string | null = null;

  const isWalkInWithoutEmail =
    !booking.guest_user_id &&
    !looksLikeEmail(booking.guest_contact) &&
    !notificationContext?.guestEmail;

  if (!isWalkInWithoutEmail) {
    const notifier: BookingNotifier | null =
      explicitNotifier !== undefined
        ? explicitNotifier
        : emailTransport
          ? createTransportNotifier(emailTransport, async () =>
              resolveCancellationContext(
                client,
                booking.id,
                'host',
                notificationContext,
              ),
            )
          : createWorkerNotifier(client);

    if (notifier) {
      try {
        await notifier('booking_refunded', {
          id: booking.id,
          ticket_code: booking.ticket_code,
          guest_name: booking.guest_name,
          guest_contact: booking.guest_contact,
          adults: booking.adults,
          youths: booking.youths,
          total: booking.total,
        });
        notificationDispatched = true;
      } catch (err) {
        notificationError =
          err instanceof Error
            ? err.message
            : 'Guest refund confirmation email failed';
      }
    }
  }

  return {
    booking,
    error: null,
    notificationDispatched,
    notificationError,
  };
}
