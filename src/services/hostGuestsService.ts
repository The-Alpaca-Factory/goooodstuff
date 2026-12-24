import { supabase as defaultSupabase } from '../lib/supabase';
import { unwrapJoin } from './serviceHelpers';
import {
  resolveNotifier,
  type BookingNotifier,
} from '../lib/bookingNotifications';
import {
  mapDbBookingToLiveBooking,
  mapDbStatusToTabStatus,
  type DbBookingRow,
  type DbBookingStatus,
  type LiveBooking,
} from './bookingsService';
import type { SelectedBookingOptionInput } from '../types';
import type { DbClient } from '../lib/supabase';
import {
  asJson,
  nullableArg,
  rowFrom,
  rowsFrom,
  type Result,
} from './typedSupabase';

export const OVERDUE_SLIP_THRESHOLD_HOURS = 12;
export const OVERDUE_SLIP_THRESHOLD_MS =
  OVERDUE_SLIP_THRESHOLD_HOURS * 60 * 60 * 1000;
// A slip flagged as fraud is reminded after 1 hour instead of 12
export const FRAUD_SLIP_THRESHOLD_MS = 60 * 60 * 1000;

export interface DbGuestProfileSummary {
  id: string;
  display_name: string | null;
  email: string | null;
  contact_phone_or_line: string | null;
}

export interface DbHostBookingRow extends DbBookingRow {
  overdue_reminder_sent_at?: string | null;
  guest?: DbGuestProfileSummary | DbGuestProfileSummary[] | null;
}

export interface HostGuestBooking extends LiveBooking {
  guestUserId: string | null;
  guestProfileEmail: string | null;
  isOverdueSlip: boolean;
  overdueReminderSentAt: string | null;
  seatCount: number;
  sessionCapacity: number | null;
  sessionBookedSeats: number | null;
  sessionStatus: string | null;
}

export interface HostListingBookingSummary {
  listingId: string;
  bookedSeats: number;
  checkedInSeats: number;
  pendingSlipsCount: number;
  overdueSlipsCount: number;
  refundPendingCount: number;
  upcomingConfirmedCount: number;
}

export interface HostGuestServiceOptions {
  client?: DbClient;
  now?: Date;
}

export interface HostNotificationOptions {
  client?: DbClient;
  notifier?: BookingNotifier | null;
}

export type HostBookingMutationResult = Result<{
  booking: DbBookingRow | null;
  notification: Promise<HostNotificationOutcome> | null;
}>;

export interface HostNotificationOutcome {
  dispatched: boolean;
  error: string | null;
}

export interface AddHostWalkInGuestParams {
  sessionId: string;
  guestName: string;
  guestContact?: string;
  adults: number;
  youths: number;
  guestNote?: string | null;
  checkInNow?: boolean;
  selectedOptions?: SelectedBookingOptionInput[];
}

export type SendOverdueReminderResult = Result<{
  sent: boolean;
  skipped: string | null;
}>;

export type OverdueSlipReminderTarget =
  | HostGuestBooking
  | {
      id: string;
      ticketCode?: string;
      ticket_code?: string;
      guestName?: string;
      guest_name?: string;
      adults: number;
      youths: number;
      totalPrice?: number;
      total?: number;
      dbStatus?: DbBookingStatus;
      status?: string;
      createdAt?: string;
      created_at?: string;
      activityTitle?: string;
      date?: string;
      time?: string;
      hostEmail?: string | null;
      overdueReminderSentAt?: string | null;
      overdue_reminder_sent_at?: string | null;
    };

const HOST_BOOKING_SELECT = `
  id,
  ticket_code,
  session_id,
  listing_id,
  studio_id,
  guest_user_id,
  guest_name,
  guest_contact,
  guest_note,
  adults,
  youths,
  seat_count,
  unit_price_snapshot,
  youth_price_snapshot,
  subtotal,
  total,
  selected_options,
  cancellation_policy_snapshot,
  payment_method,
  transfer_slip_path,
  slip_replaced_at,
  paid_to_previous_qr,
  payment_verifications (
    status,
    reason,
    provider_ref,
    raw_code,
    amount,
    created_at
  ),
  rejection_reason,
  is_walk_in,
  status,
  checked_in_at,
  cancelled_at,
  refunded_at,
  overdue_reminder_sent_at,
  created_at,
  updated_at,
  session:sessions (
    id,
    starts_at,
    ends_at,
    capacity,
    booked_seats,
    status
  ),
  listing:listings (
    id,
    slug,
    title,
    category,
    custom_category_label,
    neighborhood,
    meeting_point,
    duration_hours,
    images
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

function isSupabaseClientLike(value: unknown): value is DbClient {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    'rpc' in (value as Record<string, unknown>) &&
    typeof (value as { rpc?: unknown }).rpc === 'function'
  );
}

function normalizeNotificationOptions(
  options?: HostNotificationOptions | null,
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

function resolveClientArg(
  clientOrOptions?: DbClient | HostGuestServiceOptions,
): DbClient {
  if (isSupabaseClientLike(clientOrOptions)) return clientOrOptions;
  if (clientOrOptions && 'client' in clientOrOptions) {
    return clientOrOptions.client !== undefined
      ? clientOrOptions.client
      : defaultSupabase;
  }
  return defaultSupabase;
}

export function isOverduePendingSlip(
  status: DbBookingStatus,
  createdAt: string,
  nowMs: number = Date.now(),
  flaggedAsFraud = false,
): boolean {
  if (status !== 'pending_verification') return false;
  const createdMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  return (
    nowMs - createdMs >
    (flaggedAsFraud ? FRAUD_SLIP_THRESHOLD_MS : OVERDUE_SLIP_THRESHOLD_MS)
  );
}

export function mapDbHostBookingRow(
  row: DbHostBookingRow,
  nowMs: number = Date.now(),
): HostGuestBooking {
  const base = mapDbBookingToLiveBooking(row);
  const session = unwrapJoin(row.session);
  const guest = unwrapJoin(row.guest);
  const guestProfileEmail = guest?.email?.trim() || null;

  return {
    ...base,
    guestEmail: guestProfileEmail ?? base.guestEmail,
    guestUserId: row.guest_user_id ?? null,
    guestProfileEmail,
    isOverdueSlip: isOverduePendingSlip(
      row.status,
      row.created_at,
      nowMs,
      base.slipCheck?.status === 'fraud',
    ),
    overdueReminderSentAt: row.overdue_reminder_sent_at ?? null,
    seatCount: row.seat_count ?? row.adults + row.youths,
    sessionCapacity: session?.capacity ?? null,
    sessionBookedSeats: session?.booked_seats ?? null,
    sessionStatus: session?.status ?? null,
  };
}

export async function fetchListingBookingsForHost(
  listingId: string,
  options?: HostGuestServiceOptions | DbClient,
): Promise<{ bookings: HostGuestBooking[]; error: string | null }> {
  const client = resolveClientArg(options);
  const nowMs =
    options && !isSupabaseClientLike(options) && options.now
      ? options.now.getTime()
      : Date.now();

  const cleanListingId = listingId.trim();
  if (!cleanListingId) {
    return { bookings: [], error: null };
  }

  const { data, error } = await client
    .from('bookings')
    .select(HOST_BOOKING_SELECT)
    .eq('listing_id', cleanListingId)
    .order('created_at', { ascending: false });

  if (error) {
    return { bookings: [], error: error.message };
  }

  const rows = rowsFrom<DbHostBookingRow>(data);
  return {
    bookings: rows.map((row) => mapDbHostBookingRow(row, nowMs)),
    error: null,
  };
}

export async function fetchHostStudioBookingSummaries(
  studioId: string,
  options?: HostGuestServiceOptions | DbClient,
): Promise<{
  summariesByListingId: Record<string, HostListingBookingSummary>;
  error: string | null;
}> {
  const client = resolveClientArg(options);
  const nowMs =
    options && !isSupabaseClientLike(options) && options.now
      ? options.now.getTime()
      : Date.now();

  if (!studioId.trim()) {
    return { summariesByListingId: {}, error: null };
  }

  const { data, error } = await client
    .from('bookings')
    .select(
      'id, listing_id, status, adults, youths, seat_count, created_at, session:sessions(ends_at)',
    )
    .eq('studio_id', studioId.trim());

  if (error) {
    return { summariesByListingId: {}, error: error.message };
  }

  const summaries: Record<string, HostListingBookingSummary> = {};
  const rows = (data ?? []) as Array<{
    id: string;
    listing_id: string;
    status: DbBookingStatus;
    adults: number;
    youths: number;
    seat_count: number | null;
    created_at: string;
    session?: { ends_at: string } | { ends_at: string }[] | null;
  }>;

  for (const row of rows) {
    const existing = summaries[row.listing_id] ?? {
      listingId: row.listing_id,
      bookedSeats: 0,
      checkedInSeats: 0,
      pendingSlipsCount: 0,
      overdueSlipsCount: 0,
      refundPendingCount: 0,
      upcomingConfirmedCount: 0,
    };

    const seats = row.seat_count ?? row.adults + row.youths;

    if (
      row.status === 'pending_verification' ||
      row.status === 'confirmed' ||
      row.status === 'checked_in'
    ) {
      existing.bookedSeats += seats;
    }

    if (row.status === 'checked_in') {
      existing.checkedInSeats += seats;
    }

    if (row.status === 'pending_verification') {
      existing.pendingSlipsCount += 1;
      if (isOverduePendingSlip(row.status, row.created_at, nowMs)) {
        existing.overdueSlipsCount += 1;
      }
    }

    if (row.status === 'cancelled_refund_pending') {
      existing.refundPendingCount += 1;
    }
    const endsAt = unwrapJoin(row.session)?.ends_at;
    if (row.status === 'confirmed' && endsAt && Date.parse(endsAt) > nowMs) {
      existing.upcomingConfirmedCount += 1;
    }

    summaries[row.listing_id] = existing;
  }

  return { summariesByListingId: summaries, error: null };
}

function dispatchNotification(
  send: () => Promise<unknown>,
  fallbackMessage: string,
): Promise<HostNotificationOutcome> {
  return Promise.resolve()
    .then(send)
    .then(
      (): HostNotificationOutcome => ({ dispatched: true, error: null }),
      (err: unknown): HostNotificationOutcome => {
        const message = err instanceof Error ? err.message : fallbackMessage;
        return { dispatched: false, error: message };
      },
    );
}

export function applyHostBookingUpdate(
  existing: HostGuestBooking,
  row: DbBookingRow,
  nowMs: number = Date.now(),
): HostGuestBooking {
  const holdsSeats = (status: DbBookingStatus) =>
    status === 'pending_verification' ||
    status === 'confirmed' ||
    status === 'checked_in';
  const seatDelta =
    Number(holdsSeats(row.status)) - Number(holdsSeats(existing.dbStatus));
  const bookedSeats =
    existing.sessionBookedSeats === null
      ? null
      : Math.max(
          0,
          existing.sessionBookedSeats + seatDelta * existing.seatCount,
        );

  return {
    ...existing,
    status: mapDbStatusToTabStatus(row.status),
    dbStatus: row.status,
    checkedIn: row.status === 'checked_in' || Boolean(row.checked_in_at),
    checkedInAt: row.checked_in_at ?? undefined,
    rejectionReason: row.rejection_reason,
    cancelledAt: row.cancelled_at,
    refundedAt: row.refunded_at,
    transferSlipPath: row.transfer_slip_path,
    isOverdueSlip: isOverduePendingSlip(
      row.status,
      row.created_at,
      nowMs,
      existing.slipCheck?.status === 'fraud',
    ),
    sessionBookedSeats: bookedSeats,
  };
}

export async function approveHostBooking(
  bookingId: string,
  options?: HostNotificationOptions | null,
  clientOverride?: DbClient,
): Promise<HostBookingMutationResult> {
  const { client, notifier: explicitNotifier } = normalizeNotificationOptions(
    options,
    clientOverride,
  );

  const { data, error } = await client.rpc('host_approve_booking', {
    p_booking_id: bookingId,
  });

  if (error) {
    return {
      booking: null,
      error: error.message,
      notification: null,
    };
  }

  if (!data) {
    return {
      booking: null,
      error: 'Unable to approve booking. Please try again.',
      notification: null,
    };
  }

  const booking = rowFrom<DbBookingRow>(data);

  const notifier = resolveNotifier(client, explicitNotifier);

  const notification = notifier
    ? dispatchNotification(
        () =>
          notifier('booking_approved', {
            id: booking.id,
            ticket_code: booking.ticket_code,
            guest_name: booking.guest_name,
            adults: booking.adults,
            youths: booking.youths,
            total: booking.total,
          }),
        'Guest approval email failed',
      )
    : null;

  return { booking, error: null, notification };
}

export async function rejectHostBooking(
  bookingId: string,
  reason: string,
  options?: HostNotificationOptions | null,
  clientOverride?: DbClient,
): Promise<HostBookingMutationResult> {
  const { client, notifier: explicitNotifier } = normalizeNotificationOptions(
    options,
    clientOverride,
  );

  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return {
      booking: null,
      error: 'Please enter a rejection reason before rejecting this slip.',
      notification: null,
    };
  }

  const { data, error } = await client.rpc('host_reject_booking', {
    p_booking_id: bookingId,
    p_reason: trimmedReason,
  });

  if (error) {
    return {
      booking: null,
      error: error.message,
      notification: null,
    };
  }

  if (!data) {
    return {
      booking: null,
      error: 'Unable to reject booking. Please try again.',
      notification: null,
    };
  }

  const booking = rowFrom<DbBookingRow>(data);

  const notifier = resolveNotifier(client, explicitNotifier);

  const notification = notifier
    ? dispatchNotification(
        () =>
          notifier('booking_rejected', {
            id: booking.id,
            ticket_code: booking.ticket_code,
            guest_name: booking.guest_name,
            adults: booking.adults,
            youths: booking.youths,
            total: booking.total,
            rejection_reason: booking.rejection_reason ?? trimmedReason,
          }),
        'Guest rejection email failed',
      )
    : null;

  return { booking, error: null, notification };
}

export async function checkInHostBooking(
  bookingId: string,
  clientOrOptions?: DbClient | HostGuestServiceOptions,
): Promise<{ booking: DbBookingRow | null; error: string | null }> {
  const client = resolveClientArg(clientOrOptions);

  const { data, error } = await client.rpc('host_check_in_booking', {
    p_booking_id: bookingId,
  });

  if (error) {
    return { booking: null, error: error.message };
  }

  if (!data) {
    return { booking: null, error: 'Unable to check in guest.' };
  }

  return {
    booking: rowFrom<DbBookingRow>(data),
    error: null,
  };
}

export async function addHostWalkInGuest(
  params: AddHostWalkInGuestParams,
  clientOrOptions?: DbClient | HostGuestServiceOptions,
): Promise<{ booking: DbBookingRow | null; error: string | null }> {
  const client = resolveClientArg(clientOrOptions);

  const { data, error } = await client.rpc('host_add_walk_in_guest', {
    p_session_id: params.sessionId,
    p_guest_name: params.guestName.trim(),
    p_guest_contact: params.guestContact?.trim() ?? '',
    p_adults: params.adults,
    p_youths: params.youths,
    p_guest_note: nullableArg(params.guestNote?.trim() || null),
    p_check_in_now: Boolean(params.checkInNow),
    ...(params.selectedOptions && params.selectedOptions.length > 0
      ? { p_selected_options: asJson(params.selectedOptions) }
      : {}),
  });

  if (error) {
    return { booking: null, error: error.message };
  }

  if (!data) {
    return { booking: null, error: 'Unable to add walk-in guest.' };
  }

  return {
    booking: rowFrom<DbBookingRow>(data),
    error: null,
  };
}

export async function sendOverdueSlipReminder(
  booking: OverdueSlipReminderTarget,
  options?: HostNotificationOptions | null,
  clientOverride?: DbClient,
): Promise<SendOverdueReminderResult> {
  const { client, notifier: explicitNotifier } = normalizeNotificationOptions(
    options,
    clientOverride,
  );

  const dbStatus =
    ('dbStatus' in booking && booking.dbStatus) ||
    ('status' in booking ? (booking.status as DbBookingStatus) : undefined);

  if (dbStatus !== 'pending_verification') {
    return {
      sent: false,
      skipped: 'Booking is not pending verification',
      error: null,
    };
  }

  const alreadySent =
    ('overdueReminderSentAt' in booking && booking.overdueReminderSentAt) ||
    ('overdue_reminder_sent_at' in booking && booking.overdue_reminder_sent_at);

  if (alreadySent) {
    return {
      sent: false,
      skipped: 'Overdue reminder already sent',
      error: null,
    };
  }

  const ticketCode =
    ('ticketCode' in booking && booking.ticketCode) ||
    ('ticket_code' in booking && booking.ticket_code) ||
    '';
  const guestName =
    ('guestName' in booking && booking.guestName) ||
    ('guest_name' in booking && booking.guest_name) ||
    'Guest';
  const total =
    'totalPrice' in booking && typeof booking.totalPrice === 'number'
      ? booking.totalPrice
      : 'total' in booking && typeof booking.total === 'number'
        ? booking.total
        : 0;

  const notifier = resolveNotifier(client, explicitNotifier);

  if (!notifier) {
    return {
      sent: false,
      skipped: null,
      error: 'No notification transport or Supabase client configured.',
    };
  }

  try {
    await notifier('slip_overdue', {
      id: booking.id,
      ticket_code: ticketCode,
      guest_name: guestName,
      adults: booking.adults,
      youths: booking.youths,
      total,
    });
    return { sent: true, skipped: null, error: null };
  } catch (err) {
    return {
      sent: false,
      skipped: null,
      error: err instanceof Error ? err.message : 'Overdue reminder failed',
    };
  }
}
