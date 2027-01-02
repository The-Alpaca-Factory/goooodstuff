import { currentLanguage } from '../i18n/i18n';
import { getSessionUser } from '../lib/sessionUser';
import {
  ALL_CATEGORIES,
  extractBangkokDateAndTime,
} from '../../shared/data/listings';
import { formatDateShort } from '../../shared/utils/format';
import {
  describePassedTime,
  isUpcomingSession,
  MIN_DURATION_HOURS,
} from '../utils/listingForm';
import { getSafeGoogleMapsUrl } from '../utils/studioProfile';
import { queryKeys } from '../lib/queryKeys';
import {
  STUDIO_PUBLIC_COLUMNS,
  getSupabase,
  type StudioPublicRow,
  type StudioRow,
} from '../lib/supabase';
import {
  buildUploadObjectPath,
  getOwnerError,
  randomShortHex,
  resolveClient,
  sanitizeUploadFilename,
} from './serviceHelpers';
import { attachStudioPrivateFieldsToOne } from './studioPrivateFields';
import {
  mapDbListingToListing,
  type DbListingRow,
  type DbSessionRow,
} from './listingsService';
import { mapDbSession } from '../../shared/services/listingCardMapper';
import type {
  ListingAbout,
  ListingCategory,
  ListingImage,
  ListingScheduleConfig,
  ListingVideo,
  CancellationPolicy,
  HostSessionInput,
  Listing,
  ListingStatus,
  PricingOption,
  PromptPayQrConfig,
  Session,
  MapPin,
} from '../../shared/types';
import { materializeHostSessions } from '../utils/scheduleGenerator';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { QueryClient } from '@tanstack/react-query';
import type { Database } from '../lib/database.types';
import { fetchHostPaymentDetails, PRIVATE_QR_BUCKET } from './paymentQrService';
import type { DbClient } from '../lib/supabase';
import { asJson, rowFrom, rowsFrom, type Result } from './typedSupabase';

export type ListingAssetBucket = 'listing-covers' | typeof PRIVATE_QR_BUCKET;

export interface HostListingServiceOptions {
  client?: SupabaseClient;
  queryClient?: QueryClient;
  userId?: string;
}

export type { HostSessionInput };
export type LoadedSession = Pick<Session, 'id' | 'startsAt'>;

export interface HostListingInput {
  // The User who pressed save: the Listing and its images are written only for them
  ownerId: string;
  slug?: string;
  title: string;
  tagline?: string;
  category?: ListingCategory;
  categories?: ListingCategory[];
  customCategoryLabel?: string;
  customCategories?: string[];
  neighborhood: string;
  meetingPoint: string;
  meetingNote?: string;
  googleMapsUrl?: string | null;
  venuePin?: MapPin | null;
  highlights?: string[];
  hostIds?: string[];
  level?: string;
  price: number;
  pricingOptions?: PricingOption[];
  youthAllowed?: boolean;
  youthPrice?: number;
  youthNote?: string;
  durationHours: number;
  maxGroupSize: number;
  cancellationPolicy: CancellationPolicy;
  images: ListingImage[];
  video?: ListingVideo | null;
  about: ListingAbout;
  promptPayQr?: PromptPayQrConfig | null;
  status: ListingStatus;
  slots?: Record<string, string[]>;
  sessions?: HostSessionInput[];
  // The Sessions the form showed: an edit of a Published Listing deletes no other
  loadedSessions?: LoadedSession[];
  // `dateIso|HH:mm` times the Host removed in this form: one that is wanted again was added again
  removedSessionTimes?: string[];
  scheduleConfig?: ListingScheduleConfig | null;
}

export type UploadListingAssetResult = Result<{
  url: string | null;
  path: string | null;
}>;

export type FetchMyStudioListingsResult = Result<{
  studio: StudioRow | null;
  listings: Listing[];
}>;

export type FetchMyListingResult = Result<{
  studio: StudioRow | null;
  listing: Listing | null;
}>;

export type HostListingMutationResult = Result<{
  listing: Listing | null;
  // An edit saves the Listing before its Sessions, so a Session error can follow a Listing that changed
  listingSaved?: boolean;
  // New Sessions of an edit, also of one that then failed. Unconfirmed: the insert gave an error, or no answer
  insertedSessions?: Session[];
  unconfirmedSessions?: LoadedSession[];
}>;

export type UpdateSessionCapacityResult = Result<{
  session: DbSessionRow | null;
}>;

const HOST_LISTING_SELECT = `
  id,
  studio_id,
  slug,
  title,
  tagline,
  category,
  custom_category_label,
  categories,
  custom_categories,
  neighborhood,
  meeting_point,
  meeting_note,
  google_maps_url,
  venue_lat,
  venue_lng,
  highlights,
  host_ids,
  pricing_options,
  schedule_config,
  level,
  price,
  youth_allowed,
  youth_price,
  youth_note,
  duration_hours,
  max_group_size,
  cancellation_policy,
  images,
  video,
  about,
  status,
  rating_avg,
  review_count,
  created_at,
  updated_at,
  studio:studios (
    id,
    name,
    bio,
    primary_neighborhood,
    verification_status,
    default_meeting_point,
    default_google_maps_url
  ),
  sessions (
    id,
    listing_id,
    starts_at,
    ends_at,
    capacity,
    booked_seats,
    status,
    cancel_reason,
    host_marked_full
  )
`;

export function formatHostListingError(
  rawMessage: string | null | undefined,
): string {
  const msg = rawMessage?.trim() ?? '';
  if (!msg) return 'Something went wrong while saving your listing.';

  if (/approved Host Verification/i.test(msg)) {
    return 'Host Verification must be approved before publishing a paid workshop. Free (฿0) workshops can be published immediately, or you can save this paid workshop as a draft.';
  }
  if (/Static PromptPay QR/i.test(msg)) {
    return 'Paid listings require an uploaded Static PromptPay QR before publishing. Upload your QR or save as a draft.';
  }
  if (
    /chk_sessions_booked_le_capacity/i.test(msg) ||
    /reduce session capacity/i.test(msg)
  ) {
    return msg.includes('already booked')
      ? msg
      : 'Cannot lower session capacity below already-booked seats.';
  }
  if (/Cannot delete a session that already has/i.test(msg)) {
    return msg;
  }
  if (/row-level security/i.test(msg)) {
    return 'Permission denied. Make sure you are signed in as the Studio owner.';
  }
  if (/mime type/i.test(msg) || /not supported/i.test(msg)) {
    return 'Please upload a valid JPG, PNG, or WebP image (up to 5 MB).';
  }
  return msg;
}

export function dataUrlToBlob(dataUrl: string): {
  blob: Blob;
  mimeType: string;
} {
  const trimmed = dataUrl.trim();
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(trimmed);
  if (!match) {
    throw new Error('Invalid image data URL.');
  }
  const mimeType = match[1].trim().toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return {
    blob: new Blob([bytes], { type: mimeType }),
    mimeType,
  };
}

export async function uploadListingAsset(
  ownerId: string,
  bucket: ListingAssetBucket,
  fileOrBlob: File | Blob | string,
  filename: string,
  options?: HostListingServiceOptions,
): Promise<UploadListingAssetResult> {
  const client = resolveClient(options);

  const ownerError = await getOwnerError(
    client,
    ownerId,
    'Please sign in before uploading files.',
  );
  if (ownerError) {
    return { url: null, path: null, error: ownerError };
  }

  let uploadBlob: Blob;
  let contentType: string;

  try {
    if (typeof fileOrBlob === 'string') {
      if (!fileOrBlob.trim().startsWith('data:')) {
        return {
          url: fileOrBlob.trim(),
          path: null,
          error: null,
        };
      }
      const parsed = dataUrlToBlob(fileOrBlob);
      uploadBlob = parsed.blob;
      contentType = parsed.mimeType;
    } else {
      uploadBlob = fileOrBlob;
      contentType = fileOrBlob.type || 'image/jpeg';
    }
  } catch (err) {
    return {
      url: null,
      path: null,
      error: err instanceof Error ? err.message : 'Invalid image file.',
    };
  }

  const safeName = sanitizeUploadFilename(filename, contentType, {
    defaultStem: 'asset',
    maxStemLength: 48,
    keepRawExtension: true,
  });
  const objectPath = buildUploadObjectPath(ownerId, safeName, 6);

  const { error: uploadError } = await client.storage
    .from(bucket)
    .upload(objectPath, uploadBlob, {
      contentType,
      upsert: false,
      cacheControl: '3600',
    });

  if (uploadError) {
    return {
      url: null,
      path: null,
      error: formatHostListingError(uploadError.message),
    };
  }

  const realClient = options?.client ?? (await getSupabase());
  const { data: publicUrlData } = realClient.storage
    .from(bucket)
    .getPublicUrl(objectPath);
  // A private object is stored as a reference that only an authorised request can open
  const url =
    bucket === PRIVATE_QR_BUCKET
      ? publicUrlData.publicUrl.replace(
          '/object/public/',
          '/object/authenticated/',
        )
      : publicUrlData.publicUrl;

  return {
    url,
    path: objectPath,
    error: null,
  };
}

function mapHostDbListing(row: DbListingRow): Listing {
  // Pass epoch 0 so Host Studio retains visibility of all non-cancelled sessions during editing
  const mapped = mapDbListingToListing(row, new Date(0), {
    preserveEmptyImages: true,
  });
  // The form shows a refused link with its field error, instead of swapping in the Studio's
  const saved = row.google_maps_url?.trim();
  return {
    ...mapped,
    ...(saved && !getSafeGoogleMapsUrl(saved) ? { googleMapsUrl: saved } : {}),
    isHostCreated: true,
  };
}

function slugifyListingTitle(title: string): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `listing-${randomShortHex(6)}`;
}

export function buildSessionRangesFromSessionTimes(
  sessionTimes: Record<string, string[]>,
  durationHours: number,
  capacity: number,
): HostSessionInput[] {
  return materializeHostSessions(sessionTimes, durationHours, capacity);
}

function normalizeDesiredSessions(input: HostListingInput): HostSessionInput[] {
  if (Array.isArray(input.sessions) && input.sessions.length > 0) {
    return input.sessions
      .filter((s) => s.startsAt && s.endsAt)
      .map((s) => ({
        id: s.id,
        startsAt: new Date(s.startsAt).toISOString(),
        endsAt: new Date(s.endsAt).toISOString(),
        capacity: Math.max(
          1,
          Math.round(Number(s.capacity) || input.maxGroupSize || 8),
        ),
        status: s.status ?? 'open',
      }))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  if (input.slots) {
    return buildSessionRangesFromSessionTimes(
      input.slots,
      input.durationHours,
      input.maxGroupSize,
    );
  }

  return [];
}

const SAVE_SIGN_IN_MESSAGE = 'Please sign in to save your listing.';
const SESSION_TOO_SHORT = 'A Session must last at least 30 minutes';

// The database refuses these, and the Listing is written first, so they are refused before any write
function isTooShort({ startsAt, endsAt }: HostSessionInput): boolean {
  const ms = Date.parse(endsAt) - Date.parse(startsAt);
  return ms > 0 && ms < MIN_DURATION_HOURS * 3_600_000;
}

async function resolveImagesForStorage(
  ownerId: string,
  images: ListingImage[],
  options?: HostListingServiceOptions,
): Promise<{ images: ListingImage[]; error: string | null }> {
  const resolved: ListingImage[] = [];
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const trimmedUrl = img.url?.trim() ?? '';
    if (!trimmedUrl) continue;

    if (trimmedUrl.startsWith('data:')) {
      const upload = await uploadListingAsset(
        ownerId,
        'listing-covers',
        trimmedUrl,
        `cover-${i + 1}.jpg`,
        options,
      );
      if (upload.error || !upload.url) {
        return {
          images: [],
          error: upload.error ?? 'Failed to upload cover photo.',
        };
      }
      resolved.push({
        url: upload.url,
        alt: img.alt?.trim() || 'Workshop cover photo',
        ...(img.caption?.trim() ? { caption: img.caption.trim() } : {}),
      });
    } else {
      resolved.push({
        url: trimmedUrl,
        alt: img.alt?.trim() || 'Workshop cover photo',
        ...(img.caption?.trim() ? { caption: img.caption.trim() } : {}),
      });
    }
  }
  return { images: resolved, error: null };
}

async function resolvePromptPayQrForStorage(
  ownerId: string,
  promptPayQr: PromptPayQrConfig | null | undefined,
  options?: HostListingServiceOptions,
): Promise<{ promptPayQr: PromptPayQrConfig | null; error: string | null }> {
  const rawUrl = promptPayQr?.qrImageUrl?.trim() ?? '';
  if (!rawUrl) {
    return { promptPayQr: null, error: null };
  }

  let finalUrl = rawUrl;
  if (rawUrl.startsWith('data:')) {
    const upload = await uploadListingAsset(
      ownerId,
      PRIVATE_QR_BUCKET,
      rawUrl,
      'promptpay-qr.png',
      options,
    );
    if (upload.error || !upload.url) {
      return {
        promptPayQr: null,
        error: upload.error ?? 'Failed to upload Static PromptPay QR.',
      };
    }
    finalUrl = upload.url;
  }

  return {
    promptPayQr: {
      qrImageUrl: finalUrl,
      ...(promptPayQr?.accountName?.trim()
        ? { accountName: promptPayQr.accountName.trim() }
        : {}),
      ...(promptPayQr?.promptPayId?.trim()
        ? { promptPayId: promptPayQr.promptPayId.trim() }
        : {}),
      ...(promptPayQr?.promptPayTarget
        ? { promptPayTarget: promptPayQr.promptPayTarget }
        : {}),
    },
    error: null,
  };
}

const PRESET_CATEGORIES = new Set<string>(ALL_CATEGORIES);

function normalizePresetCategories(
  raw: readonly string[] | undefined,
): ListingCategory[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ListingCategory>();
  const result: ListingCategory[] = [];
  for (const item of raw) {
    const trimmed = typeof item === 'string' ? item.trim() : '';
    if (!PRESET_CATEGORIES.has(trimmed)) continue;
    const cat = trimmed as ListingCategory;
    if (seen.has(cat)) continue;
    seen.add(cat);
    result.push(cat);
  }
  return result;
}

function normalizeStringList(raw: readonly string[] | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    const trimmed = typeof item === 'string' ? item.trim() : '';
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function syncCategoriesForDb(input: HostListingInput): {
  category: ListingCategory;
  customCategoryLabel: string | null;
  categories: ListingCategory[];
  customCategories: string[];
} {
  if (input.categories !== undefined || input.customCategories !== undefined) {
    let categories = normalizePresetCategories(input.categories);
    let customCategories = normalizeStringList(input.customCategories);
    if (
      categories.length === 0 &&
      input.category &&
      PRESET_CATEGORIES.has(input.category)
    ) {
      categories = [input.category];
    }
    if (customCategories.length === 0 && input.customCategoryLabel?.trim()) {
      customCategories = [input.customCategoryLabel.trim()];
    }
    const category: ListingCategory = categories[0] ?? 'Other';
    const customCategoryLabel =
      category === 'Other' ? (customCategories[0] ?? null) : null;
    return {
      category,
      customCategoryLabel,
      categories,
      customCategories,
    };
  }

  const fallbackCategory: ListingCategory = input.category ?? 'Other';
  const categories = PRESET_CATEGORIES.has(fallbackCategory)
    ? [fallbackCategory]
    : [];
  const legacyCustom =
    fallbackCategory === 'Other' ? input.customCategoryLabel?.trim() || '' : '';
  const customCategories = legacyCustom ? [legacyCustom] : [];
  return {
    category: fallbackCategory,
    customCategoryLabel: legacyCustom || null,
    categories,
    customCategories,
  };
}

function sanitizePricingOptions(
  options: readonly PricingOption[],
): PricingOption[] {
  const seenIds = new Set<string>();
  const sanitized: PricingOption[] = [];
  for (let i = 0; i < options.length && sanitized.length < 6; i++) {
    const opt = options[i];
    const cleanName = typeof opt.name === 'string' ? opt.name.trim() : '';
    if (!cleanName) continue;
    let id = typeof opt.id === 'string' ? opt.id.trim() : '';
    if (!id) id = `pkg-${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    seenIds.add(id);

    const price = Math.max(0, Math.round(Number(opt.price) || 0));
    const seatsPerUnit = Math.min(
      10,
      Math.max(1, Math.round(Number(opt.seatsPerUnit) || 1)),
    );
    const description =
      typeof opt.description === 'string' ? opt.description.trim() : '';
    sanitized.push({
      id,
      name: cleanName,
      price,
      seatsPerUnit,
      ...(description ? { description } : {}),
    });
  }
  return sanitized;
}

function buildListingDbPayload(
  input: HostListingInput,
  images: ListingImage[],
  promptPayQr: PromptPayQrConfig | null,
) {
  const cleanTitle = input.title.trim();
  const sanitizedPricingOptions =
    input.pricingOptions !== undefined
      ? sanitizePricingOptions(input.pricingOptions)
      : undefined;
  const cleanPrice =
    sanitizedPricingOptions && sanitizedPricingOptions.length > 0
      ? Math.min(...sanitizedPricingOptions.map((opt) => opt.price))
      : Math.max(0, Math.round(Number(input.price) || 0));
  const youthAllowed = Boolean(input.youthAllowed);
  const youthPrice = youthAllowed
    ? Math.max(
        0,
        Math.round(
          input.youthPrice !== undefined ? input.youthPrice : cleanPrice,
        ),
      )
    : cleanPrice;
  const durationHours = Math.max(0.5, Number(input.durationHours) || 2);
  const maxGroupSize = Math.max(1, Math.round(Number(input.maxGroupSize) || 8));
  const cancellationPolicy: CancellationPolicy =
    input.cancellationPolicy === 'non_refundable'
      ? 'non_refundable'
      : input.cancellationPolicy === 'reschedule_48h'
        ? 'reschedule_48h'
        : 'free_24h';
  const syncedCategories = syncCategoriesForDb(input);

  return {
    title: cleanTitle,
    tagline: input.tagline?.trim() ?? '',
    category: syncedCategories.category,
    custom_category_label: syncedCategories.customCategoryLabel,
    categories: syncedCategories.categories,
    custom_categories: syncedCategories.customCategories,
    neighborhood: input.neighborhood.trim(),
    meeting_point: input.meetingPoint.trim(),
    meeting_note: input.meetingNote?.trim() ?? '',
    ...(input.googleMapsUrl !== undefined
      ? { google_maps_url: getSafeGoogleMapsUrl(input.googleMapsUrl) }
      : {}),
    ...(input.venuePin !== undefined
      ? {
          venue_lat: input.venuePin?.lat ?? null,
          venue_lng: input.venuePin?.lng ?? null,
        }
      : {}),
    ...(input.highlights !== undefined
      ? { highlights: normalizeStringList(input.highlights) }
      : {}),
    ...(input.hostIds !== undefined
      ? { host_ids: normalizeStringList(input.hostIds) }
      : {}),
    ...(sanitizedPricingOptions !== undefined
      ? { pricing_options: asJson(sanitizedPricingOptions) }
      : {}),
    ...(input.scheduleConfig !== undefined
      ? {
          schedule_config: input.scheduleConfig
            ? asJson(input.scheduleConfig)
            : null,
        }
      : {}),
    level: input.level?.trim() || 'All levels',
    price: cleanPrice,
    youth_allowed: youthAllowed,
    youth_price: youthPrice,
    youth_note:
      input.youthNote?.trim() ||
      (youthAllowed ? 'Kids welcome' : 'Adults only (18+)'),
    duration_hours: durationHours,
    max_group_size: maxGroupSize,
    cancellation_policy: cancellationPolicy,
    images: asJson(images),
    video: input.video ? asJson(input.video) : null,
    about: asJson({
      intro: input.about.intro?.trim() ?? '',
      steps: (input.about.steps ?? []).filter(
        (s) => s.title.trim().length > 0 || s.description.trim().length > 0,
      ),
      included: (input.about.included ?? [])
        .map((i) => i.trim())
        .filter(Boolean),
      ...(input.about.takeHome?.trim()
        ? { takeHome: input.about.takeHome.trim() }
        : {}),
      goodToKnow: (input.about.goodToKnow ?? [])
        .map((g) => g.trim())
        .filter(Boolean),
    }),
    promptpay_qr_url: promptPayQr?.qrImageUrl ?? null,
    promptpay_account_name: promptPayQr?.accountName ?? null,
    promptpay_id: promptPayQr?.promptPayId ?? null,
    promptpay_target_type: promptPayQr?.promptPayTarget?.type ?? null,
    promptpay_target: promptPayQr?.promptPayTarget?.target ?? null,
    status: input.status,
  };
}

// The owning Host's QR and PromptPay Target come from the database, not from the table columns
async function mapHostListingRows(
  client: DbClient,
  rows: DbListingRow[],
): Promise<{ listings: Listing[]; error: string | null }> {
  const { details, error } = await fetchHostPaymentDetails(
    client,
    rows.map((row) => row.id),
  );
  // Never map without them: a save would then remove the QR
  if (error) return { listings: [], error };
  const byListing = new Map(details.map((d) => [d.listing_id, d.destination]));
  return {
    listings: rows.map((row) =>
      mapHostDbListing({
        ...row,
        payment_destination: byListing.get(row.id) ?? null,
      }),
    ),
    error: null,
  };
}

async function fetchListingById(
  client: DbClient,
  listingId: string,
): Promise<{ listing: Listing | null; error: string | null }> {
  const { data, error } = await client
    .from('listings')
    .select(HOST_LISTING_SELECT)
    .eq('id', listingId)
    .neq('status', 'deleted')
    .maybeSingle();

  if (error) {
    return { listing: null, error: formatHostListingError(error.message) };
  }
  if (!data) {
    return { listing: null, error: 'Listing not found.' };
  }
  const mapped = await mapHostListingRows(client, [
    rowFrom<DbListingRow>(data),
  ]);
  return { listing: mapped.listings[0] ?? null, error: mapped.error };
}

export async function fetchMyStudioListings(
  options?: HostListingServiceOptions,
): Promise<FetchMyStudioListingsResult> {
  const client = resolveClient(options);

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError) {
    return { studio: null, listings: [], error: authError.message };
  }
  if (!user) {
    return { studio: null, listings: [], error: null };
  }

  const { data: publicStudio, error: studioError } = await client
    .from('studios')
    .select(STUDIO_PUBLIC_COLUMNS)
    .eq('owner_id', user.id)
    .maybeSingle<StudioPublicRow>();

  if (studioError) {
    return { studio: null, listings: [], error: studioError.message };
  }
  if (!publicStudio) {
    return { studio: null, listings: [], error: null };
  }

  const { row: studio, error: privateError } =
    await attachStudioPrivateFieldsToOne(client, publicStudio);
  if (privateError) {
    return { studio: null, listings: [], error: privateError };
  }

  const { data: listingRows, error: listingsError } = await client
    .from('listings')
    .select(HOST_LISTING_SELECT)
    .eq('studio_id', studio.id)
    // RLS still shows a deleted one to an admin, or to a Host who booked it
    .neq('status', 'deleted')
    .order('created_at', { ascending: false });

  if (listingsError) {
    return { studio, listings: [], error: listingsError.message };
  }

  const mapped = await mapHostListingRows(
    client,
    rowsFrom<DbListingRow>(listingRows),
  );
  return { studio, listings: mapped.listings, error: mapped.error };
}

export async function fetchMyListingBySlug(
  slug: string,
  options?: HostListingServiceOptions,
): Promise<FetchMyListingResult> {
  const client = resolveClient(options);
  const cleanSlug = slug.trim();
  if (!cleanSlug) {
    return { studio: null, listing: null, error: null };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return { studio: null, listing: null, error: authError?.message ?? null };
  }

  const { data: publicStudio, error: studioError } = await client
    .from('studios')
    .select(STUDIO_PUBLIC_COLUMNS)
    .eq('owner_id', user.id)
    .maybeSingle<StudioPublicRow>();

  if (studioError) {
    return { studio: null, listing: null, error: studioError.message };
  }
  if (!publicStudio) {
    return { studio: null, listing: null, error: null };
  }

  const { row: studio, error: privateError } =
    await attachStudioPrivateFieldsToOne(client, publicStudio);
  if (privateError) {
    return { studio: null, listing: null, error: privateError };
  }

  const { data, error } = await client
    .from('listings')
    .select(HOST_LISTING_SELECT)
    .eq('studio_id', studio.id)
    .eq('slug', cleanSlug)
    .neq('status', 'deleted')
    .maybeSingle();

  if (error) {
    return { studio, listing: null, error: error.message };
  }
  if (!data) {
    return { studio, listing: null, error: null };
  }

  const mapped = await mapHostListingRows(client, [
    rowFrom<DbListingRow>(data),
  ]);
  return {
    studio,
    listing: mapped.listings[0] ?? null,
    error: mapped.error,
  };
}

type OwnedStudioResult =
  | { studio: StudioPublicRow; userId: string; error: null }
  | { studio: null; userId: null; error: string };

async function requireOwnedStudio(
  client: DbClient,
): Promise<OwnedStudioResult> {
  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return {
      studio: null,
      userId: null,
      error: authError?.message || 'Please sign in to create a listing.',
    };
  }

  const { data: studio, error: studioError } = await client
    .from('studios')
    .select(STUDIO_PUBLIC_COLUMNS)
    .eq('owner_id', user.id)
    .maybeSingle<StudioPublicRow>();

  if (studioError) {
    return { studio: null, userId: null, error: studioError.message };
  }
  if (!studio) {
    return {
      studio: null,
      userId: null,
      error:
        'Complete Host onboarding to create your Studio before adding listings.',
    };
  }
  return { studio, userId: user.id, error: null };
}

type ListingPayload = ReturnType<typeof buildListingDbPayload>;

type ListingPayloadResult =
  | { payload: ListingPayload; error: null }
  | { payload: null; error: string };

async function buildPayloadWithUploads(
  client: DbClient,
  input: HostListingInput,
  options?: HostListingServiceOptions,
): Promise<ListingPayloadResult> {
  const [resolvedImagesRes, resolvedQrRes] = await Promise.all([
    resolveImagesForStorage(input.ownerId, input.images, options),
    resolvePromptPayQrForStorage(input.ownerId, input.promptPayQr, options),
  ]);

  if (resolvedImagesRes.error) {
    return { payload: null, error: resolvedImagesRes.error };
  }
  if (resolvedQrRes.error) {
    return { payload: null, error: resolvedQrRes.error };
  }

  // Asked last, just before the first write: the User can change during any wait
  const ownerError = await getOwnerError(
    client,
    input.ownerId,
    SAVE_SIGN_IN_MESSAGE,
  );
  if (ownerError) {
    return { payload: null, error: ownerError };
  }

  return {
    payload: buildListingDbPayload(
      input,
      resolvedImagesRes.images,
      resolvedQrRes.promptPayQr,
    ),
    error: null,
  };
}

type ListingInsertPayload = Omit<
  Database['public']['Tables']['listings']['Insert'],
  'studio_id' | 'slug'
>;

async function insertListingWithUniqueSlug(
  client: DbClient,
  studioId: string,
  baseSlug: string,
  payload: ListingInsertPayload,
): Promise<{ id: string | null; error: string | null }> {
  let lastError: string | null = null;

  for (let attempt = 0; attempt < 4; attempt++) {
    const candidateSlug =
      attempt === 0 ? baseSlug : `${baseSlug}-${randomShortHex(4)}`;

    const { data, error } = await client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: candidateSlug,
        ...payload,
      })
      .select('id')
      .single<{ id: string }>();

    if (!error && data?.id) {
      return { id: data.id, error: null };
    }

    if (error?.code === '23505' && /slug/i.test(error.message)) {
      lastError = error.message;
      continue;
    }

    return { id: null, error: formatHostListingError(error?.message) };
  }

  return { id: null, error: lastError };
}

function toSessionInsertRow(listingId: string, s: HostSessionInput) {
  return {
    listing_id: listingId,
    starts_at: s.startsAt,
    ends_at: s.endsAt,
    capacity: s.capacity,
    status: s.status ?? 'open',
  };
}

async function insertSessionsOrRollback(
  client: DbClient,
  listingId: string,
  sessions: HostSessionInput[],
): Promise<string | null> {
  if (sessions.length === 0) return null;

  const { error: sessionsError } = await client
    .from('sessions')
    .insert(sessions.map((s) => toSessionInsertRow(listingId, s)));

  if (sessionsError) {
    await client.from('listings').delete().eq('id', listingId);
    return formatHostListingError(sessionsError.message);
  }
  return null;
}

export async function createListingWithSessions(
  input: HostListingInput,
  options?: HostListingServiceOptions,
): Promise<HostListingMutationResult> {
  const client = resolveClient(options);

  const owned = await requireOwnedStudio(client);
  if (owned.error !== null) {
    return { listing: null, error: owned.error };
  }

  // The Studio comes from the session, so a changed User would get this Listing in theirs
  if (owned.userId !== input.ownerId) {
    return { listing: null, error: SAVE_SIGN_IN_MESSAGE };
  }

  const desiredSessions = normalizeDesiredSessions(input);
  if (desiredSessions.some(isTooShort)) {
    return { listing: null, error: SESSION_TOO_SHORT };
  }

  const built = await buildPayloadWithUploads(client, input, options);
  if (built.error !== null) {
    return { listing: null, error: built.error };
  }

  const baseSlug = input.slug?.trim() || slugifyListingTitle(input.title);

  const inserted = await insertListingWithUniqueSlug(
    client,
    owned.studio.id,
    baseSlug,
    built.payload,
  );
  if (!inserted.id) {
    return {
      listing: null,
      error: inserted.error ?? 'Failed to create listing.',
    };
  }

  const sessionsError = await insertSessionsOrRollback(
    client,
    inserted.id,
    desiredSessions,
  );
  if (sessionsError !== null) {
    return { listing: null, error: sessionsError };
  }

  return fetchListingById(client, inserted.id);
}

interface SessionPlan {
  toUpdate: Array<{
    existing: DbSessionRow;
    desired: HostSessionInput;
    keepTimes: boolean;
  }>;
  toInsert: HostSessionInput[];
  toDelete: DbSessionRow[];
}

type SessionPlanResult =
  | { plan: SessionPlan; error: null }
  | { plan: null; error: string };

function sessionTimeKey(startsAt: string): string {
  const { dateIso, time } = extractBangkokDateAndTime(startsAt);
  return `${dateIso}|${time}`;
}

// What an edit of a Published Listing knows. A Draft has no such limits
interface PublishedEdit {
  now: Date;
  loadedSessions?: LoadedSession[];
  removedSessionTimes?: string[];
}

// Checks booked seats before any write so a rejected edit leaves the Listing untouched
function planSessionChanges(
  existingSessions: DbSessionRow[],
  desiredSessions: HostSessionInput[],
  published: PublishedEdit | null,
  now: Date,
): SessionPlanResult {
  const loaded = published?.loadedSessions;
  const loadedIds = new Set(loaded?.map((s) => s.id));
  const loadedTimes = new Set(loaded?.map((s) => sessionTimeKey(s.startsAt)));
  const desiredTimes = new Set(
    desiredSessions.map((s) => sessionTimeKey(s.startsAt)),
  );
  const removedTimes = new Set(published?.removedSessionTimes);
  const hasStarted = (row: DbSessionRow) =>
    published !== null && new Date(row.starts_at) < published.now;

  const existingById = new Map<string, DbSessionRow>();
  const existingBySessionTimeKey = new Map<string, DbSessionRow>();
  for (const row of existingSessions) {
    existingById.set(row.id, row);
    if (row.status !== 'cancelled') {
      existingBySessionTimeKey.set(sessionTimeKey(row.starts_at), row);
    }
  }

  const toUpdate: SessionPlan['toUpdate'] = [];
  const toInsert: HostSessionInput[] = [];
  const matchedIds = new Set<string>();

  for (const desired of desiredSessions) {
    const key = sessionTimeKey(desired.startsAt);
    let matched: DbSessionRow | undefined;
    if (desired.id && existingById.has(desired.id)) {
      matched = existingById.get(desired.id);
    } else {
      const bySessionTime = existingBySessionTimeKey.get(key);
      if (bySessionTime && !matchedIds.has(bySessionTime.id)) {
        matched = bySessionTime;
      }
    }

    if (matched) {
      matchedIds.add(matched.id);
      // Past, or added elsewhere: not this form's to change
      if (hasStarted(matched) || (loaded && !loadedIds.has(matched.id))) {
        continue;
      }
      if (desired.capacity < matched.booked_seats) {
        const { dateIso, time } = extractBangkokDateAndTime(matched.starts_at);
        return {
          plan: null,
          error: `Cannot lower capacity to ${desired.capacity} for ${formatDateShort(dateIso, currentLanguage())} at ${time} because ${matched.booked_seats} guest seat(s) are already booked.`,
        };
      }
      // The database refuses a new time for these, so they keep theirs and take only the Capacity
      const keepTimes =
        matched.status === 'cancelled' ||
        matched.booked_seats > 0 ||
        new Date(desired.endsAt) <= now;
      toUpdate.push({ existing: matched, desired, keepTimes });
    } else if (!loadedTimes.has(key) || removedTimes.has(key)) {
      // An untouched loaded time with no Session left was removed elsewhere, so it stays removed
      toInsert.push(desired);
    }
  }

  const toDelete: DbSessionRow[] = [];
  for (const row of existingSessions) {
    if (row.status === 'cancelled' || matchedIds.has(row.id)) continue;
    // A Published Listing loses only what the Host removed from this form
    if (
      published &&
      (hasStarted(row) ||
        !loadedIds.has(row.id) ||
        desiredTimes.has(sessionTimeKey(row.starts_at)))
    ) {
      continue;
    }
    if (row.booked_seats > 0) {
      const { dateIso, time } = extractBangkokDateAndTime(row.starts_at);
      return {
        plan: null,
        error: `Cannot remove the session on ${formatDateShort(dateIso, currentLanguage())} at ${time} because ${row.booked_seats} guest seat(s) are already booked.`,
      };
    }
    toDelete.push(row);
  }

  return { plan: { toUpdate, toInsert, toDelete }, error: null };
}

// The browser picks the id, so a form knows its Session even when the insert gave no answer
function newSessionId(): string {
  return (
    crypto.randomUUID?.() ??
    randomShortHex(32).replace(
      /^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/,
      '$1-$2-4$3-8$4-$5',
    )
  );
}

type NewSessions = Pick<
  HostListingMutationResult,
  'insertedSessions' | 'unconfirmedSessions'
>;

// A Booking made after the read, or a browser clock that is behind, gets one of these
const REFUSED_NEW_TIME =
  /Cannot change the time of a (Session with booked seats|Cancelled Session)|A Session cannot be moved to end in the past|A Session must last at least 30 minutes/;

interface FailedRemoval {
  row: DbSessionRow;
  message: string;
}

// No claim about other changes or a retry for several: each one can have failed for its own reason
function describeRemoveError(
  [first, ...rest]: [FailedRemoval, ...FailedRemoval[]],
  publishes: boolean,
): string {
  if (rest.length > 0) {
    return `Could not remove ${rest.length + 1} sessions. Open the workshop again to check your dates.`;
  }
  const { dateIso, time } = extractBangkokDateAndTime(first.row.starts_at);
  const session = `${formatDateShort(dateIso, currentLanguage())} at ${time}`;
  // No later save of a Published Listing removes a started Session
  if (publishes && Date.parse(first.row.starts_at) < Date.now()) {
    return `Could not remove the session on ${session}. Saving again will not remove it, so the date stays. Your other changes are saved.`;
  }
  // A Booking made during the save
  return first.message.includes('with a live Booking')
    ? `Cannot remove the session on ${session} because it has a live booking. Your other changes are saved. Add the session back before you save again.`
    : `Could not remove the session on ${session}. Your other changes are saved. Save again to try again.`;
}

async function applySessionPlan(
  client: DbClient,
  listingId: string,
  { toUpdate, toInsert, toDelete }: SessionPlan,
  publishes: boolean,
): Promise<NewSessions & { error: string | null }> {
  for (const { existing, desired, keepTimes } of toUpdate) {
    // No p_status: the database works it out from the mark, booked Seats and Capacity
    const capacityOnly = {
      p_session_id: existing.id,
      p_capacity: desired.capacity,
    };
    let { error: rpcError } = await client.rpc(
      'host_update_session',
      keepTimes
        ? capacityOnly
        : {
            ...capacityOnly,
            p_starts_at: desired.startsAt,
            p_ends_at: desired.endsAt,
          },
    );
    // The Listing is saved by now, so the save must not stop here
    if (!keepTimes && rpcError && REFUSED_NEW_TIME.test(rpcError.message)) {
      ({ error: rpcError } = await client.rpc(
        'host_update_session',
        capacityOnly,
      ));
    }

    if (rpcError) return { error: formatHostListingError(rpcError.message) };
  }

  let insertedSessions: Session[] = [];
  if (toInsert.length > 0) {
    const rows = toInsert.map((s) => ({
      id: newSessionId(),
      ...toSessionInsertRow(listingId, s),
    }));
    const { error: insertError } = await client.from('sessions').insert(rows);

    if (insertError) {
      return {
        error: formatHostListingError(insertError.message),
        unconfirmedSessions: rows.map((row) => ({
          id: row.id,
          startsAt: row.starts_at,
        })),
      };
    }
    insertedSessions = rows.map((row) =>
      mapDbSession({
        ...row,
        booked_seats: 0,
        cancel_reason: null,
        host_marked_full: false,
      }),
    );
  }

  // One failure does not stop the other removals
  const failed: FailedRemoval[] = [];
  for (const row of toDelete) {
    const { error } = await client.rpc('host_remove_session', {
      p_session_id: row.id,
    });
    if (error) failed.push({ row, message: error.message });
  }
  const [first, ...rest] = failed;
  if (first) {
    return {
      error: describeRemoveError([first, ...rest], publishes),
      insertedSessions,
    };
  }

  return { error: null, insertedSessions };
}

async function updateListingRow(
  client: DbClient,
  listingId: string,
  payload: ListingPayload,
): Promise<string | null> {
  const { data: updatedListing, error: updateListingError } = await client
    .from('listings')
    .update(payload)
    .eq('id', listingId)
    .select('id')
    .maybeSingle<{ id: string }>();

  if (updateListingError) {
    return formatHostListingError(updateListingError.message);
  }
  if (!updatedListing) {
    return 'Listing not found or you do not have permission to edit it.';
  }
  return null;
}

export async function updateListingWithSessions(
  listingId: string,
  input: HostListingInput,
  options?: HostListingServiceOptions,
): Promise<HostListingMutationResult> {
  const client = resolveClient(options);

  if (!listingId.trim()) {
    return { listing: null, error: 'Listing ID is required.' };
  }

  const readSavedStatus = () =>
    client
      .from('listings')
      .select('id, status')
      .eq('id', listingId)
      .maybeSingle<{ id: string; status: ListingStatus }>();

  if (input.status === 'paused') {
    const { data: current, error: currentError } = await readSavedStatus();

    if (currentError) {
      return {
        listing: null,
        error: formatHostListingError(currentError.message),
      };
    }
    if (current?.status === 'published') {
      return {
        listing: null,
        error: 'Published workshops cannot be reverted to Draft.',
      };
    }
  }

  // Load existing sessions first so we can enforce booked_seats safety before mutating
  const { data: existingSessionRows, error: fetchSessionsError } = await client
    .from('sessions')
    .select('*')
    .eq('listing_id', listingId);

  if (fetchSessionsError) {
    return {
      listing: null,
      error: formatHostListingError(fetchSessionsError.message),
    };
  }

  const existingSessions = rowsFrom<DbSessionRow>(existingSessionRows);
  const desiredSessions = normalizeDesiredSessions(input);
  // One moment for every check, so a Session cannot start between them
  const now = new Date();

  let isPublishedEdit = false;
  if (input.status === 'published') {
    const { data: current, error: currentError } = await readSavedStatus();
    if (currentError) {
      return {
        listing: null,
        error: formatHostListingError(currentError.message),
      };
    }
    isPublishedEdit = current?.status === 'published';
  }

  const planned = planSessionChanges(
    existingSessions,
    desiredSessions,
    isPublishedEdit
      ? {
          now,
          loadedSessions: input.loadedSessions,
          removedSessionTimes: input.removedSessionTimes,
        }
      : null,
    now,
  );
  if (planned.error !== null) {
    return { listing: null, error: planned.error };
  }

  const newTimes = planned.plan.toUpdate
    .filter(
      ({ existing, desired, keepTimes }) =>
        !keepTimes &&
        (Date.parse(desired.startsAt) !== Date.parse(existing.starts_at) ||
          Date.parse(desired.endsAt) !== Date.parse(existing.ends_at)),
    )
    .map(({ desired }) => desired);
  if ([...planned.plan.toInsert, ...newTimes].some(isTooShort)) {
    return { listing: null, error: SESSION_TOO_SHORT };
  }

  // A new Session in the past would be locked for good. A first publish would lock it too
  if (input.status === 'published') {
    const passed = planned.plan.toInsert.find(
      (s) => new Date(s.startsAt) < now,
    );
    if (passed) {
      const { dateIso, time } = extractBangkokDateAndTime(passed.startsAt);
      return {
        listing: null,
        error: `${describePassedTime(dateIso, time, now)} Remove it to save.`,
      };
    }
  }

  const isUpcomingRow = (s: DbSessionRow) =>
    isUpcomingSession({ status: s.status, startsAt: s.starts_at }, now);
  const deletedIds = new Set(planned.plan.toDelete.map((s) => s.id));
  // The form refuses removing the last upcoming Session, so only a form with old data gets here
  if (
    input.status === 'published' &&
    existingSessions.some(isUpcomingRow) &&
    !existingSessions.some((s) => !deletedIds.has(s.id) && isUpcomingRow(s)) &&
    !planned.plan.toInsert.some((s) =>
      isUpcomingSession({ status: 'open', startsAt: s.startsAt }, now),
    )
  ) {
    return {
      listing: null,
      error:
        'The dates of this workshop were changed elsewhere, so nothing was saved. Open the workshop again to see them.',
    };
  }

  const built = await buildPayloadWithUploads(client, input, options);
  if (built.error !== null) {
    return { listing: null, error: built.error };
  }

  const listingError = await updateListingRow(client, listingId, built.payload);
  if (listingError !== null) {
    return { listing: null, error: listingError };
  }

  const { error: sessionsError, ...newSessions } = await applySessionPlan(
    client,
    listingId,
    planned.plan,
    input.status === 'published',
  );
  if (sessionsError !== null) {
    return {
      listing: null,
      error: sessionsError,
      listingSaved: true,
      ...newSessions,
    };
  }

  const fetched = await fetchListingById(client, listingId);
  return fetched.error === null
    ? { ...fetched, ...newSessions }
    : { ...fetched, listingSaved: true, ...newSessions };
}

export async function updateSessionCapacity(
  sessionId: string,
  capacity: number,
  options?: HostListingServiceOptions,
): Promise<UpdateSessionCapacityResult> {
  const client = resolveClient(options);

  const { data, error } = await client.rpc('host_update_session', {
    p_session_id: sessionId,
    p_capacity: Math.round(capacity),
  });

  if (error) {
    return {
      session: null,
      error: formatHostListingError(error.message),
    };
  }

  return {
    session: rowFrom<DbSessionRow | null>(data) ?? null,
    error: null,
  };
}

export async function setSessionMarkedFull(
  sessionId: string,
  markedFull: boolean,
  options?: HostListingServiceOptions,
): Promise<{ session: Session | null; error: string | null }> {
  const client = resolveClient(options);

  const { data, error } = await client.rpc('host_set_session_full', {
    p_session_id: sessionId,
    p_marked_full: markedFull,
  });

  const row = rowFrom<DbSessionRow | null>(data);
  if (error || !row) {
    return {
      session: null,
      error: formatHostListingError(
        error?.message ?? 'Could not update the Session.',
      ),
    };
  }

  return { session: mapDbSession(row), error: null };
}

export async function toggleListingStatus(
  listingId: string,
  nextStatus: ListingStatus,
  options?: HostListingServiceOptions,
): Promise<HostListingMutationResult> {
  const client = resolveClient(options);

  if (!listingId.trim()) {
    return { listing: null, error: 'Listing ID is required.' };
  }

  if (nextStatus === 'paused') {
    const { data: current, error: currentError } = await client
      .from('listings')
      .select('id, status')
      .eq('id', listingId)
      .maybeSingle<{ id: string; status: ListingStatus }>();

    if (currentError) {
      return {
        listing: null,
        error: formatHostListingError(currentError.message),
      };
    }
    if (!current) {
      return {
        listing: null,
        error: 'Listing not found or you do not have permission to update it.',
      };
    }
    if (current.status === 'published') {
      return {
        listing: null,
        error: 'Published workshops cannot be reverted to Draft.',
      };
    }
  }

  const { data, error } = await client
    .from('listings')
    .update({ status: nextStatus })
    .eq('id', listingId)
    .select('id')
    .maybeSingle<{ id: string }>();

  if (error) {
    return {
      listing: null,
      error: formatHostListingError(error.message),
    };
  }

  if (!data) {
    return {
      listing: null,
      error: 'Listing not found or you do not have permission to update it.',
    };
  }

  return fetchListingById(client, listingId);
}

interface RawCloneSourceRow {
  id: string;
  studio_id: string;
  title: string;
  tagline: string;
  category: string;
  custom_category_label: string | null;
  categories?: string[] | null;
  custom_categories?: string[] | null;
  neighborhood: string;
  meeting_point: string;
  meeting_note: string;
  google_maps_url: string | null;
  venue_lat: number | null;
  venue_lng: number | null;
  highlights: string[] | null;
  host_ids?: string[] | null;
  pricing_options: unknown;
  level: string;
  price: number;
  youth_allowed: boolean;
  youth_price: number;
  youth_note: string | null;
  duration_hours: number | string;
  max_group_size: number;
  cancellation_policy: CancellationPolicy;
  images: unknown;
  about: unknown;
}

const CLONE_SOURCE_SELECT = `
  id,
  studio_id,
  title,
  tagline,
  category,
  custom_category_label,
  categories,
  custom_categories,
  neighborhood,
  meeting_point,
  meeting_note,
  google_maps_url,
  venue_lat,
  venue_lng,
  highlights,
  host_ids,
  pricing_options,
  level,
  price,
  youth_allowed,
  youth_price,
  youth_note,
  duration_hours,
  max_group_size,
  cancellation_policy,
  images,
  about
`;

export async function duplicateListing(
  sourceListingId: string,
  options?: HostListingServiceOptions,
): Promise<HostListingMutationResult> {
  const client = resolveClient(options);

  if (!sourceListingId.trim()) {
    return { listing: null, error: 'Listing ID is required.' };
  }

  const owned = await requireOwnedStudio(client);
  if (owned.error !== null) {
    return { listing: null, error: owned.error };
  }

  const { data: rawSource, error: fetchError } = await client
    .from('listings')
    .select(CLONE_SOURCE_SELECT)
    .eq('id', sourceListingId.trim())
    .eq('studio_id', owned.studio.id)
    .neq('status', 'deleted')
    .maybeSingle();

  if (fetchError) {
    return { listing: null, error: formatHostListingError(fetchError.message) };
  }
  if (!rawSource) {
    return {
      listing: null,
      error: 'Listing not found or you do not have permission to duplicate it.',
    };
  }

  const source = rowFrom<RawCloneSourceRow>(rawSource);
  const payment = await fetchHostPaymentDetails(client, [source.id]);
  const sourceQr = payment.details[0]?.own;
  if (payment.error || !sourceQr) {
    return {
      listing: null,
      error: formatHostListingError(payment.error),
    };
  }
  const baseTitle = (source.title ?? '').trim() || 'Workshop';
  const copyTitle = `${baseTitle} (Copy)`;
  const baseSlug = slugifyListingTitle(copyTitle);
  const categories = Array.isArray(source.categories)
    ? normalizePresetCategories(source.categories)
    : PRESET_CATEGORIES.has(source.category)
      ? [source.category as ListingCategory]
      : [];
  const customCategories = Array.isArray(source.custom_categories)
    ? normalizeStringList(source.custom_categories)
    : source.custom_category_label?.trim()
      ? [source.custom_category_label.trim()]
      : [];

  const clonePayload: ListingInsertPayload = {
    title: copyTitle,
    tagline: source.tagline ?? '',
    category: source.category,
    custom_category_label: source.custom_category_label ?? null,
    categories,
    custom_categories: customCategories,
    neighborhood: source.neighborhood,
    meeting_point: source.meeting_point ?? '',
    meeting_note: source.meeting_note ?? '',
    google_maps_url: getSafeGoogleMapsUrl(source.google_maps_url),
    venue_lat: source.venue_lat ?? null,
    venue_lng: source.venue_lng ?? null,
    highlights: Array.isArray(source.highlights) ? source.highlights : [],
    host_ids: Array.isArray(source.host_ids) ? source.host_ids : [],
    pricing_options: asJson(
      Array.isArray(source.pricing_options) ? source.pricing_options : [],
    ),
    schedule_config: null,
    level: source.level ?? 'All levels',
    price: source.price,
    youth_allowed: Boolean(source.youth_allowed),
    youth_price: source.youth_price,
    youth_note: source.youth_note ?? null,
    duration_hours: Math.max(0.5, Number(source.duration_hours) || 2),
    max_group_size: source.max_group_size,
    cancellation_policy: source.cancellation_policy,
    images: asJson(Array.isArray(source.images) ? source.images : []),
    about: asJson(
      source.about && typeof source.about === 'object' ? source.about : {},
    ),
    promptpay_qr_url: sourceQr.promptpay_qr_url,
    promptpay_account_name: sourceQr.promptpay_account_name,
    promptpay_id: sourceQr.promptpay_id,
    promptpay_target_type: sourceQr.promptpay_target_type,
    promptpay_target: sourceQr.promptpay_target,
    status: 'paused' as const,
  };

  const inserted = await insertListingWithUniqueSlug(
    client,
    owned.studio.id,
    baseSlug,
    clonePayload,
  );
  if (!inserted.id) {
    return {
      listing: null,
      error: inserted.error ?? 'Failed to duplicate listing.',
    };
  }

  const fetched = await fetchListingById(client, inserted.id);
  if (fetched.listing && options?.queryClient) {
    const uid = options.userId ?? owned.userId;
    await Promise.all([
      options.queryClient.invalidateQueries({
        queryKey: queryKeys.hostListings(uid),
      }),
      options.queryClient.invalidateQueries({
        queryKey: queryKeys.hostListingScope(uid),
      }),
    ]);
  }
  return fetched;
}

export async function deleteListing(
  listingId: string,
  options?: HostListingServiceOptions,
): Promise<{ error: string | null }> {
  const client = resolveClient(options);

  if (!listingId.trim()) {
    return { error: 'Listing ID is required.' };
  }

  const { error } = await client.from('listings').delete().eq('id', listingId);

  if (error) {
    return { error: formatHostListingError(error.message) };
  }

  return { error: null };
}
