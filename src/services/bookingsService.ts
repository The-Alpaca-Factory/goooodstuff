import { selectedOptionsKey } from '../utils/bookingOptions';
import {
  latestSlipCheck,
  type SlipCheckStatus,
  type SlipCheckSummary,
} from '../../shared/utils/slipCheck';
import { getSessionUser } from '../lib/sessionUser';
import { supabase } from '../lib/supabase';
import {
  resolveNotifier,
  type BookingNotifier,
} from '../lib/bookingNotifications';
import {
  ALL_CATEGORIES,
  extractBangkokDateAndTime,
  getPresetPhotoForCategory,
} from '../../shared/data/listings';
import {
  buildUploadObjectPath,
  sanitizeUploadFilename,
  unwrapJoin,
  getOwnerError,
} from './serviceHelpers';
import { migrateLegacyActivityImageUrl } from '../../shared/utils/url';
import { getSafeGoogleMapsUrl } from '../utils/studioProfile';
import type {
  ListingCategory,
  Booking,
  BookingTab,
  CancellationPolicy,
  PaymentMethod,
  SelectedBookingOption,
  SelectedBookingOptionInput,
} from '../../shared/types';
import type { DbClient } from '../lib/supabase';
import {
  asJson,
  nullableArg,
  rowFrom,
  rowsFrom,
  type Result,
} from './typedSupabase';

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
  google_maps_url?: string | null;
  status?: string | null;
}

export interface DbBookingStudioSummary {
  id: string;
  name: string;
  default_meeting_point?: string | null;
  default_google_maps_url?: string | null;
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
  paid_to_previous_qr?: boolean;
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
  sessionStatus?: string | null;
  mapUrl?: string | null;
  guestUserId?: string | null;
  dbPaymentMethod: DbBookingPaymentMethod;
  cancellationPolicySnapshot: CancellationPolicy;
  transferSlipPath?: string | null;
  slipCheck?: SlipCheckSummary | null;
  slipReplaced?: boolean;
  slipReplacedAt?: string | null;
  // Set when the Booking was made against a previous Static PromptPay QR; only the Host's query reads it
  paidToPreviousQr?: boolean;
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
  // ID of the Static PromptPay QR the Guest was shown; left out, the current one is assumed
  promptPayQrId?: string | null;
}

export interface CreatePaidBookingOptions {
  client?: DbClient;
  notifier?: BookingNotifier | null;
}

export type CreatePaidBookingResult = Result<{
  booking: DbBookingRow | null;
  notificationDispatched: boolean;
  notificationError: string | null;
}>;

export type UploadTransferSlipResult = Result<{
  path: string | null;
}>;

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

const VALID_CATEGORIES = new Set<string>([...ALL_CATEGORIES, 'Other']);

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

// The Session comes first: a booked Session keeps its times when the Host changes the Listing's duration
function computeDurationLabel(
  durationHoursRaw: number | string | undefined,
  startsAt?: string,
  endsAt?: string,
): string {
  const sessionHours =
    (Date.parse(endsAt ?? '') - Date.parse(startsAt ?? '')) / (1000 * 60 * 60);
  const hours = sessionHours > 0 ? sessionHours : Number(durationHoursRaw);
  if (!hours || Number.isNaN(hours) || hours <= 0) {
    return '2 hrs';
  }
  if (hours < 1) {
    return `${Math.max(15, Math.round(hours * 60))} min`;
  }
  const rounded = Number(hours.toFixed(1));
  return rounded === 1 ? '1 hr' : `${rounded} hrs`;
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

type BookingListingFields = Pick<
  LiveBooking,
  | 'activitySlug'
  | 'activityTitle'
  | 'activityImage'
  | 'category'
  | 'customCategoryLabel'
  | 'neighborhood'
  | 'meetingPoint'
  | 'hostName'
  | 'durationLabel'
  | 'mapUrl'
>;

function mapBookingListingFields(row: DbBookingRow): BookingListingFields {
  const listing = unwrapJoin(row.listing);
  const studio = unwrapJoin(row.studio);
  const session = unwrapJoin(row.session);

  const category = resolveCategory(listing?.category);
  const title = listing?.title?.trim() || 'Local Listing';
  const neighborhood = listing?.neighborhood?.trim() || 'Bangkok';
  const meetingPoint = listing?.meeting_point?.trim() || neighborhood;

  return {
    // A deleted Listing has no page to link to
    activitySlug: listing?.status === 'deleted' ? '' : (listing?.slug ?? ''),
    activityTitle: title,
    activityImage: extractCoverImage(listing?.images, category, title),
    category,
    customCategoryLabel:
      category === 'Other'
        ? listing?.custom_category_label?.trim() || undefined
        : undefined,
    neighborhood,
    meetingPoint,
    mapUrl: (() => {
      const direct = getSafeGoogleMapsUrl(listing?.google_maps_url);
      if (direct) return direct;
      const studioMaps = getSafeGoogleMapsUrl(studio?.default_google_maps_url);
      if (!studioMaps) return null;
      const listingPoint = listing?.meeting_point?.trim() ?? '';
      const studioPoint = studio?.default_meeting_point?.trim() ?? '';
      if (listingPoint && studioPoint && listingPoint !== studioPoint) {
        return null;
      }
      return studioMaps;
    })(),
    hostName: studio?.name?.trim() || 'Local Studio',
    durationLabel: computeDurationLabel(
      listing?.duration_hours,
      session?.starts_at,
      session?.ends_at,
    ),
  };
}

type BookingLifecycleFields = Pick<
  LiveBooking,
  | 'status'
  | 'checkedIn'
  | 'checkedInAt'
  | 'dbStatus'
  | 'guestUserId'
  | 'transferSlipPath'
  | 'slipCheck'
  | 'slipReplaced'
  | 'slipReplacedAt'
  | 'paidToPreviousQr'
  | 'rejectionReason'
  | 'cancelledAt'
  | 'refundedAt'
>;

function mapBookingLifecycleFields(row: DbBookingRow): BookingLifecycleFields {
  return {
    status: mapDbStatusToTabStatus(row.status),
    checkedIn: row.status === 'checked_in' || Boolean(row.checked_in_at),
    checkedInAt: row.checked_in_at ?? undefined,
    dbStatus: row.status,
    guestUserId: row.guest_user_id,
    transferSlipPath: row.transfer_slip_path,
    slipCheck: latestSlipCheck(row.payment_verifications),
    slipReplaced: Boolean(row.slip_replaced_at),
    slipReplacedAt: row.slip_replaced_at ?? null,
    ...(row.paid_to_previous_qr ? { paidToPreviousQr: true } : {}),
    rejectionReason: row.rejection_reason,
    cancelledAt: row.cancelled_at,
    refundedAt: row.refunded_at,
  };
}

export function mapDbBookingToLiveBooking(row: DbBookingRow): LiveBooking {
  const session = unwrapJoin(row.session);

  const startsAt = session?.starts_at ?? row.created_at;
  const endsAt = session?.ends_at ?? startsAt;
  const startBangkok = extractBangkokDateAndTime(startsAt);

  return {
    id: row.id,
    ticketCode: row.ticket_code,
    ...mapBookingListingFields(row),
    date: startBangkok.dateIso,
    time: startBangkok.time,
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
    createdAt: row.created_at,
    source: 'supabase',
    sessionId: row.session_id,
    listingId: row.listing_id,
    studioId: row.studio_id,
    startsAt,
    endsAt,
    ...(session?.status ? { sessionStatus: session.status } : {}),
    dbPaymentMethod: row.payment_method,
    cancellationPolicySnapshot: row.cancellation_policy_snapshot,
    ...mapBookingLifecycleFields(row),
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
    images,
    google_maps_url,
    status
  ),
  studio:studios (
    id,
    name,
    default_meeting_point,
    default_google_maps_url
  )
`;

export async function createFreeBooking(
  params: CreateFreeBookingParams,
  client: DbClient = supabase,
  notifier?: BookingNotifier | null,
): Promise<{ booking: DbBookingRow | null; error: string | null }> {
  const { data, error } = await client.rpc('create_free_booking', {
    p_session_id: params.sessionId,
    p_adults: params.adults,
    p_youths: params.youths,
    p_guest_name: params.guestName.trim(),
    p_guest_contact: params.guestContact.trim(),
    p_guest_note: nullableArg(params.guestNote?.trim() || null),
    ...(params.selectedOptions && params.selectedOptions.length > 0
      ? { p_selected_options: asJson(params.selectedOptions) }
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

  const booking = rowFrom<DbBookingRow>(data);
  const notify = resolveNotifier(client, notifier);
  if (notify) {
    try {
      // The Host push is best effort: the Booking is saved and the Host sees it in the Guest List
      await notify('free_booking_confirmed', {
        id: booking.id,
        ticket_code: booking.ticket_code,
        guest_name: booking.guest_name,
        adults: booking.adults,
        youths: booking.youths,
        total: booking.total,
      });
    } catch {
      // Ignored on purpose
    }
  }

  return { booking, error: null };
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
  ownerId: string,
  fileOrBlob: File | Blob | string,
  filename: string,
  client: DbClient = supabase,
): Promise<UploadTransferSlipResult> {
  const ownerError = await getOwnerError(
    client,
    ownerId,
    'Please sign in before uploading a Transfer Slip.',
  );
  if (ownerError) {
    return { path: null, error: ownerError };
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

  const safeName = sanitizeUploadFilename(filename, contentType, {
    defaultStem: 'transfer-slip',
    maxStemLength: 40,
    keepRawExtension: false,
  });
  const objectPath = buildUploadObjectPath(ownerId, safeName, 12);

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
  client: DbClient = supabase,
): Promise<{ signedUrl: string | null; error: string | null }> {
  const cleanPath = slipPath.trim();
  if (!cleanPath) {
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
  const client = options?.client ?? supabase;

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
    ...(params.promptPayQrId
      ? { p_promptpay_qr_id: params.promptPayQrId }
      : {}),
    p_guest_note: nullableArg(params.guestNote?.trim() || null),
    ...(params.selectedOptions && params.selectedOptions.length > 0
      ? { p_selected_options: asJson(params.selectedOptions) }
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

  const booking = rowFrom<DbBookingRow>(data);

  let notificationDispatched = false;
  let notificationError: string | null = null;

  const notifier = resolveNotifier(client, options?.notifier);

  if (notifier) {
    try {
      // The Guest cannot act on a failed Host email; the Booking is saved and the Host sees it in the Guest List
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
  client: DbClient = supabase,
): Promise<{ error: string | null }> {
  const { error } = await client.rpc('guest_replace_transfer_slip', {
    p_booking_id: bookingId,
    p_new_path: newPath,
    ...(refHint ? { p_ref_hint: refHint } : {}),
  });
  return { error: error ? error.message : null };
}

export async function fetchMyBookings(
  client: DbClient = supabase,
): Promise<{ bookings: LiveBooking[]; error: string | null }> {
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

  const rows = rowsFrom<DbBookingRow>(data);
  return {
    bookings: rows.map(mapDbBookingToLiveBooking),
    error: null,
  };
}

export interface BookingAttempt {
  sessionId: string;
  adults: number;
  youths: number;
  paymentMethod: 'free' | 'promptpay';
  selectedOptions?: SelectedBookingOptionInput[];
  startedAt: string;
}

// A phone clock ahead of the server's would put startedAt after the Booking's created_at, so look back this far
const ATTEMPT_CLOCK_SKEW_MS = 2 * 60 * 1000;

// After a lost answer: did the server make this Guest's Booking anyway?
export async function findBookingForAttempt(
  userId: string,
  attempt: BookingAttempt,
  client: DbClient = supabase,
): Promise<{ booking: DbBookingRow | null; error: string | null }> {
  const since = new Date(
    Date.parse(attempt.startedAt) - ATTEMPT_CLOCK_SKEW_MS,
  ).toISOString();
  const { data, error } = await client
    .from('bookings')
    .select('*')
    .eq('guest_user_id', userId)
    .eq('session_id', attempt.sessionId)
    .eq('adults', attempt.adults)
    .eq('youths', attempt.youths)
    .eq('payment_method', attempt.paymentMethod)
    .gte('created_at', since)
    .order('created_at', { ascending: false });
  if (error) return { booking: null, error: error.message };
  const wanted = selectedOptionsKey(attempt.selectedOptions);
  const booking = rowsFrom<DbBookingRow>(data).find(
    (row) => selectedOptionsKey(row.selected_options) === wanted,
  );
  return { booking: booking ?? null, error: null };
}

export async function fetchBookingById(
  bookingId: string,
  client: DbClient = supabase,
): Promise<{ booking: LiveBooking | null; error: string | null }> {
  const cleanId = bookingId.trim();
  if (!cleanId) {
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
    booking: mapDbBookingToLiveBooking(rowFrom<DbBookingRow>(data)),
    error: null,
  };
}

export async function fetchBookingHostContact(
  bookingId: string,
  client: DbClient = supabase,
): Promise<{ hostContact: string | null; error: string | null }> {
  const cleanId = bookingId.trim();
  if (!cleanId) {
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
