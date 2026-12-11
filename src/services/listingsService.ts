import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { migrateLegacyActivityImageUrl } from '../utils/url';
import {
  ALL_CATEGORIES,
  DISCOVER_DATES,
  extractBangkokDateAndTime,
  formatCancellationPolicyLabel,
  formatSessionBadge,
  getPresetPhotoForCategory,
} from '../data/listings';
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
  Session,
  SessionStatus,
  StudioVerificationStatus,
  TimeOfDay,
  ListingStatus,
} from '../types';

export interface DbStudioSummary {
  id: string;
  name: string;
  bio: string;
  primary_neighborhood: string;
  verification_status: StudioVerificationStatus;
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
  neighborhood: string;
  meeting_point: string;
  meeting_note: string;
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
  promptpay_qr_url: string | null;
  promptpay_account_name: string | null;
  promptpay_id: string | null;
  status: ListingStatus;
  rating_avg: number | string;
  review_count: number;
  created_at: string;
  updated_at: string;
  studio?: DbStudioSummary | DbStudioSummary[] | null;
  sessions?: DbSessionRow[] | null;
}

export type DbSessionCardRow = Omit<DbSessionRow, 'cancel_reason'>;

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
  | 'neighborhood'
  | 'meeting_point'
  | 'price'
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

const VALID_CATEGORIES = new Set<string>([...ALL_CATEGORIES, 'Other']);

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
  return [getPresetPhotoForCategory(category, title)];
}

function parseAbout(raw: unknown, fallbackIntro: string): ListingAbout {
  const obj =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const intro =
    typeof obj.intro === 'string' && obj.intro.trim()
      ? obj.intro.trim()
      : fallbackIntro;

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

function mapDbSession(row: DbSessionRow | DbSessionCardRow): Session {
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
  };
}

export function mapDbListingToListing(
  row: DbListingRow,
  now: Date = new Date(),
): Listing {
  const studio: DbStudioSummary | null = Array.isArray(row.studio)
    ? (row.studio[0] ?? null)
    : (row.studio ?? null);

  const category = resolveCategory(row.category);
  const customCategoryLabel =
    category === 'Other'
      ? row.custom_category_label?.trim() || undefined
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
  const defaultDate =
    nextSession?.dateIso ?? DISCOVER_DATES[0]?.iso ?? '2026-12-07';
  const defaultTime = nextSession?.startTime ?? '14:00';
  const nextSessionLabel = nextSession
    ? formatSessionBadge(nextSession.dateIso, nextSession.startTime)
    : 'Dates TBA';

  const remainingSeats = nextOpenSession
    ? nextOpenSession.remainingSeats
    : upcomingSessions.length > 0
      ? 0
      : undefined;

  const { mapPos, distanceKm } = resolveNeighborhoodMeta(row.neighborhood);
  const hostName = studio?.name?.trim() || 'Local Studio';
  const hostBio =
    studio?.bio?.trim() ||
    `Independent Bangkok host sharing hands-on sessions in ${row.neighborhood}.`;

  const promptPayQr: PromptPayQrConfig | undefined =
    row.promptpay_qr_url && row.promptpay_qr_url.trim()
      ? {
          qrImageUrl: row.promptpay_qr_url.trim(),
          ...(row.promptpay_account_name?.trim()
            ? { accountName: row.promptpay_account_name.trim() }
            : {}),
          ...(row.promptpay_id?.trim()
            ? { promptPayId: row.promptpay_id.trim() }
            : {}),
        }
      : undefined;

  const cancellationPolicyCode: CancellationPolicy =
    row.cancellation_policy === 'non_refundable'
      ? 'non_refundable'
      : 'free_24h';

  return {
    id: row.id,
    studioId: row.studio_id,
    slug: row.slug,
    title: row.title,
    tagline: row.tagline,
    category,
    customCategoryLabel,
    neighborhood: row.neighborhood,
    meetingPoint: row.meeting_point || row.neighborhood,
    meetingNote: row.meeting_note?.trim() || undefined,
    hostName,
    hostBio,
    price,
    youthPrice: row.youth_allowed
      ? Math.max(
          0,
          Math.round(Number(row.youth_price) || Math.round(price / 2)),
        )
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
    nextSlotLabel: nextSessionLabel,
    defaultDate,
    defaultTime,
    slots: sessionTimes,
    sessions: upcomingSessions,
    nextSession,
    remainingSeats,
    mapPos,
    images: parseImages(row.images, category, row.title),
    about: parseAbout(
      row.about,
      row.tagline || `Join ${hostName} in ${row.neighborhood}, Bangkok.`,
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
      promptpay_qr_url: null,
      promptpay_account_name: null,
      promptpay_id: null,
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

const DISCOVER_PAGE_SIZE = 50;

const LISTING_CARD_SELECT = `
  id,
  studio_id,
  slug,
  title,
  tagline,
  category,
  custom_category_label,
  neighborhood,
  meeting_point,
  price,
  youth_allowed,
  youth_price,
  duration_hours,
  max_group_size,
  images,
  status,
  rating_avg,
  review_count,
  created_at,
  studio:studios!inner (
    id,
    name,
    verification_status
  ),
  sessions (
    id,
    listing_id,
    starts_at,
    ends_at,
    capacity,
    booked_seats,
    status
  )
`;

const LISTING_PUBLIC_SELECT = `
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
  status,
  rating_avg,
  review_count,
  created_at,
  updated_at,
  studio:studios!inner (
    id,
    name,
    bio,
    primary_neighborhood,
    verification_status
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

function extractStudio<T>(studio: T | T[] | null | undefined): T | null {
  return Array.isArray(studio) ? (studio[0] ?? null) : (studio ?? null);
}

function isPubliclyVisibleListingRow(
  row: Pick<DbListingRow, 'status' | 'price'> & {
    studio?: DbStudioCardSummary | DbStudioCardSummary[] | null;
  },
): boolean {
  const studio = extractStudio(row.studio);
  return (
    row.status === 'published' &&
    (Number(row.price) === 0 || studio?.verification_status === 'approved')
  );
}

export async function fetchPublishedListings(
  client: SupabaseClient | null = supabase,
): Promise<{ listings: Listing[]; error: string | null }> {
  if (!client) {
    return { listings: [], error: null };
  }

  const now = new Date();
  // PostgREST cannot OR a parent column with an embedded one, so the unapproved paid studio filter stays below
  const { data, error } = await client
    .from('listings')
    .select(LISTING_CARD_SELECT)
    .eq('status', 'published')
    .gte('sessions.starts_at', now.toISOString())
    .neq('sessions.status', 'cancelled')
    .order('starts_at', { referencedTable: 'sessions', ascending: true })
    .order('created_at', { ascending: false })
    .limit(DISCOVER_PAGE_SIZE);

  if (error) {
    return { listings: [], error: error.message };
  }

  const rows = ((data ?? []) as unknown as DbListingCardRow[]).filter(
    isPubliclyVisibleListingRow,
  );
  return {
    listings: rows.map((row) => mapDbListingCardToListing(row, now)),
    error: null,
  };
}

export async function fetchPublishedListingBySlug(
  slug: string,
  client: SupabaseClient | null = supabase,
): Promise<{ listing: Listing | null; error: string | null }> {
  const cleanSlug = slug.trim();
  if (!client || !cleanSlug) {
    return { listing: null, error: null };
  }

  const { data, error } = await client
    .from('listings')
    .select(LISTING_PUBLIC_SELECT)
    .eq('slug', cleanSlug)
    .eq('status', 'published')
    .maybeSingle();

  if (error) {
    return { listing: null, error: error.message };
  }

  const row = data as unknown as DbListingRow | null;
  if (!row || !isPubliclyVisibleListingRow(row)) {
    return { listing: null, error: null };
  }

  return {
    listing: mapDbListingToListing(row, new Date()),
    error: null,
  };
}
