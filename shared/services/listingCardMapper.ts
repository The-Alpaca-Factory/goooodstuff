import {
  migrateLegacyActivityImageUrl,
  getSafeGoogleMapsUrl,
} from '../utils/url';
import {
  ALL_CATEGORIES,
  DISCOVER_DATES,
  extractBangkokDateAndTime,
  formatCancellationPolicyLabel,
  getPresetPhotoForCategory,
} from '../data/listings';
import { toMapPin } from '../utils/googleMapsLink';
import { parseStoredListingVideo } from '../utils/listingVideo';
import type {
  ListingAbout,
  ListingAboutStep,
  ListingCategory,
  ListingImage,
  BudgetTier,
  CancellationPolicy,
  DurationBucket,
  Listing,
  PromptPayQrConfig,
  PromptPayTarget,
  Session,
  SessionStatus,
  StudioVerificationStatus,
  TimeOfDay,
  ListingStatus,
  PricingOption,
  ListingScheduleConfig,
} from '../types';

export interface DbStudioSummary {
  id: string;
  slug?: string | null;
  name: string;
  bio: string;
  primary_neighborhood: string;
  verification_status: StudioVerificationStatus;
  default_meeting_point?: string | null;
  default_google_maps_url?: string | null;
}

export interface DbPaymentDestination {
  qr_url: string | null;
  account_name: string | null;
  promptpay_id: string | null;
  target_type: string | null;
  target: string | null;
}

export interface DbSessionRow {
  id: string;
  listing_id: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  booked_seats: number;
  status: SessionStatus;
  cancel_reason: string | null;
  host_marked_full?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface DbListingRow {
  id: string;
  studio_id: string;
  slug: string;
  title: string;
  tagline: string;
  category: string;
  custom_category_label: string | null;
  categories?: string[] | null;
  custom_categories?: string[] | null;
  neighborhood: string;
  meeting_point: string;
  meeting_note: string;
  google_maps_url?: string | null;
  venue_lat?: number | null;
  venue_lng?: number | null;
  highlights?: string[] | null;
  host_ids?: string[] | null;
  pricing_options?: PricingOption[] | null;
  schedule_config?: ListingScheduleConfig | null;
  level: string;
  price: number;
  youth_allowed: boolean;
  youth_price: number;
  youth_note: string | null;
  duration_hours: number | string;
  max_group_size: number;
  cancellation_policy: CancellationPolicy;
  images: unknown;
  video?: unknown;
  about: unknown;
  payment_destination?: DbPaymentDestination | null;
  status: ListingStatus;
  rating_avg: number | string;
  review_count: number;
  created_at: string;
  updated_at: string;
  studio?: DbStudioSummary | DbStudioSummary[] | null;
  sessions?: DbSessionRow[] | null;
}

export type DbSessionCardRow = Omit<
  DbSessionRow,
  'cancel_reason' | 'host_marked_full'
>;

export interface DbStudioCardSummary {
  id: string;
  name: string;
  verification_status: StudioVerificationStatus;
}

export type DbListingCardRow = Pick<
  DbListingRow,
  | 'id'
  | 'studio_id'
  | 'slug'
  | 'title'
  | 'tagline'
  | 'category'
  | 'custom_category_label'
  | 'categories'
  | 'custom_categories'
  | 'neighborhood'
  | 'meeting_point'
  | 'price'
  | 'pricing_options'
  | 'youth_allowed'
  | 'youth_price'
  | 'duration_hours'
  | 'max_group_size'
  | 'images'
  | 'status'
  | 'rating_avg'
  | 'review_count'
  | 'created_at'
> & {
  studio?: DbStudioCardSummary | DbStudioCardSummary[] | null;
  sessions?: DbSessionCardRow[] | null;
};

// Text the app fills in when a Host left a field empty; a screen shows it in the current language.
export const DEFAULT_HOST_NAME = 'Local Studio';
export const defaultHostBio = (neighborhood: string) =>
  `Independent Bangkok host sharing hands-on sessions in ${neighborhood}.`;
export const defaultIntro = (hostName: string, neighborhood: string) =>
  `Join ${hostName} in ${neighborhood}, Bangkok.`;

const VALID_CATEGORIES = new Set<string>([...ALL_CATEGORIES, 'Other']);
const PRESET_CATEGORIES = new Set<string>(ALL_CATEGORIES);

function normalizePresetCategories(raw: unknown): ListingCategory[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ListingCategory>();
  const result: ListingCategory[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!PRESET_CATEGORIES.has(trimmed)) continue;
    const cat = trimmed as ListingCategory;
    if (seen.has(cat)) continue;
    seen.add(cat);
    result.push(cat);
  }
  return result;
}

function normalizeCustomCategoryList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

const NEIGHBORHOOD_META: Record<
  string,
  { mapPos: { x: number; y: number }; distanceKm: number }
> = {
  ari: { mapPos: { x: 40, y: 36 }, distanceKm: 1.4 },
  'phrom phong': { mapPos: { x: 56, y: 51 }, distanceKm: 2.8 },
  thonglor: { mapPos: { x: 64, y: 65 }, distanceKm: 3.6 },
  sathorn: { mapPos: { x: 47, y: 76 }, distanceKm: 2.1 },
  'talad noi': { mapPos: { x: 35, y: 85 }, distanceKm: 4.3 },
  'bang krachao': { mapPos: { x: 60, y: 27 }, distanceKm: 6.2 },
  'saphan khwai': { mapPos: { x: 68, y: 21 }, distanceKm: 1.9 },
  'phra nakhon': { mapPos: { x: 18, y: 74 }, distanceKm: 4.8 },
};

function isPromptPayTargetType(
  value: string | null | undefined,
): value is PromptPayTarget['type'] {
  return (
    value === 'phone' ||
    value === 'national_id' ||
    value === 'ewallet' ||
    value === 'biller'
  );
}

function resolveCategory(raw: string): ListingCategory {
  if (VALID_CATEGORIES.has(raw)) {
    return raw as ListingCategory;
  }
  return 'Other';
}

function computeBudgetTier(price: number): BudgetTier {
  if (price <= 600) return '฿';
  if (price <= 1050) return '฿฿';
  return '฿฿฿';
}

function computeDurationLabel(hours: number): string {
  if (hours < 1) {
    return `${Math.max(15, Math.round(hours * 60))} min`;
  }
  if (hours === 1) return '1 hr';
  return `${Number.isInteger(hours) ? hours : Number(hours.toFixed(1))} hrs`;
}

function computeDurationBucket(hours: number): DurationBucket {
  if (hours <= 1) return 'Under 1 hr';
  if (hours <= 2) return '1–2 hr';
  return '2+ hr';
}

function computeTimeOfDay(timeStr: string): TimeOfDay {
  const hour = Number.parseInt(timeStr.split(':')[0] ?? '14', 10);
  if (Number.isNaN(hour)) return 'Afternoon';
  if (hour < 12) return 'Morning';
  if (hour < 17) return 'Afternoon';
  return 'Evening';
}

function resolveNeighborhoodMeta(neighborhood: string): {
  mapPos: { x: number; y: number };
  distanceKm: number;
} {
  const norm = neighborhood.trim().toLowerCase();
  if (NEIGHBORHOOD_META[norm]) {
    return NEIGHBORHOOD_META[norm];
  }
  for (const [key, meta] of Object.entries(NEIGHBORHOOD_META)) {
    if (norm.includes(key) || key.includes(norm)) {
      return meta;
    }
  }
  return { mapPos: { x: 50, y: 50 }, distanceKm: 2.5 };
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

function parseImages(
  raw: unknown,
  category: ListingCategory,
  title: string,
  preserveEmptyImages = false,
): ListingImage[] {
  if (Array.isArray(raw)) {
    const parsed: ListingImage[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const url = typeof obj.url === 'string' ? obj.url.trim() : '';
      if (!url) continue;
      parsed.push({
        url: resolveImageUrl(url),
        alt:
          typeof obj.alt === 'string' && obj.alt.trim()
            ? obj.alt.trim()
            : title,
        ...(typeof obj.caption === 'string' && obj.caption.trim()
          ? { caption: obj.caption.trim() }
          : {}),
      });
    }
    if (parsed.length > 0) return parsed;
  }
  if (preserveEmptyImages) return [];
  return [getPresetPhotoForCategory(category, title)];
}

function parseAbout(
  raw: unknown,
  fallbackIntro: string,
  preserveEmptyIntro = false,
): ListingAbout {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const rawIntro = typeof obj.intro === 'string' ? obj.intro.trim() : '';
  const intro = rawIntro ? rawIntro : preserveEmptyIntro ? '' : fallbackIntro;

  const steps: ListingAboutStep[] = Array.isArray(obj.steps)
    ? obj.steps
        .filter((s): s is Record<string, unknown> =>
          Boolean(s && typeof s === 'object'),
        )
        .map((s) => ({
          title: typeof s.title === 'string' ? s.title.trim() : '',
          description:
            typeof s.description === 'string' ? s.description.trim() : '',
        }))
        .filter((s) => s.title || s.description)
    : [];

  const included: string[] = Array.isArray(obj.included)
    ? obj.included
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

  const takeHome =
    typeof obj.takeHome === 'string' && obj.takeHome.trim()
      ? obj.takeHome.trim()
      : typeof obj.take_home === 'string' && obj.take_home.trim()
        ? obj.take_home.trim()
        : undefined;

  const goodToKnow: string[] = Array.isArray(obj.goodToKnow)
    ? obj.goodToKnow
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : Array.isArray(obj.good_to_know)
      ? obj.good_to_know
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
      : [];

  return {
    intro,
    steps,
    included,
    ...(takeHome ? { takeHome } : {}),
    goodToKnow,
  };
}

export function mapDbSession(row: DbSessionRow | DbSessionCardRow): Session {
  const start = extractBangkokDateAndTime(row.starts_at);
  const end = extractBangkokDateAndTime(row.ends_at);
  const capacity = Math.max(1, Number(row.capacity) || 1);
  const bookedSeats = Math.max(0, Number(row.booked_seats) || 0);
  const remainingSeats = Math.max(0, capacity - bookedSeats);
  return {
    id: row.id,
    listingId: row.listing_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    dateIso: start.dateIso,
    startTime: start.time,
    endTime: end.time,
    capacity,
    bookedSeats,
    remainingSeats,
    status: row.status,
    cancelReason: ('cancel_reason' in row ? row.cancel_reason : null) ?? null,
    ...('host_marked_full' in row && {
      hostMarkedFull: row.host_marked_full,
    }),
  };
}

export interface MapDbListingOptions {
  preserveEmptyImages?: boolean;
}

export function mapDbListingToListing(
  row: DbListingRow,
  now: Date = new Date(),
  options?: MapDbListingOptions,
): Listing {
  const studio: DbStudioSummary | null = Array.isArray(row.studio)
    ? (row.studio[0] ?? null)
    : (row.studio ?? null);

  const parsedCategories = normalizePresetCategories(row.categories);
  const rawCategory = resolveCategory(row.category);
  const category: ListingCategory =
    rawCategory !== 'Other' ? rawCategory : (parsedCategories[0] ?? 'Other');
  const categories: ListingCategory[] =
    parsedCategories.length > 0
      ? parsedCategories
      : (!Array.isArray(row.categories) || row.status === 'published') &&
          category !== 'Other'
        ? [category]
        : [];
  const parsedCustomCategories = normalizeCustomCategoryList(
    row.custom_categories,
  );
  const fallbackCustomLabel = row.custom_category_label?.trim() || '';
  const customCategories =
    parsedCustomCategories.length > 0
      ? parsedCustomCategories
      : !Array.isArray(row.custom_categories) && fallbackCustomLabel
        ? [fallbackCustomLabel]
        : [];
  const customCategoryLabel =
    category === 'Other'
      ? customCategories[0] || fallbackCustomLabel || undefined
      : undefined;

  const durationHours = Math.max(0.5, Number(row.duration_hours) || 2);
  const price = Math.max(0, Math.round(Number(row.price) || 0));
  const maxGroupSize = Math.max(1, Math.round(Number(row.max_group_size) || 8));
  const rating = Number(row.rating_avg ?? 0);
  const reviewCount = Math.max(0, Math.round(Number(row.review_count) || 0));

  const nowMs = now.getTime();
  const upcomingSessions = (row.sessions ?? [])
    .filter((s) => s.status !== 'cancelled')
    .filter((s) => {
      const startMs = new Date(s.starts_at).getTime();
      return !Number.isNaN(startMs) && startMs >= nowMs;
    })
    .map(mapDbSession)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const sessionTimes: Record<string, string[]> = {};
  for (const session of upcomingSessions) {
    if (session.status !== 'open' || session.remainingSeats <= 0) continue;
    if (!sessionTimes[session.dateIso]) {
      sessionTimes[session.dateIso] = [];
    }
    if (!sessionTimes[session.dateIso].includes(session.startTime)) {
      sessionTimes[session.dateIso].push(session.startTime);
    }
  }
  for (const dateKey of Object.keys(sessionTimes)) {
    sessionTimes[dateKey].sort();
  }

  const nextOpenSession = upcomingSessions.find(
    (s) => s.status === 'open' && s.remainingSeats > 0,
  );
  const nextSession = nextOpenSession ?? upcomingSessions[0];
  const defaultDate = nextSession?.dateIso ?? DISCOVER_DATES[0] ?? '2026-12-07';
  const defaultTime = nextSession?.startTime ?? '14:00';

  const remainingSeats = nextOpenSession
    ? nextOpenSession.remainingSeats
    : upcomingSessions.length > 0
      ? 0
      : undefined;

  const { mapPos, distanceKm } = resolveNeighborhoodMeta(row.neighborhood);
  const hostName = studio?.name?.trim() || DEFAULT_HOST_NAME;
  const hostBio = studio?.bio?.trim() || defaultHostBio(row.neighborhood);

  const destination = row.payment_destination;
  const effectiveQrUrl = destination?.qr_url ?? '';
  const effectiveAccountName = destination?.account_name;
  const effectivePromptPayId = destination?.promptpay_id;
  const listingTarget =
    destination?.target && isPromptPayTargetType(destination.target_type)
      ? { type: destination.target_type, target: destination.target }
      : undefined;

  const promptPayQr: PromptPayQrConfig | undefined = effectiveQrUrl
    ? {
        qrImageUrl: effectiveQrUrl,
        ...(effectiveAccountName ? { accountName: effectiveAccountName } : {}),
        ...(effectivePromptPayId ? { promptPayId: effectivePromptPayId } : {}),
        ...(listingTarget ? { promptPayTarget: listingTarget } : {}),
      }
    : undefined;

  const cancellationPolicyCode: CancellationPolicy =
    row.cancellation_policy === 'non_refundable'
      ? 'non_refundable'
      : row.cancellation_policy === 'reschedule_48h'
        ? 'reschedule_48h'
        : 'free_24h';

  const pricingOptions = Array.isArray(row.pricing_options)
    ? row.pricing_options.filter(
        (opt): opt is PricingOption =>
          Boolean(opt) &&
          typeof opt.id === 'string' &&
          typeof opt.name === 'string' &&
          typeof opt.price === 'number' &&
          typeof opt.seatsPerUnit === 'number',
      )
    : [];

  const video = parseStoredListingVideo(row.video);

  const highlights = Array.isArray(row.highlights)
    ? row.highlights.filter(
        (item): item is string =>
          typeof item === 'string' && item.trim() !== '',
      )
    : [];

  const hostIds = Array.isArray(row.host_ids)
    ? row.host_ids
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];

  const hasExplicitYouthPrice =
    row.youth_price !== null &&
    row.youth_price !== undefined &&
    !Number.isNaN(Number(row.youth_price));
  const preserveEmptyImages = Boolean(
    options?.preserveEmptyImages || row.status === 'paused',
  );

  const venuePin = toMapPin(row.venue_lat, row.venue_lng);
  const googleMapsUrl = (() => {
    const direct = getSafeGoogleMapsUrl(row.google_maps_url);
    if (direct) return direct;
    const studioMaps = getSafeGoogleMapsUrl(studio?.default_google_maps_url);
    if (!studioMaps) return undefined;
    const listingPoint = row.meeting_point?.trim() ?? '';
    const studioPoint = studio?.default_meeting_point?.trim() ?? '';
    if (listingPoint && studioPoint && listingPoint !== studioPoint) {
      return undefined;
    }
    return studioMaps;
  })();

  return {
    id: row.id,
    studioId: row.studio_id,
    ...(studio?.slug ? { studioSlug: studio.slug } : {}),
    ...(studio?.verification_status
      ? { studioVerificationStatus: studio.verification_status }
      : {}),
    slug: row.slug,
    title: row.title,
    tagline: row.tagline,
    category,
    ...(categories.length > 0 ? { categories } : {}),
    customCategoryLabel,
    ...(customCategories.length > 0 ? { customCategories } : {}),
    neighborhood: row.neighborhood,
    meetingPoint: row.meeting_point || row.neighborhood,
    meetingNote: row.meeting_note?.trim() || undefined,
    ...(googleMapsUrl ? { googleMapsUrl } : {}),
    ...(venuePin ? { venuePin } : {}),
    ...(highlights.length > 0 ? { highlights } : {}),
    ...(pricingOptions.length > 0 ? { pricingOptions } : {}),
    ...(row.schedule_config ? { scheduleConfig: row.schedule_config } : {}),
    hostName,
    hostBio,
    ...(hostIds.length > 0 ? { hostIds } : {}),
    price,
    youthPrice: row.youth_allowed
      ? hasExplicitYouthPrice
        ? Math.max(0, Math.round(Number(row.youth_price)))
        : price
      : price,
    youthAllowed: Boolean(row.youth_allowed),
    youthNote: row.youth_note?.trim() || undefined,
    budgetTier: computeBudgetTier(price),
    durationHours,
    durationLabel: computeDurationLabel(durationHours),
    durationBucket: computeDurationBucket(durationHours),
    maxGroupSize,
    groupSizeLabel: `Max ${maxGroupSize}`,
    rating: Number.isNaN(rating) ? 0 : Number(rating.toFixed(2)),
    reviewCount,
    distanceKm,
    timeOfDay: computeTimeOfDay(defaultTime),
    nextSlot: nextSession
      ? { dateIso: nextSession.dateIso, time: nextSession.startTime }
      : null,
    defaultDate,
    defaultTime,
    slots: sessionTimes,
    sessions: upcomingSessions,
    nextSession,
    remainingSeats,
    mapPos,
    images: parseImages(row.images, category, row.title, preserveEmptyImages),
    ...(video ? { video } : {}),
    about: parseAbout(
      row.about,
      row.tagline || defaultIntro(hostName, row.neighborhood),
      preserveEmptyImages,
    ),
    reviews: [],
    cancellationPolicy: formatCancellationPolicyLabel(cancellationPolicyCode),
    cancellationPolicyCode,
    level: row.level?.trim() || 'All levels',
    status: row.status,
    createdAt: row.created_at,
    promptPayQr,
  };
}

export function mapDbListingCardToListing(
  row: DbListingCardRow,
  now: Date = new Date(),
): Listing {
  const studio = Array.isArray(row.studio)
    ? (row.studio[0] ?? null)
    : (row.studio ?? null);
  const mapped = mapDbListingToListing(
    {
      ...row,
      meeting_note: '',
      level: '',
      youth_note: null,
      cancellation_policy: 'free_24h',
      about: null,
      payment_destination: null,
      updated_at: row.created_at,
      studio: studio ? { ...studio, bio: '', primary_neighborhood: '' } : null,
      sessions: row.sessions?.map((session) => ({
        ...session,
        cancel_reason: null,
      })),
    },
    now,
  );
  return {
    ...mapped,
    hostBio: '',
    level: undefined,
    cancellationPolicy: '',
    cancellationPolicyCode: undefined,
    about: { intro: '', steps: [], included: [], goodToKnow: [] },
    cardOnly: true,
  };
}

function extractStudio<T>(studio: T | T[] | null | undefined): T | null {
  return Array.isArray(studio) ? (studio[0] ?? null) : (studio ?? null);
}

export function isPubliclyVisibleListingRow(
  row: Pick<DbListingRow, 'status' | 'price' | 'pricing_options'> & {
    studio?:
      | Pick<DbStudioCardSummary, 'verification_status'>
      | Pick<DbStudioCardSummary, 'verification_status'>[]
      | null;
  },
): boolean {
  const studio = extractStudio(row.studio);
  const hasPaidOption =
    Array.isArray(row.pricing_options) &&
    row.pricing_options.some((opt) => Number(opt?.price ?? 0) > 0);
  const isFreeListing = Number(row.price) === 0 && !hasPaidOption;
  return (
    row.status === 'published' &&
    (isFreeListing || studio?.verification_status === 'approved')
  );
}

export function mapPublishedListingRows(data: unknown, now: Date): Listing[] {
  return ((data ?? []) as DbListingCardRow[])
    .filter(isPubliclyVisibleListingRow)
    .map((row) => mapDbListingCardToListing(row, now));
}
