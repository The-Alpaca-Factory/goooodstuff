import { supabase as defaultSupabase } from '../lib/supabase';
import {
  resolveNotifier,
  type BookingLifecycleEvent,
  type BookingNotifier,
  type NotifiableBooking,
} from '../lib/bookingNotifications';
import type { DbBookingRow, LiveBooking } from './bookingsService';
import type { DbClient } from '../lib/supabase';
import { rowFrom, type Result } from './typedSupabase';

export const FREE_CANCELLATION_CUTOFF_HOURS = 24;
export const FREE_CANCELLATION_CUTOFF_MS =
  FREE_CANCELLATION_CUTOFF_HOURS * 60 * 60 * 1000;

export interface CancellationNotificationOptions {
  client?: DbClient;
  notifier?: BookingNotifier | null;
}

export interface GuestCancellationEligibility {
  canCancel: boolean;
  reasonLabel: string | null;
}

export type CancellationBookingResult = Result<{
  booking: DbBookingRow | null;
  notificationDispatched: boolean;
  notificationError: string | null;
}>;

function normalizeOptions(
  options?: CancellationNotificationOptions | null,
  clientOverride?: DbClient,
): {
  client: DbClient;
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
  clientOverride?: DbClient,
): Promise<CancellationBookingResult> {
  const { client, notifier: explicitNotifier } = normalizeOptions(
    options,
    clientOverride,
  );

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

  const booking = rowFrom<DbBookingRow>(data);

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

export async function hostMarkBookingRefunded(
  bookingId: string,
  options?: CancellationNotificationOptions | null,
  clientOverride?: DbClient,
): Promise<CancellationBookingResult> {
  const { client, notifier: explicitNotifier } = normalizeOptions(
    options,
    clientOverride,
  );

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

  const booking = rowFrom<DbBookingRow>(data);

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
