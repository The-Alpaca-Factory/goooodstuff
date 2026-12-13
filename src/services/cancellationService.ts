import { supabase as defaultSupabase } from '../lib/supabase';
import {
  resolveNotifier,
  type BookingLifecycleEvent,
  type BookingNotifier,
  type NotifiableBooking,
} from '../lib/bookingNotifications';
import type { DbBookingRow, LiveBooking } from './bookingsService';
import type { DbClient } from '../lib/supabase';

export const FREE_CANCELLATION_CUTOFF_HOURS = 24;
export const FREE_CANCELLATION_CUTOFF_MS =
  FREE_CANCELLATION_CUTOFF_HOURS * 60 * 60 * 1000;

export interface CancellationNotificationOptions {
  client?: DbClient | null;
  notifier?: BookingNotifier | null;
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

function normalizeOptions(
  options?: CancellationNotificationOptions | null,
  clientOverride?: DbClient | null,
): {
  client: DbClient | null;
  notifier: BookingNotifier | null | undefined;
} {
  const opts = options ?? {};
  return {
    client:
      clientOverride !== undefined
        ? clientOverride
        : opts.client !== undefined
          ? opts.client
          : defaultSupabase,
    notifier: opts.notifier,
  };
}

function toNotifiable(
  booking: DbBookingRow,
  extra: Partial<NotifiableBooking> = {},
): NotifiableBooking {
  return {
    id: booking.id,
    ticket_code: booking.ticket_code,
    guest_name: booking.guest_name,
    guest_contact: booking.guest_contact,
    adults: booking.adults,
    youths: booking.youths,
    total: booking.total,
    ...extra,
  };
}

async function notifyBooking(
  notifier: BookingNotifier,
  event: BookingLifecycleEvent,
  booking: NotifiableBooking,
  fallbackError: string,
): Promise<string | null> {
  try {
    await notifier(event, booking);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : fallbackError;
  }
}

function looksLikeEmail(value: string | null | undefined): boolean {
  const trimmed = value?.trim() ?? '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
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
  options?: CancellationNotificationOptions | null,
  clientOverride?: DbClient | null,
): Promise<CancellationBookingResult> {
  const { client, notifier: explicitNotifier } = normalizeOptions(
    options,
    clientOverride,
  );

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

  const notifier = resolveNotifier(client, explicitNotifier);

  if (notifier) {
    notificationError = await notifyBooking(
      notifier,
      'guest_cancelled',
      toNotifiable(booking),
      'Host cancellation email failed',
    );
    notificationDispatched = notificationError === null;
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
  options?: CancellationNotificationOptions | null,
  clientOverride?: DbClient | null,
): Promise<HostCancelSessionResult> {
  const { client, notifier: explicitNotifier } = normalizeOptions(
    options,
    clientOverride,
  );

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

  const notifier = resolveNotifier(client, explicitNotifier);

  for (const booking of affectedBookings) {
    // Walk-in bookings without a user profile or email address cannot be emailed
    const isWalkInWithoutEmail =
      !booking.guest_user_id && !looksLikeEmail(booking.guest_contact);

    if (isWalkInWithoutEmail) {
      continue;
    }

    if (!notifier) continue;

    const failure = await notifyBooking(
      notifier,
      'session_cancelled',
      toNotifiable(booking, { cancel_reason: trimmedReason }),
      `Failed to email guest for booking ${booking.ticket_code}`,
    );
    if (failure === null) {
      notificationsDispatched += 1;
    } else {
      notificationErrors.push(failure);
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
  options?: CancellationNotificationOptions | null,
  clientOverride?: DbClient | null,
): Promise<CancellationBookingResult> {
  const { client, notifier: explicitNotifier } = normalizeOptions(
    options,
    clientOverride,
  );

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
    !booking.guest_user_id && !looksLikeEmail(booking.guest_contact);

  const notifier = isWalkInWithoutEmail
    ? null
    : resolveNotifier(client, explicitNotifier);

  if (notifier) {
    notificationError = await notifyBooking(
      notifier,
      'booking_refunded',
      toNotifiable(booking),
      'Guest refund confirmation email failed',
    );
    notificationDispatched = notificationError === null;
  }

  return {
    booking,
    error: null,
    notificationDispatched,
    notificationError,
  };
}
