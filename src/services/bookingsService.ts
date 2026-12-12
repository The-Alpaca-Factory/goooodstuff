import {
  latestSlipCheck,
  type SlipCheckStatus,
  type SlipCheckSummary,
} from '../utils/slipCheck';
import { getSessionUser } from '../lib/sessionUser';
import { supabase } from '../lib/supabase';
import {
  createWorkerNotifier,
  createTransportNotifier,
  type BookingNotifier,
} from '../lib/bookingNotifications';
import type { EmailTransport } from '../lib/emailTransport';
import {
  ALL_CATEGORIES,
  extractBangkokDateAndTime,
  getPresetPhotoForCategory,
} from '../data/listings';
import { formatPaymentMethodLabel } from '../utils/payment';
import { migrateLegacyActivityImageUrl } from '../utils/url';
import type {
  ListingCategory,
  Booking,
  BookingTab,
  CancellationPolicy,
  PaymentMethod,
  SelectedBookingOption,
  SelectedBookingOptionInput,
} from '../types';
import type { DbClient } from '../lib/supabase';

export type DbBookingStatus =
  | 'pending_verification'
  | 'confirmed'
  | 'checked_in'
  | 'rejected'
  | 'cancelled_refund_pending'
  | 'refunded'
  | 'cancelled';

export type DbBookingPaymentMethod = PaymentMethod;

export interface DbBookingSessionSummary {
  id: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  booked_seats: number;
  status: string;
}

export interface DbBookingListingSummary {
  id: string;
  slug: string;
  title: string;
  category: string;
  custom_category_label: string | null;
  neighborhood: string;
  meeting_point: string;
  duration_hours: number | string;
  images: unknown;
}

export interface DbBookingStudioSummary {
  id: string;
  name: string;
}

export interface DbPaymentVerification {
  status: SlipCheckStatus;
  reason: string | null;
  provider_ref: string | null;
  raw_code?: string | null;
  amount: number | string | null;
  created_at: string;
}

export interface DbBookingRow {
  id: string;
  ticket_code: string;
  session_id: string;
  listing_id: string;
  studio_id: string;
  guest_user_id: string | null;
  guest_name: string;
  guest_contact: string;
  guest_note: string | null;
  adults: number;
  youths: number;
  seat_count: number;
  unit_price_snapshot: number;
  youth_price_snapshot: number;
  subtotal: number;
  total: number;
  selected_options?: SelectedBookingOption[] | null;
  cancellation_policy_snapshot: CancellationPolicy;
  payment_method: DbBookingPaymentMethod;
  transfer_slip_path: string | null;
  slip_replaced_at?: string | null;
  payment_verifications?: DbPaymentVerification[] | null;
  rejection_reason: string | null;
  is_walk_in: boolean;
  status: DbBookingStatus;
  checked_in_at: string | null;
  cancelled_at: string | null;
  refunded_at: string | null;
  created_at: string;
  updated_at: string;
  session?: DbBookingSessionSummary | DbBookingSessionSummary[] | null;
  listing?: DbBookingListingSummary | DbBookingListingSummary[] | null;
  studio?: DbBookingStudioSummary | DbBookingStudioSummary[] | null;
}

export interface LiveBooking extends Booking {
  source: 'supabase' | 'local';
  sessionId: string;
  listingId: string;
  studioId: string;
  startsAt: string;
  endsAt: string;
  dbStatus: DbBookingStatus;
  dbPaymentMethod: DbBookingPaymentMethod;
  cancellationPolicySnapshot: CancellationPolicy;
  transferSlipPath?: string | null;
  slipCheck?: SlipCheckSummary | null;
  slipReplaced?: boolean;
  slipReplacedAt?: string | null;
  rejectionReason?: string | null;
  cancelledAt?: string | null;
  refundedAt?: string | null;
}

export interface CreateFreeBookingParams {
  sessionId: string;
  adults: number;
  youths: number;
  guestName: string;
  guestContact: string;
  guestNote?: string | null;
  selectedOptions?: SelectedBookingOptionInput[];
}

export interface CreatePaidBookingParams {
  sessionId: string;
  adults: number;
  youths: number;
  guestName: string;
  guestContact: string;
  transferSlipPath: string;
  // Browser-read bank reference; untrusted, it can only send a Booking to Host review
  transferSlipRefHint?: string | null;
  guestNote?: string | null;
  selectedOptions?: SelectedBookingOptionInput[];
}

export interface CreatePaidBookingOptions {
  client?: DbClient | null;
  notifier?: BookingNotifier | null;
  emailTransport?: EmailTransport | null;
  notificationContext?: {
    hostEmail: string;
    listingTitle: string;
  };
}

export interface CreatePaidBookingResult {
  booking: DbBookingRow | null;
  error: string | null;
  notificationDispatched: boolean;
  notificationError: string | null;
}

export interface UploadTransferSlipResult {
  path: string | null;
  error: string | null;
}

export const BOOKING_RATE_LIMIT_MESSAGE =
  'Too many attempts. Please try again in a few minutes.';
const BOOKING_RATE_LIMIT_SQLSTATE = 'PT429';

function bookingErrorMessage(error: { message: string; code?: string }) {
  return error.code === BOOKING_RATE_LIMIT_SQLSTATE ||
    error.message === 'rate_limited'
    ? BOOKING_RATE_LIMIT_MESSAGE
    : error.message;
}

export const TRANSFER_SLIPS_BUCKET = 'transfer-slips';
export const TRANSFER_SLIP_MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TRANSFER_SLIP_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface BookingStatusDisplay {
  code: DbBookingStatus | BookingTab;
  label: string;
  shortLabel: string;
  tone:
    | 'confirmed'
    | 'pending'
    | 'checked_in'
    | 'warning'
    | 'destructive'
    | 'neutral';
  isTicketIssued: boolean;
}

const VALID_CATEGORIES = new Set<string>([...ALL_CATEGORIES, 'Other']);

function unwrapJoin<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function resolveCategory(raw: string | undefined): ListingCategory {
  if (raw && VALID_CATEGORIES.has(raw)) {
    return raw as ListingCategory;
  }
  return 'Other';
}

function resolveImageUrl(rawUrl: string): string {
  const trimmed = migrateLegacyActivityImageUrl(rawUrl.trim());
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:image/')
  ) {
    return trimmed;
  }
  const base = import.meta.env?.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const cleanPath = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
  if (normalizedBase !== '/' && trimmed.startsWith(normalizedBase)) {
    return trimmed;
  }
  return `${normalizedBase}${cleanPath}`;
}

function extractCoverImage(
  rawImages: unknown,
  category: ListingCategory,
  title: string,
): string {
  if (Array.isArray(rawImages)) {
    for (const item of rawImages) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.url === 'string' && obj.url.trim()) {
        return resolveImageUrl(obj.url);
      }
    }
  }
  return getPresetPhotoForCategory(category, title).url;
}

function computeDurationLabel(
  durationHoursRaw: number | string | undefined,
  startsAt?: string,
  endsAt?: string,
): string {
  let hours = Number(durationHoursRaw);
  if ((!hours || Number.isNaN(hours)) && startsAt && endsAt) {
    const diffMs = new Date(endsAt).getTime() - new Date(startsAt).getTime();
    if (!Number.isNaN(diffMs) && diffMs > 0) {
      hours = diffMs / (1000 * 60 * 60);
    }
  }
  if (!hours || Number.isNaN(hours) || hours <= 0) {
    return '2 hrs';
  }
  if (hours < 1) {
    return `${Math.max(15, Math.round(hours * 60))} min`;
  }
  if (hours === 1) return '1 hr';
  return `${Number.isInteger(hours) ? hours : Number(hours.toFixed(1))} hrs`;
}

export function mapDbStatusToTabStatus(status: DbBookingStatus): BookingTab {
  switch (status) {
    case 'pending_verification':
    case 'confirmed':
      return 'upcoming';
    case 'checked_in':
      return 'completed';
    case 'rejected':
    case 'cancelled_refund_pending':
    case 'refunded':
    case 'cancelled':
      return 'cancelled';
  }
}

export function isLiveBooking(booking: Booking): booking is LiveBooking {
  return (
    'dbStatus' in booking &&
    typeof (booking as LiveBooking).dbStatus === 'string'
  );
}

export function getBookingStatusDisplay(
  booking: Booking | LiveBooking,
): BookingStatusDisplay {
  if (isLiveBooking(booking)) {
    switch (booking.dbStatus) {
      case 'confirmed':
        return {
          code: 'confirmed',
          label: 'Confirmed',
          shortLabel: 'Confirmed',
          tone: 'confirmed',
          isTicketIssued: true,
        };
      case 'checked_in':
        return {
          code: 'checked_in',
          label: 'Checked In',
          shortLabel: 'Checked In',
          tone: 'checked_in',
          isTicketIssued: true,
        };
      case 'pending_verification':
        return {
          code: 'pending_verification',
          label: 'Pending Host Verification',
          shortLabel: 'Pending Verification',
          tone: 'pending',
          isTicketIssued: false,
        };
      case 'rejected':
        return {
          code: 'rejected',
          label: 'Payment Rejected',
          shortLabel: 'Rejected',
          tone: 'destructive',
          isTicketIssued: false,
        };
      case 'cancelled_refund_pending':
        return {
          code: 'cancelled_refund_pending',
          label: 'Cancelled · Refund Pending',
          shortLabel: 'Refund pending',
          tone: 'warning',
          isTicketIssued: false,
        };
      case 'refunded':
        return {
          code: 'refunded',
          label: 'Refunded',
          shortLabel: 'Refunded',
          tone: 'neutral',
          isTicketIssued: false,
        };
      case 'cancelled':
        return {
          code: 'cancelled',
          label: 'Cancelled',
          shortLabel: 'Cancelled',
          tone: 'destructive',
          isTicketIssued: false,
        };
    }
  }

  switch (booking.status) {
    case 'completed':
      return {
        code: 'completed',
        label: 'Checked In',
        shortLabel: 'Checked In',
        tone: 'checked_in',
        isTicketIssued: true,
      };
    case 'cancelled':
      return {
        code: 'cancelled',
        label: 'Cancelled',
        shortLabel: 'Cancelled',
        tone: 'destructive',
        isTicketIssued: false,
      };
    default:
      return {
        code: 'upcoming',
        label: 'Confirmed · Upcoming',
        shortLabel: 'Confirmed',
        tone: 'confirmed',
        isTicketIssued: true,
      };
  }
}

export function formatBookingPaymentLabel(
  booking: Booking | LiveBooking,
): string {
  if (isLiveBooking(booking)) {
    switch (booking.dbPaymentMethod) {
      case 'free':
        return 'Free booking';
      case 'walk_in':
        return 'Walk-in Guest';
      case 'promptpay':
        return 'PromptPay';
    }
  }
  if (booking.totalPrice <= 0) {
    return 'Free booking';
  }
  return formatPaymentMethodLabel(booking.paymentMethod, booking.cardLast4);
}

export function mapDbBookingToLiveBooking(row: DbBookingRow): LiveBooking {
  const session = unwrapJoin(row.session);
  const listing = unwrapJoin(row.listing);
  const studio = unwrapJoin(row.studio);

  const startsAt = session?.starts_at ?? row.created_at;
  const endsAt = session?.ends_at ?? startsAt;
  const startBangkok = extractBangkokDateAndTime(startsAt);

  const category = resolveCategory(listing?.category);
  const title = listing?.title?.trim() || 'Local Listing';
  const neighborhood = listing?.neighborhood?.trim() || 'Bangkok';
  const meetingPoint = listing?.meeting_point?.trim() || neighborhood;

  return {
    id: row.id,
    ticketCode: row.ticket_code,
    activitySlug: listing?.slug ?? '',
    activityTitle: title,
    activityImage: extractCoverImage(listing?.images, category, title),
    category,
    customCategoryLabel:
      category === 'Other'
        ? listing?.custom_category_label?.trim() || undefined
        : undefined,
    neighborhood,
    meetingPoint,
    hostName: studio?.name?.trim() || 'Local Studio',
    date: startBangkok.dateIso,
    time: startBangkok.time,
    durationLabel: computeDurationLabel(
      listing?.duration_hours,
      startsAt,
      endsAt,
    ),
    adults: row.adults,
    youths: row.youths,
    unitAdultPrice: row.unit_price_snapshot,
    unitYouthPrice: row.youth_price_snapshot,
    totalPrice: row.total,
    ...(Array.isArray(row.selected_options) && row.selected_options.length > 0
      ? { selectedOptions: row.selected_options }
      : {}),
    guestName: row.guest_name,
    guestContact: row.guest_contact,
    guestNote: row.guest_note ?? undefined,
    notes: row.guest_note ?? undefined,
    isWalkIn: row.is_walk_in,
    paymentMethod: row.payment_method,
    status: mapDbStatusToTabStatus(row.status),
    checkedIn: row.status === 'checked_in' || Boolean(row.checked_in_at),
    checkedInAt: row.checked_in_at ?? undefined,
    createdAt: row.created_at,
    source: 'supabase',
    sessionId: row.session_id,
    listingId: row.listing_id,
    studioId: row.studio_id,
    startsAt,
    endsAt,
    dbStatus: row.status,
    dbPaymentMethod: row.payment_method,
    cancellationPolicySnapshot: row.cancellation_policy_snapshot,
    transferSlipPath: row.transfer_slip_path,
    slipCheck: latestSlipCheck(row.payment_verifications),
    slipReplaced: Boolean(row.slip_replaced_at),
    slipReplacedAt: row.slip_replaced_at ?? null,
    rejectionReason: row.rejection_reason,
    cancelledAt: row.cancelled_at,
    refundedAt: row.refunded_at,
  };
}

const BOOKING_DETAIL_SELECT = `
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
  )
`;

export async function createFreeBooking(
  params: CreateFreeBookingParams,
  client: DbClient | null = supabase,
): Promise<{ booking: DbBookingRow | null; error: string | null }> {
  if (!client) {
    return { booking: null, error: 'Supabase is not configured.' };
  }

  const { data, error } = await client.rpc('create_free_booking', {
    p_session_id: params.sessionId,
    p_adults: params.adults,
    p_youths: params.youths,
    p_guest_name: params.guestName.trim(),
    p_guest_contact: params.guestContact.trim(),
    p_guest_note: params.guestNote?.trim() || null,
    ...(params.selectedOptions && params.selectedOptions.length > 0
      ? { p_selected_options: params.selectedOptions }
      : {}),
  });

  if (error) {
    return { booking: null, error: bookingErrorMessage(error) };
  }

  if (!data) {
    return {
      booking: null,
      error: 'Unable to create booking. Please try again.',
    };
  }

  return {
    booking: data as unknown as DbBookingRow,
    error: null,
  };
}

function randomShortHex(bytes = 6): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const arr = new Uint8Array(bytes);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random()
    .toString(16)
    .slice(2, 2 + bytes * 2)
    .padEnd(bytes * 2, '0');
}

function slipDataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid Transfer Slip image data.');
  }
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const base64 = match[2];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return {
    blob: new Blob([bytes], { type: mimeType }),
    mimeType,
  };
}

function extensionForSlipMime(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/jpeg':
    case 'image/jpg':
      return '.jpg';
    default:
      return '';
  }
}

function sanitizeSlipFilename(filename: string, mimeType: string): string {
  const baseOnly = filename.split(/[\\/]/).pop() ?? 'transfer-slip';
  const dotIdx = baseOnly.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? baseOnly.slice(0, dotIdx) : baseOnly;
  const safeStem =
    rawStem
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'transfer-slip';
  const safeExt = extensionForSlipMime(mimeType) || '.jpg';
  return `${safeStem}${safeExt}`;
}

function formatTransferSlipError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('mime') || lower.includes('invalid type')) {
    return 'Please upload a JPG, PNG, or WebP image of your Transfer Slip.';
  }
  if (
    lower.includes('size') ||
    lower.includes('payload too large') ||
    lower.includes('413')
  ) {
    return 'Transfer Slip image must be 5 MB or smaller.';
  }
  return raw;
}

export async function uploadTransferSlip(
  fileOrBlob: File | Blob | string,
  filename: string,
  client: DbClient | null = supabase,
): Promise<UploadTransferSlipResult> {
  if (!client) {
    return { path: null, error: 'Supabase is not configured.' };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return {
      path: null,
      error:
        authError?.message ||
        'Please sign in before uploading a Transfer Slip.',
    };
  }

  let uploadBlob: Blob;
  let contentType: string;

  try {
    if (typeof fileOrBlob === 'string') {
      const parsed = slipDataUrlToBlob(fileOrBlob.trim());
      uploadBlob = parsed.blob;
      contentType = parsed.mimeType;
    } else {
      uploadBlob = fileOrBlob;
      const rawMime = (fileOrBlob.type || 'image/jpeg').toLowerCase();
      contentType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    }
  } catch (err) {
    return {
      path: null,
      error:
        err instanceof Error ? err.message : 'Invalid Transfer Slip image.',
    };
  }

  if (!ALLOWED_TRANSFER_SLIP_MIMES.has(contentType)) {
    return {
      path: null,
      error: 'Please upload a JPG, PNG, or WebP image of your Transfer Slip.',
    };
  }

  if (uploadBlob.size <= 0) {
    return {
      path: null,
      error: 'Transfer Slip file appears to be empty.',
    };
  }

  if (uploadBlob.size > TRANSFER_SLIP_MAX_BYTES) {
    return {
      path: null,
      error: 'Transfer Slip image must be 5 MB or smaller.',
    };
  }

  const safeName = sanitizeSlipFilename(filename, contentType);
  const objectPath = `${user.id}/${Date.now()}-${randomShortHex(6)}-${safeName}`;

  const { error: uploadError } = await client.storage
    .from(TRANSFER_SLIPS_BUCKET)
    .upload(objectPath, uploadBlob, {
      contentType,
      upsert: false,
      cacheControl: '3600',
    });

  if (uploadError) {
    return {
      path: null,
      error: formatTransferSlipError(uploadError.message),
    };
  }

  return {
    path: objectPath,
    error: null,
  };
}

export async function createTransferSlipSignedUrl(
  slipPath: string,
  expiresInSeconds = 300,
  client: DbClient | null = supabase,
): Promise<{ signedUrl: string | null; error: string | null }> {
  const cleanPath = slipPath.trim();
  if (!client || !cleanPath) {
    return { signedUrl: null, error: 'Missing Supabase client or slip path.' };
  }

  const { data, error } = await client.storage
    .from(TRANSFER_SLIPS_BUCKET)
    .createSignedUrl(cleanPath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    return {
      signedUrl: null,
      error:
        error?.message ?? 'Unable to generate signed URL for Transfer Slip.',
    };
  }

  return { signedUrl: data.signedUrl, error: null };
}

export async function createPaidBooking(
  params: CreatePaidBookingParams,
  options?: CreatePaidBookingOptions,
): Promise<CreatePaidBookingResult> {
  const client = options?.client !== undefined ? options.client : supabase;
  if (!client) {
    return {
      booking: null,
      error: 'Supabase is not configured.',
      notificationDispatched: false,
      notificationError: null,
    };
  }

  const { data, error } = await client.rpc('create_paid_booking', {
    p_session_id: params.sessionId,
    p_adults: params.adults,
    p_youths: params.youths,
    p_guest_name: params.guestName.trim(),
    p_guest_contact: params.guestContact.trim(),
    p_transfer_slip_path: params.transferSlipPath.trim(),
    ...(params.transferSlipRefHint
      ? { p_transfer_slip_ref_hint: params.transferSlipRefHint }
      : {}),
    p_guest_note: params.guestNote?.trim() || null,
    ...(params.selectedOptions && params.selectedOptions.length > 0
      ? { p_selected_options: params.selectedOptions }
      : {}),
  });

  if (error) {
    return {
      booking: null,
      error: bookingErrorMessage(error),
      notificationDispatched: false,
      notificationError: null,
    };
  }

  if (!data) {
    return {
      booking: null,
      error: 'Unable to submit your booking right now. Please try again.',
      notificationDispatched: false,
      notificationError: null,
    };
  }

  const booking = data as unknown as DbBookingRow;

  let notificationDispatched = false;
  let notificationError: string | null = null;

  const notifier: BookingNotifier | null =
    options?.notifier !== undefined
      ? options.notifier
      : options?.emailTransport && options?.notificationContext
        ? createTransportNotifier(
            options.emailTransport,
            async () => options.notificationContext!,
          )
        : createWorkerNotifier(client);

  if (notifier) {
    try {
      await notifier('slip_uploaded', {
        id: booking.id,
        ticket_code: booking.ticket_code,
        guest_name: booking.guest_name,
        adults: booking.adults,
        youths: booking.youths,
        total: booking.total,
      });
      notificationDispatched = true;
    } catch (err) {
      notificationError =
        err instanceof Error ? err.message : 'Host notification failed';
    }
  }

  return {
    booking,
    error: null,
    notificationDispatched,
    notificationError,
  };
}

export async function replaceTransferSlip(
  bookingId: string,
  newPath: string,
  refHint: string | null = null,
  client: DbClient | null = supabase,
): Promise<{ error: string | null }> {
  if (!client) return { error: 'Supabase is not configured.' };
  const { error } = await client.rpc('guest_replace_transfer_slip', {
    p_booking_id: bookingId,
    p_new_path: newPath,
    ...(refHint ? { p_ref_hint: refHint } : {}),
  });
  return { error: error ? error.message : null };
}

export async function fetchMyBookings(
  client: DbClient | null = supabase,
): Promise<{ bookings: LiveBooking[]; error: string | null }> {
  if (!client) {
    return { bookings: [], error: null };
  }

  const {
    data: { user },
    error: userError,
  } = await getSessionUser(client);

  if (userError) {
    return { bookings: [], error: userError.message };
  }
  if (!user) {
    return { bookings: [], error: null };
  }

  const { data, error } = await client
    .from('bookings')
    .select(BOOKING_DETAIL_SELECT)
    .eq('guest_user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) {
    return { bookings: [], error: error.message };
  }

  const rows = (data ?? []) as unknown as DbBookingRow[];
  return {
    bookings: rows.map(mapDbBookingToLiveBooking),
    error: null,
  };
}

export async function fetchBookingById(
  bookingId: string,
  client: DbClient | null = supabase,
): Promise<{ booking: LiveBooking | null; error: string | null }> {
  const cleanId = bookingId.trim();
  if (!client || !cleanId) {
    return { booking: null, error: null };
  }

  const { data, error } = await client
    .from('bookings')
    .select(BOOKING_DETAIL_SELECT)
    .eq('id', cleanId)
    .maybeSingle();

  if (error) {
    return { booking: null, error: error.message };
  }

  if (!data) {
    return { booking: null, error: null };
  }

  return {
    booking: mapDbBookingToLiveBooking(data as unknown as DbBookingRow),
    error: null,
  };
}

export async function fetchBookingHostContact(
  bookingId: string,
  client: DbClient | null = supabase,
): Promise<{ hostContact: string | null; error: string | null }> {
  const cleanId = bookingId.trim();
  if (!client || !cleanId) {
    return { hostContact: null, error: null };
  }

  const { data, error } = await client.rpc('get_booking_host_contact', {
    p_booking_id: cleanId,
  });

  if (error) {
    return { hostContact: null, error: error.message };
  }

  const contact = typeof data === 'string' && data.trim() ? data.trim() : null;
  return { hostContact: contact, error: null };
}
