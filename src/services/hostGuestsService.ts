import { getSessionUser } from '../lib/sessionUser';
import { supabase as defaultSupabase } from '../lib/supabase';
import {
  createWorkerNotifier,
  createTransportNotifier,
  type BookingNotificationContext,
  type BookingNotifier,
} from '../lib/bookingNotifications';
import type { EmailTransport } from '../lib/emailTransport';
import { extractBangkokDateAndTime, formatDateShort } from '../data/listings';
import {
  mapDbBookingToLiveBooking,
  mapDbStatusToTabStatus,
  type DbBookingRow,
  type DbBookingStatus,
  type LiveBooking,
} from './bookingsService';
import type { DbClient } from '../lib/supabase';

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
}

export interface HostGuestServiceOptions {
  client?: DbClient | null;
  now?: Date;
}

export interface HostNotificationOptions {
  client?: DbClient | null;
  emailTransport?: EmailTransport | null;
  notifier?: BookingNotifier | null;
  notificationContext?: Partial<BookingNotificationContext>;
}

export interface HostBookingMutationResult {
  booking: DbBookingRow | null;
  error: string | null;
  notification: Promise<HostNotificationOutcome> | null;
}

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
}

export interface SendOverdueReminderResult {
  sent: boolean;
  skipped: string | null;
  error: string | null;
}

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

function isSupabaseClientLike(value: unknown): value is DbClient {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    'rpc' in (value as Record<string, unknown>) &&
    typeof (value as { rpc?: unknown }).rpc === 'function'
  );
}

function normalizeNotificationOptions(
  emailTransportOrOptions?: EmailTransport | HostNotificationOptions | null,
  clientOverride?: DbClient | null,
): {
  client: DbClient | null;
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

function resolveClientArg(
  clientOrOptions?: DbClient | HostGuestServiceOptions | null,
): DbClient | null {
  if (clientOrOptions === null) return null;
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

async function resolveBookingNotificationContext(
  client: DbClient,
  bookingId: string,
  overrides?: Partial<BookingNotificationContext>,
): Promise<BookingNotificationContext> {
  const { data } = await client
    .from('bookings')
    .select(HOST_BOOKING_SELECT)
    .eq('id', bookingId)
    .maybeSingle();

  const row = data as unknown as DbHostBookingRow | null;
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
  if (!hostEmail) {
    const { data: userData } = await getSessionUser(client);
    hostEmail = userData.user?.email ?? null;
  }

  return {
    hostEmail,
    guestEmail: overrides?.guestEmail ?? guest?.email ?? null,
    listingTitle: overrides?.listingTitle ?? listing?.title ?? 'your listing',
    listingSlug: overrides?.listingSlug ?? listing?.slug ?? null,
    studioName: overrides?.studioName ?? studio?.name ?? null,
    sessionDateLabel,
    sessionTimeLabel,
    meetingPoint: overrides?.meetingPoint ?? listing?.meeting_point ?? null,
    rejectionReason:
      overrides?.rejectionReason ?? row?.rejection_reason ?? null,
  };
}

export async function fetchListingBookingsForHost(
  listingId: string,
  options?: HostGuestServiceOptions | DbClient | null,
): Promise<{ bookings: HostGuestBooking[]; error: string | null }> {
  const client = resolveClientArg(options);
  const nowMs =
    options && !isSupabaseClientLike(options) && options.now
      ? options.now.getTime()
      : Date.now();

  if (!client) {
    return { bookings: [], error: 'Supabase is not configured.' };
  }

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

  const rows = (data ?? []) as unknown as DbHostBookingRow[];
  return {
    bookings: rows.map((row) => mapDbHostBookingRow(row, nowMs)),
    error: null,
  };
}

export async function fetchHostStudioBookingSummaries(
  studioId: string,
  options?: HostGuestServiceOptions | DbClient | null,
): Promise<{
  summariesByListingId: Record<string, HostListingBookingSummary>;
  error: string | null;
}> {
  const client = resolveClientArg(options);
  const nowMs =
    options && !isSupabaseClientLike(options) && options.now
      ? options.now.getTime()
      : Date.now();

  if (!client || !studioId.trim()) {
    return { summariesByListingId: {}, error: null };
  }

  const { data, error } = await client
    .from('bookings')
    .select('id, listing_id, status, adults, youths, seat_count, created_at')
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
  }>;

  for (const row of rows) {
    const existing = summaries[row.listing_id] ?? {
      listingId: row.listing_id,
      bookedSeats: 0,
      checkedInSeats: 0,
      pendingSlipsCount: 0,
      overdueSlipsCount: 0,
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
        console.error(message, err);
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
  emailTransportOrOptions?: EmailTransport | HostNotificationOptions | null,
  clientOverride?: DbClient | null,
): Promise<HostBookingMutationResult> {
  const {
    client,
    emailTransport,
    notifier: explicitNotifier,
    notificationContext,
  } = normalizeNotificationOptions(emailTransportOrOptions, clientOverride);

  if (!client) {
    return {
      booking: null,
      error: 'Supabase is not configured.',
      notification: null,
    };
  }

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

  const booking = data as unknown as DbBookingRow;

  const notifier: BookingNotifier | null =
    explicitNotifier !== undefined
      ? explicitNotifier
      : emailTransport
        ? createTransportNotifier(emailTransport, async () =>
            resolveBookingNotificationContext(
              client,
              booking.id,
              notificationContext,
            ),
          )
        : createWorkerNotifier(client);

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
  emailTransportOrOptions?: EmailTransport | HostNotificationOptions | null,
  clientOverride?: DbClient | null,
): Promise<HostBookingMutationResult> {
  const {
    client,
    emailTransport,
    notifier: explicitNotifier,
    notificationContext,
  } = normalizeNotificationOptions(emailTransportOrOptions, clientOverride);

  if (!client) {
    return {
      booking: null,
      error: 'Supabase is not configured.',
      notification: null,
    };
  }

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

  const booking = data as unknown as DbBookingRow;

  const notifier: BookingNotifier | null =
    explicitNotifier !== undefined
      ? explicitNotifier
      : emailTransport
        ? createTransportNotifier(emailTransport, async () =>
            resolveBookingNotificationContext(client, booking.id, {
              ...notificationContext,
              rejectionReason: booking.rejection_reason ?? trimmedReason,
            }),
          )
        : createWorkerNotifier(client);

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
  clientOrOptions?: DbClient | HostGuestServiceOptions | null,
): Promise<{ booking: DbBookingRow | null; error: string | null }> {
  const client = resolveClientArg(clientOrOptions);
  if (!client) {
    return { booking: null, error: 'Supabase is not configured.' };
  }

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
    booking: data as unknown as DbBookingRow,
    error: null,
  };
}

export async function addHostWalkInGuest(
  params: AddHostWalkInGuestParams,
  clientOrOptions?: DbClient | HostGuestServiceOptions | null,
): Promise<{ booking: DbBookingRow | null; error: string | null }> {
  const client = resolveClientArg(clientOrOptions);
  if (!client) {
    return { booking: null, error: 'Supabase is not configured.' };
  }

  const { data, error } = await client.rpc('host_add_walk_in_guest', {
    p_session_id: params.sessionId,
    p_guest_name: params.guestName.trim(),
    p_guest_contact: params.guestContact?.trim() ?? '',
    p_adults: params.adults,
    p_youths: params.youths,
    p_guest_note: params.guestNote?.trim() || null,
    p_check_in_now: Boolean(params.checkInNow),
  });

  if (error) {
    return { booking: null, error: error.message };
  }

  if (!data) {
    return { booking: null, error: 'Unable to add walk-in guest.' };
  }

  return {
    booking: data as unknown as DbBookingRow,
    error: null,
  };
}

export async function sendOverdueSlipReminder(
  booking: OverdueSlipReminderTarget,
  emailTransportOrOptions?: EmailTransport | HostNotificationOptions | null,
  clientOverride?: DbClient | null,
): Promise<SendOverdueReminderResult> {
  const {
    client,
    emailTransport,
    notifier: explicitNotifier,
    notificationContext,
  } = normalizeNotificationOptions(emailTransportOrOptions, clientOverride);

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

  const notifier: BookingNotifier | null =
    explicitNotifier !== undefined
      ? explicitNotifier
      : emailTransport
        ? createTransportNotifier(emailTransport, async () => {
            const directHostEmail =
              notificationContext?.hostEmail ??
              ('hostEmail' in booking ? booking.hostEmail : null);
            const directListingTitle =
              notificationContext?.listingTitle ??
              ('activityTitle' in booking ? booking.activityTitle : undefined);

            if (directHostEmail && directListingTitle) {
              return {
                hostEmail: directHostEmail,
                listingTitle: directListingTitle,
                sessionDateLabel:
                  notificationContext?.sessionDateLabel ??
                  ('date' in booking && booking.date
                    ? formatDateShort(booking.date)
                    : null),
                sessionTimeLabel:
                  notificationContext?.sessionTimeLabel ??
                  ('time' in booking ? (booking.time ?? null) : null),
              };
            }

            if (client) {
              return resolveBookingNotificationContext(
                client,
                booking.id,
                notificationContext,
              );
            }

            return {
              hostEmail: directHostEmail ?? null,
              listingTitle: directListingTitle ?? 'your listing',
            };
          })
        : client
          ? createWorkerNotifier(client)
          : null;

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
