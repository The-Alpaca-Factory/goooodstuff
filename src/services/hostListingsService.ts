import { getSessionUser } from '../lib/sessionUser';
import { extractBangkokDateAndTime, formatDateShort } from '../data/listings';
import {
  STUDIO_PUBLIC_COLUMNS,
  getSupabase,
  supabase as defaultSupabase,
  type StudioPublicRow,
  type StudioRow,
} from '../lib/supabase';
import { attachStudioPrivateFieldsToOne } from './studioPrivateFields';
import {
  mapDbListingToListing,
  type DbListingRow,
  type DbSessionRow,
} from './listingsService';
import type {
  ListingAbout,
  ListingCategory,
  ListingImage,
  CancellationPolicy,
  Listing,
  ListingStatus,
  PromptPayQrConfig,
  SessionStatus,
} from '../types';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DbClient } from '../lib/supabase';

export type ListingAssetBucket = 'listing-covers' | 'promptpay-qrs';

export interface HostListingServiceOptions {
  client?: SupabaseClient;
}

export interface HostSessionInput {
  id?: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  status?: SessionStatus;
}

export interface HostListingInput {
  slug?: string;
  title: string;
  tagline?: string;
  category: ListingCategory;
  customCategoryLabel?: string;
  neighborhood: string;
  meetingPoint: string;
  meetingNote?: string;
  level?: string;
  price: number;
  youthAllowed?: boolean;
  youthPrice?: number;
  youthNote?: string;
  durationHours: number;
  maxGroupSize: number;
  cancellationPolicy: CancellationPolicy;
  images: ListingImage[];
  about: ListingAbout;
  promptPayQr?: PromptPayQrConfig | null;
  status: ListingStatus;
  slots?: Record<string, string[]>;
  sessions?: HostSessionInput[];
}

export interface UploadListingAssetResult {
  url: string | null;
  path: string | null;
  error: string | null;
}

export interface FetchMyStudioListingsResult {
  studio: StudioRow | null;
  listings: Listing[];
  error: string | null;
}

export interface FetchMyListingResult {
  studio: StudioRow | null;
  listing: Listing | null;
  error: string | null;
}

export interface HostListingMutationResult {
  listing: Listing | null;
  error: string | null;
}

export interface UpdateSessionCapacityResult {
  session: DbSessionRow | null;
  error: string | null;
}

const HOST_LISTING_SELECT = `
  id,
  studio_id,
  slug,
  title,
  tagline,
  category,
  custom_category_label,
  neighborhood,
  meeting_point,
  meeting_note,
  google_maps_url,
  highlights,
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
  about,
  promptpay_qr_url,
  promptpay_account_name,
  promptpay_id,
  promptpay_target_type,
  promptpay_target,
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
    default_promptpay_qr_url,
    default_promptpay_account_name,
    default_promptpay_id,
    default_promptpay_target_type,
    default_promptpay_target
  ),
  sessions (
    id,
    listing_id,
    starts_at,
    ends_at,
    capacity,
    booked_seats,
    status,
    cancel_reason
  )
`;

function resolveClient(options?: HostListingServiceOptions): DbClient | null {
  return options?.client ?? defaultSupabase;
}

function randomShortHex(length = 6): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(Math.ceil(length / 2));
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, length);
  }
  return Math.random()
    .toString(16)
    .slice(2, 2 + length)
    .padEnd(length, '0');
}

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

function extensionForMime(mimeType: string): string {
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

function sanitizeAssetFilename(filename: string, mimeType: string): string {
  const baseOnly = filename.split(/[\\/]/).pop() ?? 'image';
  const dotIdx = baseOnly.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? baseOnly.slice(0, dotIdx) : baseOnly;
  const rawExt = dotIdx > 0 ? baseOnly.slice(dotIdx).toLowerCase() : '';

  const safeStem =
    rawStem
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'asset';

  const mimeExt = extensionForMime(mimeType);
  const safeExt =
    mimeExt || (/^\.[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : '.jpg');

  return `${safeStem}${safeExt}`;
}

export async function uploadListingAsset(
  bucket: ListingAssetBucket,
  fileOrBlob: File | Blob | string,
  filename: string,
  options?: HostListingServiceOptions,
): Promise<UploadListingAssetResult> {
  const client = resolveClient(options);
  if (!client) {
    return { url: null, path: null, error: 'Supabase is not configured.' };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return {
      url: null,
      path: null,
      error: authError?.message || 'Please sign in before uploading files.',
    };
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

  const safeName = sanitizeAssetFilename(filename, contentType);
  const objectPath = `${user.id}/${Date.now()}-${randomShortHex(6)}-${safeName}`;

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

  return {
    url: publicUrlData.publicUrl,
    path: objectPath,
    error: null,
  };
}

function mapHostDbListing(row: DbListingRow): Listing {
  // Pass epoch 0 so Host Studio retains visibility of all non-cancelled sessions during editing
  const mapped = mapDbListingToListing(row, new Date(0));
  return {
    ...mapped,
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
  const safeDuration = Math.max(0.5, Number(durationHours) || 2);
  const safeCapacity = Math.max(1, Math.round(Number(capacity) || 8));
  const durationMs = Math.round(safeDuration * 60 * 60 * 1000);
  const results: HostSessionInput[] = [];
  const seenKeys = new Set<string>();

  const sortedDates = Object.keys(sessionTimes).sort();
  for (const dateIso of sortedDates) {
    const times = Array.isArray(sessionTimes[dateIso])
      ? [...sessionTimes[dateIso]].sort()
      : [];
    for (const rawTime of times) {
      const time = rawTime.trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !/^\d{2}:\d{2}$/.test(time)) {
        continue;
      }
      const key = `${dateIso}|${time}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const start = new Date(`${dateIso}T${time}:00+07:00`);
      if (Number.isNaN(start.getTime())) continue;
      const end = new Date(start.getTime() + durationMs);

      results.push({
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
        capacity: safeCapacity,
        status: 'open',
      });
    }
  }

  return results;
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

async function resolveImagesForStorage(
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
      'promptpay-qrs',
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

function buildListingDbPayload(
  input: HostListingInput,
  images: ListingImage[],
  promptPayQr: PromptPayQrConfig | null,
) {
  const cleanTitle = input.title.trim();
  const cleanPrice = Math.max(0, Math.round(Number(input.price) || 0));
  const youthAllowed = Boolean(input.youthAllowed);
  const youthPrice = youthAllowed
    ? Math.max(
        0,
        Math.round(
          input.youthPrice !== undefined
            ? input.youthPrice
            : Math.round(cleanPrice / 2),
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
  const customCategoryLabel =
    input.category === 'Other'
      ? input.customCategoryLabel?.trim() || null
      : null;

  return {
    title: cleanTitle,
    tagline: input.tagline?.trim() ?? '',
    category: input.category,
    custom_category_label: customCategoryLabel,
    neighborhood: input.neighborhood.trim(),
    meeting_point: input.meetingPoint.trim(),
    meeting_note: input.meetingNote?.trim() ?? '',
    level: input.level?.trim() || 'All levels',
    price: cleanPrice,
    youth_allowed: youthAllowed,
    youth_price: youthPrice,
    youth_note:
      input.youthNote?.trim() ||
      (youthAllowed
        ? cleanPrice === 0
          ? 'Free for ages 8–17'
          : '50% off for ages 8–17'
        : 'Adults only (18+)'),
    duration_hours: durationHours,
    max_group_size: maxGroupSize,
    cancellation_policy: cancellationPolicy,
    images,
    about: {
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
    },
    promptpay_qr_url: promptPayQr?.qrImageUrl ?? null,
    promptpay_account_name: promptPayQr?.accountName ?? null,
    promptpay_id: promptPayQr?.promptPayId ?? null,
    promptpay_target_type: promptPayQr?.promptPayTarget?.type ?? null,
    promptpay_target: promptPayQr?.promptPayTarget?.target ?? null,
    status: input.status,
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
    .maybeSingle();

  if (error) {
    return { listing: null, error: formatHostListingError(error.message) };
  }
  if (!data) {
    return { listing: null, error: 'Listing not found.' };
  }
  return {
    listing: mapHostDbListing(data as unknown as DbListingRow),
    error: null,
  };
}

export async function fetchMyStudioListings(
  options?: HostListingServiceOptions,
): Promise<FetchMyStudioListingsResult> {
  const client = resolveClient(options);
  if (!client) {
    return { studio: null, listings: [], error: 'Supabase is not configured.' };
  }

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
    .order('created_at', { ascending: false });

  if (listingsError) {
    return { studio, listings: [], error: listingsError.message };
  }

  const rows = (listingRows ?? []) as unknown as DbListingRow[];
  return {
    studio,
    listings: rows.map(mapHostDbListing),
    error: null,
  };
}

export async function fetchMyListingBySlug(
  slug: string,
  options?: HostListingServiceOptions,
): Promise<FetchMyListingResult> {
  const client = resolveClient(options);
  const cleanSlug = slug.trim();
  if (!client || !cleanSlug) {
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
    .maybeSingle();

  if (error) {
    return { studio, listing: null, error: error.message };
  }
  if (!data) {
    return { studio, listing: null, error: null };
  }

  return {
    studio,
    listing: mapHostDbListing(data as unknown as DbListingRow),
    error: null,
  };
}

export async function createListingWithSessions(
  input: HostListingInput,
  options?: HostListingServiceOptions,
): Promise<HostListingMutationResult> {
  const client = resolveClient(options);
  if (!client) {
    return { listing: null, error: 'Supabase is not configured.' };
  }

  const {
    data: { user },
    error: authError,
  } = await getSessionUser(client);

  if (authError || !user) {
    return {
      listing: null,
      error: authError?.message || 'Please sign in to create a listing.',
    };
  }

  const { data: studio, error: studioError } = await client
    .from('studios')
    .select(STUDIO_PUBLIC_COLUMNS)
    .eq('owner_id', user.id)
    .maybeSingle<StudioPublicRow>();

  if (studioError) {
    return { listing: null, error: studioError.message };
  }
  if (!studio) {
    return {
      listing: null,
      error:
        'Complete Host onboarding to create your Studio before adding listings.',
    };
  }

  const [resolvedImagesRes, resolvedQrRes] = await Promise.all([
    resolveImagesForStorage(input.images, options),
    resolvePromptPayQrForStorage(input.promptPayQr, options),
  ]);

  if (resolvedImagesRes.error) {
    return { listing: null, error: resolvedImagesRes.error };
  }
  if (resolvedQrRes.error) {
    return { listing: null, error: resolvedQrRes.error };
  }

  const desiredSessions = normalizeDesiredSessions(input);
  const baseSlug = input.slug?.trim() || slugifyListingTitle(input.title);
  const payload = buildListingDbPayload(
    input,
    resolvedImagesRes.images,
    resolvedQrRes.promptPayQr,
  );

  let insertedId: string | null = null;
  let lastError: string | null = null;

  for (let attempt = 0; attempt < 4; attempt++) {
    const candidateSlug =
      attempt === 0 ? baseSlug : `${baseSlug}-${randomShortHex(4)}`;

    const { data, error } = await client
      .from('listings')
      .insert({
        studio_id: studio.id,
        slug: candidateSlug,
        ...payload,
      })
      .select('id')
      .single<{ id: string }>();

    if (!error && data?.id) {
      insertedId = data.id;
      lastError = null;
      break;
    }

    if (error?.code === '23505' && /slug/i.test(error.message)) {
      lastError = error.message;
      continue;
    }

    lastError = formatHostListingError(error?.message);
    break;
  }

  if (!insertedId) {
    return {
      listing: null,
      error: lastError ?? 'Failed to create listing.',
    };
  }

  if (desiredSessions.length > 0) {
    const sessionRows = desiredSessions.map((s) => ({
      listing_id: insertedId,
      starts_at: s.startsAt,
      ends_at: s.endsAt,
      capacity: s.capacity,
      status: s.status ?? 'open',
    }));

    const { error: sessionsError } = await client
      .from('sessions')
      .insert(sessionRows);

    if (sessionsError) {
      await client.from('listings').delete().eq('id', insertedId);
      return {
        listing: null,
        error: formatHostListingError(sessionsError.message),
      };
    }
  }

  return fetchListingById(client, insertedId);
}

export async function updateListingWithSessions(
  listingId: string,
  input: HostListingInput,
  options?: HostListingServiceOptions,
): Promise<HostListingMutationResult> {
  const client = resolveClient(options);
  if (!client) {
    return { listing: null, error: 'Supabase is not configured.' };
  }

  if (!listingId.trim()) {
    return { listing: null, error: 'Listing ID is required.' };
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

  const existingSessions = (existingSessionRows ?? []) as DbSessionRow[];
  const desiredSessions = normalizeDesiredSessions(input);

  const existingById = new Map<string, DbSessionRow>();
  const existingBySessionTimeKey = new Map<string, DbSessionRow>();
  for (const row of existingSessions) {
    existingById.set(row.id, row);
    if (row.status !== 'cancelled') {
      const { dateIso, time } = extractBangkokDateAndTime(row.starts_at);
      existingBySessionTimeKey.set(`${dateIso}|${time}`, row);
    }
  }

  const toUpdate: Array<{ existing: DbSessionRow; desired: HostSessionInput }> =
    [];
  const toInsert: HostSessionInput[] = [];
  const matchedIds = new Set<string>();

  for (const desired of desiredSessions) {
    let matched: DbSessionRow | undefined;
    if (desired.id && existingById.has(desired.id)) {
      matched = existingById.get(desired.id);
    } else {
      const { dateIso, time } = extractBangkokDateAndTime(desired.startsAt);
      const bySessionTime = existingBySessionTimeKey.get(`${dateIso}|${time}`);
      if (bySessionTime && !matchedIds.has(bySessionTime.id)) {
        matched = bySessionTime;
      }
    }

    if (matched) {
      matchedIds.add(matched.id);
      if (desired.capacity < matched.booked_seats) {
        const { dateIso, time } = extractBangkokDateAndTime(matched.starts_at);
        return {
          listing: null,
          error: `Cannot lower capacity to ${desired.capacity} for ${formatDateShort(dateIso)} at ${time} because ${matched.booked_seats} guest seat(s) are already booked.`,
        };
      }
      toUpdate.push({ existing: matched, desired });
    } else {
      toInsert.push(desired);
    }
  }

  const toDelete: DbSessionRow[] = [];
  for (const row of existingSessions) {
    if (row.status === 'cancelled') continue;
    if (!matchedIds.has(row.id)) {
      if (row.booked_seats > 0) {
        const { dateIso, time } = extractBangkokDateAndTime(row.starts_at);
        return {
          listing: null,
          error: `Cannot remove the session on ${formatDateShort(dateIso)} at ${time} because ${row.booked_seats} guest seat(s) are already booked.`,
        };
      }
      toDelete.push(row);
    }
  }

  const [resolvedImagesRes, resolvedQrRes] = await Promise.all([
    resolveImagesForStorage(input.images, options),
    resolvePromptPayQrForStorage(input.promptPayQr, options),
  ]);

  if (resolvedImagesRes.error) {
    return { listing: null, error: resolvedImagesRes.error };
  }
  if (resolvedQrRes.error) {
    return { listing: null, error: resolvedQrRes.error };
  }

  const payload = buildListingDbPayload(
    input,
    resolvedImagesRes.images,
    resolvedQrRes.promptPayQr,
  );

  const { data: updatedListing, error: updateListingError } = await client
    .from('listings')
    .update(payload)
    .eq('id', listingId)
    .select('id')
    .maybeSingle<{ id: string }>();

  if (updateListingError) {
    return {
      listing: null,
      error: formatHostListingError(updateListingError.message),
    };
  }
  if (!updatedListing) {
    return {
      listing: null,
      error: 'Listing not found or you do not have permission to edit it.',
    };
  }

  for (const { existing, desired } of toUpdate) {
    const nextStatus: SessionStatus =
      existing.status === 'cancelled'
        ? 'cancelled'
        : existing.booked_seats >= desired.capacity
          ? 'full'
          : (desired.status ?? 'open');

    const { error: rpcError } = await client.rpc('host_update_session', {
      p_session_id: existing.id,
      p_capacity: desired.capacity,
      p_starts_at: desired.startsAt,
      p_ends_at: desired.endsAt,
      p_status: nextStatus,
    });

    if (rpcError) {
      return {
        listing: null,
        error: formatHostListingError(rpcError.message),
      };
    }
  }

  if (toInsert.length > 0) {
    const { error: insertError } = await client.from('sessions').insert(
      toInsert.map((s) => ({
        listing_id: listingId,
        starts_at: s.startsAt,
        ends_at: s.endsAt,
        capacity: s.capacity,
        status: s.status ?? 'open',
      })),
    );

    if (insertError) {
      return {
        listing: null,
        error: formatHostListingError(insertError.message),
      };
    }
  }

  if (toDelete.length > 0) {
    const { error: deleteError } = await client
      .from('sessions')
      .delete()
      .in(
        'id',
        toDelete.map((s) => s.id),
      );

    if (deleteError) {
      return {
        listing: null,
        error: formatHostListingError(deleteError.message),
      };
    }
  }

  return fetchListingById(client, listingId);
}

export async function updateSessionCapacity(
  sessionId: string,
  capacity: number,
  options?: HostListingServiceOptions,
): Promise<UpdateSessionCapacityResult> {
  const client = resolveClient(options);
  if (!client) {
    return { session: null, error: 'Supabase is not configured.' };
  }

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
    session: (data as DbSessionRow | null) ?? null,
    error: null,
  };
}

export async function toggleListingStatus(
  listingId: string,
  nextStatus: ListingStatus,
  options?: HostListingServiceOptions,
): Promise<HostListingMutationResult> {
  const client = resolveClient(options);
  if (!client) {
    return { listing: null, error: 'Supabase is not configured.' };
  }

  if (!listingId.trim()) {
    return { listing: null, error: 'Listing ID is required.' };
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

export async function deleteListing(
  listingId: string,
  options?: HostListingServiceOptions,
): Promise<{ error: string | null }> {
  const client = resolveClient(options);
  if (!client) {
    return { error: 'Supabase is not configured.' };
  }

  if (!listingId.trim()) {
    return { error: 'Listing ID is required.' };
  }

  const { error } = await client.from('listings').delete().eq('id', listingId);

  if (error) {
    return { error: formatHostListingError(error.message) };
  }

  return { error: null };
}
