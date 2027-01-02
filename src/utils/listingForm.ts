import { currentLanguage } from '../i18n/i18n';
import {
  ALL_CATEGORIES,
  getBangkokDateIso,
  PRESET_COVER_PHOTOS,
} from '../../shared/data/listings';
import { formatDateShort } from '../../shared/utils/format';
import type { StudioRow } from '../lib/supabase';
import type { HostListingInput } from '../services/hostListingsService';
import {
  LISTING_VIDEO_ERROR,
  listingVideoPageUrl,
} from '../../shared/utils/listingVideo';
import { findPresetNeighborhood } from './neighborhoods';
import { parseCustomCategories } from './personalization';
import {
  normalizeScheduleConfigForEditor,
  sanitizeScheduleConfigForSave,
} from './scheduleGenerator';
import { getSafeGoogleMapsUrl, parseStudioHosts } from './studioProfile';
import type { WizardStepId } from '../components/host/wizard/wizardSteps';
import type {
  CancellationPolicy,
  Listing,
  ListingAboutStep,
  ListingCategory,
  ListingImage,
  ListingScheduleConfig,
  ListingStatus,
  ListingVideo,
  PricingOption,
  PromptPayQrConfig,
  StudioVerificationStatus,
  UserProfile,
  MapPin,
} from '../../shared/types';

export const SKILL_LEVELS = [
  'Beginner friendly',
  'All levels',
  'Intermediate',
] as const;

export const MIN_LISTING_PHOTOS = 3;
export const MIN_DURATION_HOURS = 0.5;
export const MAX_DURATION_HOURS = 8;
export const DURATION_STEP_HOURS = 0.5;
export const MIN_CAPACITY = 1;
export const MAX_CAPACITY = 30;
export const MAX_PRICE_THB = 1_000_000;
const PRICE_LIMIT_ERROR = `Enter a price of ฿${MAX_PRICE_THB.toLocaleString('en-US')} or less.`;

export const DURATION_OPTIONS = [
  { hours: 1, label: '1 hr' },
  { hours: 1.5, label: '1.5 hrs' },
  { hours: 2, label: '2 hrs' },
  { hours: 2.5, label: '2.5 hrs' },
  { hours: 3, label: '3 hrs' },
  { hours: 4, label: '4 hrs' },
];

export function isValidDurationHours(hours: number): boolean {
  return (
    Number.isFinite(hours) &&
    hours >= MIN_DURATION_HOURS &&
    hours <= MAX_DURATION_HOURS &&
    Math.round(hours * 2) === hours * 2
  );
}

export type PricingMode = 'single' | 'packages';
export const MIN_PRICING_OPTIONS = 1;
export const MAX_PRICING_OPTIONS = 6;
export const MIN_OPTION_SEATS = 1;
export const MAX_OPTION_SEATS = 10;

export interface PricingOptionDraft {
  id: string;
  name: string;
  priceStr: string;
  seatsPerUnit: number;
  description: string;
}

export const CANCELLATION_OPTIONS: Array<{
  value: CancellationPolicy;
  label: string;
  helper: string;
}> = [
  {
    value: 'non_refundable',
    label: 'Non-refundable',
    helper:
      'Bookings are non-refundable once confirmed. Any cancellation or reschedule is arranged directly between Host and Guest via social media or Host Contact.',
  },
  {
    value: 'reschedule_48h',
    label: 'No refund · Reschedule ≥48h',
    helper:
      'Non-refundable. Guests can contact you at least 48 hours before session start to arrange a reschedule.',
  },
  {
    value: 'free_24h',
    label: '24h Free Cancellation',
    helper: 'Guests can self-cancel up to 24 hours before session start.',
  },
];

export function getCancellationPolicyMeta(policy: CancellationPolicy) {
  return (
    CANCELLATION_OPTIONS.find((opt) => opt.value === policy) ??
    CANCELLATION_OPTIONS[0]
  );
}

export const DEFAULT_STEPS: ListingAboutStep[] = [
  {
    title: 'Welcome & intro',
    description:
      'Settle in with iced tea, meet the group, and get an overview of tools and materials.',
  },
  {
    title: 'Hands-on session',
    description:
      'Guided step-by-step practice at your own pace with 1-on-1 tips from your host.',
  },
  {
    title: 'Wrap-up & share',
    description:
      'Finish your creation, snap photos, and take home everything you made.',
  },
];

export const DEFAULT_INCLUDED = [
  'All materials, tools & studio apron',
  'Chilled Thai herbal tea & light snacks',
  'Step-by-step guidance from your host',
];

export const DEFAULT_GOOD_TO_KNOW = [
  'Complete beginners welcome — no prior experience needed',
  'Please arrive 10 minutes before your session starts',
];

export interface FormErrors {
  images?: string;
  title?: string;
  customCategory?: string;
  neighborhood?: string;
  meetingPoint?: string;
  price?: string;
  slots?: string;
  promptPayQr?: string;
  video?: string;
}

export function extractEditableSessionTimes(
  listing: Listing,
): Record<string, string[]> {
  if (Array.isArray(listing.sessions) && listing.sessions.length > 0) {
    const derived: Record<string, string[]> = {};
    for (const session of listing.sessions) {
      if (session.status === 'cancelled') continue;
      if (!derived[session.dateIso]) {
        derived[session.dateIso] = [];
      }
      if (!derived[session.dateIso].includes(session.startTime)) {
        derived[session.dateIso].push(session.startTime);
      }
    }
    for (const key of Object.keys(derived)) {
      derived[key].sort();
    }
    if (Object.keys(derived).length > 0) {
      return derived;
    }
  }
  return { ...listing.slots };
}

export function resolveInitialCancellationPolicy(
  listing?: Listing,
): CancellationPolicy {
  if (!listing) return 'free_24h';
  if (
    listing.cancellationPolicyCode === 'non_refundable' ||
    listing.cancellationPolicyCode === 'reschedule_48h'
  ) {
    return listing.cancellationPolicyCode;
  }
  if (/reschedule/i.test(listing.cancellationPolicy)) {
    return 'reschedule_48h';
  }
  if (/non-refundable/i.test(listing.cancellationPolicy)) {
    return 'non_refundable';
  }
  return 'free_24h';
}

export function getBookedCountsBySessionTime(
  sessions: Listing['sessions'],
): Record<string, number> {
  const map: Record<string, number> = {};
  for (const s of sessions ?? []) {
    if (s.status === 'cancelled') continue;
    if (s.bookedSeats > 0) {
      map[`${s.dateIso}|${s.startTime}`] = s.bookedSeats;
    }
  }
  return map;
}

// A save leaves a started Session of a Published Listing alone, so its booked Seats are no limit
export function getMaxBookedSeats(
  sessions: Listing['sessions'],
  status?: ListingStatus,
  now: Date = new Date(),
): number {
  let max = 0;
  for (const s of sessions ?? []) {
    if (s.status === 'cancelled') continue;
    if (status === 'published' && !isUpcomingSession(s, now)) continue;
    if (s.bookedSeats > max) max = s.bookedSeats;
  }
  return max;
}

export function derivePriceInfo(priceStr: string) {
  const parsedPrice = priceStr.trim() === '' ? Number.NaN : Number(priceStr);
  const isPriceValid =
    !Number.isNaN(parsedPrice) &&
    Number.isFinite(parsedPrice) &&
    parsedPrice >= 0;
  const isFreeListing = isPriceValid && Math.round(parsedPrice) === 0;
  const isPaidListing = isPriceValid && Math.round(parsedPrice) > 0;
  const youthPreviewPrice = isPaidListing ? Math.round(parsedPrice / 2) : 0;
  return {
    parsedPrice,
    isPriceValid,
    isFreeListing,
    isPaidListing,
    youthPreviewPrice,
  };
}

export function isPaidPublishBlocked(
  price: number,
  studioVerificationStatus?: StudioVerificationStatus,
): boolean {
  if (!Number.isFinite(price) || price < 0) return false;
  return Math.round(price) > 0 && studioVerificationStatus !== 'approved';
}

export function canPublishListing(
  price: number,
  studioVerificationStatus?: StudioVerificationStatus,
): boolean {
  if (!Number.isFinite(price) || price < 0) return false;
  if (Math.round(price) === 0) return true;
  return studioVerificationStatus === 'approved';
}

export function hasAnySessionTime(
  sessionTimes: Record<string, string[]>,
): boolean {
  return Object.values(sessionTimes).some(
    (times) => Array.isArray(times) && times.length > 0,
  );
}

export interface ListingFormValues {
  images: ListingImage[];
  title: string;
  category: ListingCategory;
  customCategoryLabel: string;
  neighborhood: string;
  isOtherNeighborhood: boolean;
  customNeighborhood: string;
  meetingPoint: string;
  priceStr: string;
  sessionTimes: Record<string, string[]>;
  promptPayQr: PromptPayQrConfig | null;
  // The pasted link, and the Listing Video it resolved to; a link that did not resolve blocks the save
  videoUrl?: string;
  video?: ListingVideo | null;
}

export function validateListingForm(
  values: ListingFormValues,
  targetStatus: ListingStatus,
): FormErrors {
  const { isPriceValid, isPaidListing } = derivePriceInfo(values.priceStr);
  const next: FormErrors = {};
  if (values.images.length === 0) {
    next.images = 'Add at least 1 cover photo.';
  }
  if (!values.title.trim()) {
    next.title = 'Enter a workshop title.';
  }
  if (values.category === 'Other' && !values.customCategoryLabel.trim()) {
    next.customCategory = 'Enter a custom workshop category.';
  }
  const activeNeighborhood = values.isOtherNeighborhood
    ? values.customNeighborhood.trim()
    : values.neighborhood.trim();
  if (!activeNeighborhood) {
    next.neighborhood = 'Enter a Bangkok neighborhood.';
  }
  if (!values.meetingPoint.trim()) {
    next.meetingPoint = 'Enter a meeting point so guests know where to go.';
  }
  if (!isPriceValid) {
    next.price = 'Enter ฿0 for a free workshop or a valid THB price.';
  }
  if (!hasAnySessionTime(values.sessionTimes)) {
    next.slots = 'Add at least 1 date with 1 start time.';
  }
  if (
    targetStatus === 'published' &&
    isPaidListing &&
    !values.promptPayQr?.qrImageUrl?.trim()
  ) {
    next.promptPayQr =
      'Upload your Static PromptPay QR before publishing a paid workshop (or click SAVE to keep as a draft).';
  }
  if (values.videoUrl?.trim() && !values.video) {
    next.video = LISTING_VIDEO_ERROR;
  }
  return next;
}

export interface ListingFormFields extends ListingFormValues {
  videoUrl: string;
  video: ListingVideo | null;
  hostName: string;
  hostBio: string;
  tagline: string;
  level: string;
  meetingNote: string;
  youthAllowed: boolean;
  durationHours: number;
  maxGroupSize: number;
  cancellationPolicy: CancellationPolicy;
  steps: ListingAboutStep[];
  included: string[];
  takeHome: string;
  goodToKnow: string[];
}

export type ListingErrorField =
  | 'images'
  | 'title'
  | 'customCategoryLabel'
  | 'neighborhood'
  | 'meetingPoint'
  | 'priceStr'
  | 'sessionTimes'
  | 'promptPayQr'
  | 'videoUrl';

export type ListingFieldErrors = Partial<Record<ListingErrorField, string>>;

const ERROR_FIELD_BY_KEY = {
  images: 'images',
  title: 'title',
  customCategory: 'customCategoryLabel',
  neighborhood: 'neighborhood',
  meetingPoint: 'meetingPoint',
  price: 'priceStr',
  slots: 'sessionTimes',
  promptPayQr: 'promptPayQr',
  video: 'videoUrl',
} as const satisfies Record<keyof FormErrors, ListingErrorField>;

export function toListingFieldErrors(errors: FormErrors): ListingFieldErrors {
  const fields: ListingFieldErrors = {};
  for (const key of Object.keys(ERROR_FIELD_BY_KEY) as Array<
    keyof FormErrors
  >) {
    const message = errors[key];
    if (message) fields[ERROR_FIELD_BY_KEY[key]] = message;
  }
  return fields;
}

export type ErrorSection =
  | 'photos'
  | 'video'
  | 'basics'
  | 'location'
  | 'pricing'
  | 'schedule'
  | 'promptPay';

export function getFirstErrorSection(errors: FormErrors): ErrorSection | null {
  if (errors.images) return 'photos';
  if (errors.video) return 'video';
  if (errors.title || errors.customCategory) return 'basics';
  if (errors.neighborhood || errors.meetingPoint) return 'location';
  if (errors.price) return 'pricing';
  if (errors.slots) return 'schedule';
  if (errors.promptPayQr) return 'promptPay';
  return null;
}

export interface ListingSubmissionInput {
  neighborhoodText: string;
  category: ListingCategory;
  customCategoryLabel: string;
  tagline: string;
  hostName: string;
  defaultStudioName: string;
  title: string;
  parsedPrice: number;
  youthAllowed: boolean;
  steps: ListingAboutStep[];
  included: string[];
  takeHome: string;
  goodToKnow: string[];
}

export function buildListingSubmissionFields(input: ListingSubmissionInput) {
  const cleanTagline = input.tagline.trim();
  const cleanNeighborhood = input.neighborhoodText.trim() || 'Bangkok';
  const cleanCustomCategoryLabel =
    input.category === 'Other'
      ? input.customCategoryLabel.trim() || undefined
      : undefined;
  const effectiveCategoryLabel = cleanCustomCategoryLabel || input.category;
  const roundedPrice = Math.max(0, Math.round(input.parsedPrice));

  const cleanAbout = {
    intro:
      cleanTagline ||
      `Join ${input.hostName.trim() || input.defaultStudioName} for a small-group ${input.title.trim()} experience in ${cleanNeighborhood}.`,
    steps: input.steps.filter(
      (s) => s.title.trim().length > 0 || s.description.trim().length > 0,
    ),
    included: input.included.map((i) => i.trim()).filter(Boolean),
    takeHome: input.takeHome.trim() || undefined,
    goodToKnow: input.goodToKnow.map((g) => g.trim()).filter(Boolean),
  };

  const resolvedTagline =
    cleanTagline ||
    `Hands-on ${effectiveCategoryLabel.toLowerCase()} workshop in ${cleanNeighborhood}.`;

  const resolvedYouthNote = input.youthAllowed
    ? roundedPrice === 0
      ? 'Free for ages 8–17'
      : '50% off for ages 8–17'
    : 'Adults only (18+)';

  return {
    cleanNeighborhood,
    cleanCustomCategoryLabel,
    roundedPrice,
    cleanAbout,
    resolvedTagline,
    resolvedYouthNote,
  };
}

export function resolveListingFormDefaults(
  profile: UserProfile,
  activeStudio: StudioRow | null | undefined,
) {
  const defaultStudioName =
    activeStudio?.name?.trim() ||
    profile.studioName?.trim() ||
    (profile.name?.trim()
      ? `${profile.name.trim()}'s Studio`
      : 'Panisara Studio');

  const defaultHostBio =
    activeStudio?.bio?.trim() || profile.hostBio?.trim() || '';

  const presetInterests = (profile.interests ?? []).filter((cat) =>
    ALL_CATEGORIES.includes(cat),
  );
  const firstCustomProfileCategory =
    profile.customCategories?.[0]?.trim() || '';
  const shouldPrefillOtherCategory =
    presetInterests.length === 0 && Boolean(firstCustomProfileCategory);

  const defaultCategory: ListingCategory = shouldPrefillOtherCategory
    ? 'Other'
    : (presetInterests[0] ?? 'Craft');
  const defaultCustomCategoryLabel = shouldPrefillOtherCategory
    ? firstCustomProfileCategory
    : '';

  const defaultNeighborhood =
    activeStudio?.primary_neighborhood?.trim() ||
    profile.savedAreas?.[0]?.trim() ||
    'Ari';

  return {
    defaultStudioName,
    defaultHostBio,
    defaultCategory,
    defaultCustomCategoryLabel,
    defaultNeighborhood,
  };
}

export function resolveNeighborhoodFields(neighborhood: string) {
  const preset = findPresetNeighborhood(neighborhood);
  return {
    neighborhood: preset ? preset.name : neighborhood,
    isOtherNeighborhood: !preset,
    customNeighborhood: preset ? '' : neighborhood,
  };
}

export function buildNewListingFormValues(
  defaults: ReturnType<typeof resolveListingFormDefaults>,
): ListingFormFields {
  const first = PRESET_COVER_PHOTOS[0];
  const defaultCover: ListingImage | null = first
    ? { url: first.url, alt: first.alt, caption: first.caption }
    : null;
  return {
    images: defaultCover?.url ? [defaultCover] : [],
    title: '',
    category: defaults.defaultCategory,
    customCategoryLabel: defaults.defaultCustomCategoryLabel,
    hostName: defaults.defaultStudioName,
    hostBio: defaults.defaultHostBio,
    tagline: '',
    level: 'Beginner friendly',
    ...resolveNeighborhoodFields(defaults.defaultNeighborhood),
    meetingPoint: '',
    meetingNote: '',
    priceStr: '850',
    youthAllowed: true,
    durationHours: 2,
    maxGroupSize: 8,
    cancellationPolicy: resolveInitialCancellationPolicy(),
    sessionTimes: {},
    promptPayQr: null,
    videoUrl: '',
    video: null,
    steps: DEFAULT_STEPS.map((s) => ({ ...s })),
    included: [...DEFAULT_INCLUDED],
    takeHome: 'Your finished piece & printed studio guide',
    goodToKnow: [...DEFAULT_GOOD_TO_KNOW],
  };
}

export function buildListingFormValuesFromListing(
  listing: Listing,
): ListingFormFields {
  return {
    images: listing.images.slice(0, 3),
    title: listing.title,
    category: listing.category,
    customCategoryLabel:
      listing.category === 'Other' ? (listing.customCategoryLabel ?? '') : '',
    hostName: listing.hostName,
    hostBio: listing.hostBio ?? '',
    tagline: listing.tagline,
    level: listing.level ?? 'Beginner friendly',
    ...resolveNeighborhoodFields(listing.neighborhood),
    meetingPoint: listing.meetingPoint,
    meetingNote: listing.meetingNote ?? '',
    priceStr: String(listing.price),
    youthAllowed: listing.youthAllowed,
    durationHours: listing.durationHours,
    maxGroupSize: listing.maxGroupSize,
    cancellationPolicy: resolveInitialCancellationPolicy(listing),
    sessionTimes: extractEditableSessionTimes(listing),
    promptPayQr: listing.promptPayQr ? { ...listing.promptPayQr } : null,
    videoUrl: listing.video ? listingVideoPageUrl(listing.video) : '',
    video: listing.video ? { ...listing.video } : null,
    steps: listing.about.steps?.length
      ? listing.about.steps.map((s) => ({ ...s }))
      : DEFAULT_STEPS.map((s) => ({ ...s })),
    included: listing.about.included?.length
      ? [...listing.about.included]
      : [...DEFAULT_INCLUDED],
    takeHome: listing.about.takeHome ?? '',
    goodToKnow: listing.about.goodToKnow?.length
      ? [...listing.about.goodToKnow]
      : [...DEFAULT_GOOD_TO_KNOW],
  };
}

export const TAGLINE_MAX_LENGTH = 140;

export const HIGHLIGHT_PRESETS = [
  'All materials included',
  'Drinks & snacks',
  'Thai & English',
  'Private / 1-on-1',
] as const;

export type WizardStep = 1 | 2 | 3;

const PRESET_CATEGORY_SET = new Set<string>(ALL_CATEGORIES);

export function normalizeListingCategories(
  raw: readonly string[] | undefined,
): ListingCategory[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ListingCategory>();
  const result: ListingCategory[] = [];
  for (const item of raw) {
    const trimmed = typeof item === 'string' ? item.trim() : '';
    if (!PRESET_CATEGORY_SET.has(trimmed)) continue;
    const category = trimmed as ListingCategory;
    if (seen.has(category)) continue;
    seen.add(category);
    result.push(category);
  }
  return result;
}

export function syncPrimaryCategory(
  categories: readonly ListingCategory[],
  customCategories: readonly string[],
): { category: ListingCategory; customCategoryLabel?: string } {
  const normalized = normalizeListingCategories(categories);
  if (normalized.length > 0) {
    return { category: normalized[0] };
  }
  const firstCustom = customCategories.map((c) => c.trim()).find(Boolean);
  return {
    category: 'Other',
    ...(firstCustom ? { customCategoryLabel: firstCustom } : {}),
  };
}

export function deriveTaglineFromDescription(
  description: string,
  maxLength = TAGLINE_MAX_LENGTH,
): string {
  const singleLine = description.replace(/\s+/g, ' ').trim();
  if (!singleLine) return '';
  if (singleLine.length <= maxLength) return singleLine;
  const budget = Math.max(1, maxLength - 1);
  const codePoints = Array.from(singleLine);
  let sliced = codePoints.slice(0, budget).join('');
  while (sliced.length > budget && sliced.length > 0) {
    const chars = Array.from(sliced);
    chars.pop();
    sliced = chars.join('');
  }
  const lastSpace = sliced.lastIndexOf(' ');
  if (lastSpace > Math.floor(sliced.length * 0.6)) {
    sliced = sliced.slice(0, lastSpace);
  }
  return `${sliced.trimEnd()}…`;
}

function parseAgeInt(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && Number.isFinite(raw) ? raw : null;
  }
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && Number.isFinite(parsed) ? parsed : null;
}

export function formatYouthNote(
  youthAllowed: boolean,
  minAge?: number | string | null,
  maxAge?: number | string | null,
): string {
  if (!youthAllowed) return 'Adults only (18+)';
  const min = parseAgeInt(minAge);
  const max = parseAgeInt(maxAge);
  if (min === null) return 'Kids welcome';
  if (max !== null && max >= min) {
    return `Ages ${min}–${max}`;
  }
  return `Ages ${min}+`;
}

export function parseYouthAgeRange(youthNote?: string | null): {
  minAge: number | null;
  maxAge: number | null;
} {
  const text = youthNote?.trim() ?? '';
  if (!text) return { minAge: null, maxAge: null };
  const rangeMatch = /ages?\s+(\d+)\s*[–-]\s*(\d+)/i.exec(text);
  if (rangeMatch) {
    return {
      minAge: Number(rangeMatch[1]),
      maxAge: Number(rangeMatch[2]),
    };
  }
  const minOnlyMatch = /ages?\s+(\d+)\s*\+/i.exec(text);
  if (minOnlyMatch) {
    return {
      minAge: Number(minOnlyMatch[1]),
      maxAge: null,
    };
  }
  return { minAge: null, maxAge: null };
}

export type StudioLocationSource = Pick<
  StudioRow,
  | 'primary_neighborhood'
  | 'default_meeting_point'
  | 'default_meeting_note'
  | 'default_google_maps_url'
>;

export interface ListingLocationInput {
  useStudioLocation: boolean;
  googleMapsUrl: string;
  meetingPoint?: string;
  meetingNote: string;
}

export interface ResolvedListingLocation {
  neighborhood: string;
  meetingPoint: string;
  meetingNote: string;
  googleMapsUrl: string | null;
}

export function hasStudioDefaultLocation(
  studio?: Pick<StudioRow, 'default_google_maps_url'> | null,
): boolean {
  return Boolean(getSafeGoogleMapsUrl(studio?.default_google_maps_url));
}

export function isListingUsingStudioLocation(
  listing: Pick<Listing, 'googleMapsUrl' | 'meetingPoint'>,
  studio?: Pick<
    StudioRow,
    'default_google_maps_url' | 'default_meeting_point'
  > | null,
): boolean {
  if (!hasStudioDefaultLocation(studio)) return false;
  const studioUrl = getSafeGoogleMapsUrl(studio?.default_google_maps_url);
  const listingUrl = getSafeGoogleMapsUrl(listing.googleMapsUrl);
  if (listingUrl) {
    return listingUrl === studioUrl;
  }
  if (listing.googleMapsUrl?.trim()) return false;
  const listingPoint = listing.meetingPoint?.trim() ?? '';
  const studioPoint = studio?.default_meeting_point?.trim() ?? '';
  if (listingPoint && studioPoint && listingPoint !== studioPoint) {
    return false;
  }
  return true;
}

export function resolveEffectiveListingLocation(
  input: ListingLocationInput,
  studio?: StudioLocationSource | null,
): ResolvedListingLocation {
  const neighborhood = studio?.primary_neighborhood?.trim() || 'Bangkok';
  const studioHasDefault = hasStudioDefaultLocation(studio);

  if (input.useStudioLocation && studioHasDefault) {
    const googleMapsUrl = getSafeGoogleMapsUrl(studio?.default_google_maps_url);
    const meetingNote =
      input.meetingNote.trim() || studio?.default_meeting_note?.trim() || '';
    const meetingPoint =
      input.meetingPoint?.trim() ||
      studio?.default_meeting_point?.trim() ||
      meetingNote ||
      neighborhood;
    return {
      neighborhood,
      meetingPoint,
      meetingNote,
      googleMapsUrl,
    };
  }

  const googleMapsUrl = getSafeGoogleMapsUrl(input.googleMapsUrl);
  const meetingNote = input.meetingNote.trim();
  const meetingPoint =
    input.meetingPoint?.trim() || meetingNote || neighborhood;
  return {
    neighborhood,
    meetingPoint,
    meetingNote,
    googleMapsUrl,
  };
}

export function hasUpcomingSessionTime(
  sessionTimes: Record<string, string[]>,
  now: Date = new Date(),
): boolean {
  const nowMs = now.getTime();
  for (const [dateIso, times] of Object.entries(sessionTimes)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !Array.isArray(times)) {
      continue;
    }
    for (const rawTime of times) {
      const time = rawTime.trim();
      if (!/^\d{2}:\d{2}$/.test(time)) continue;
      const start = new Date(`${dateIso}T${time}:00+07:00`);
      if (!Number.isNaN(start.getTime()) && start.getTime() >= nowMs) {
        return true;
      }
    }
  }
  return false;
}

export function isUpcomingSession(
  session: { status: string; startsAt: string },
  now: Date = new Date(),
): boolean {
  return (
    session.status !== 'cancelled' &&
    new Date(session.startsAt).getTime() >= now.getTime()
  );
}

// The dates the editor locks. A Draft has none
export function getStartedSessionKeys(
  savedListing?: Pick<Listing, 'status' | 'sessions'>,
  now: Date = new Date(),
): Set<string> {
  const keys = new Set<string>();
  if (savedListing?.status !== 'published') return keys;
  for (const s of savedListing.sessions ?? []) {
    if (s.status === 'cancelled' || isUpcomingSession(s, now)) continue;
    keys.add(`${s.dateIso}|${s.startTime}`);
  }
  return keys;
}

export function describePassedTime(
  dateIso: string,
  time: string,
  now: Date = new Date(),
): string {
  const day =
    dateIso === getBangkokDateIso(now)
      ? 'today'
      : `on ${formatDateShort(dateIso, currentLanguage())}`;
  return `${time} ${day} has already passed.`;
}

// The first of these times that is in the past and not among `savedKeys`
export function findPassedSessionTime(
  sessionTimes: Record<string, string[]>,
  savedKeys: ReadonlySet<string>,
  now: Date = new Date(),
): { dateIso: string; time: string } | undefined {
  for (const dateIso of Object.keys(sessionTimes).sort()) {
    for (const time of sessionTimes[dateIso]) {
      if (
        !savedKeys.has(`${dateIso}|${time}`) &&
        Date.parse(`${dateIso}T${time}:00+07:00`) < now.getTime()
      ) {
        return { dateIso, time };
      }
    }
  }
  return undefined;
}

export function countSessionKeys(
  sessionTimes: Record<string, string[]>,
  keys: ReadonlySet<string>,
): number {
  return Object.entries(sessionTimes).reduce(
    (sum, [dateIso, times]) =>
      sum + times.filter((time) => keys.has(`${dateIso}|${time}`)).length,
    0,
  );
}

// A first publish needs one, and so does a save that could remove a Published Listing's last one
export function needsUpcomingSession(
  savedListing?: Pick<Listing, 'status' | 'sessions'>,
  now?: Date,
): boolean {
  if (savedListing?.status !== 'published' || !savedListing.sessions) {
    return true;
  }
  return savedListing.sessions.some((s) => isUpcomingSession(s, now));
}

export function createPricingOptionId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `pkg-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `pkg-${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyPricingOptionDraft(
  overrides: Partial<PricingOptionDraft> = {},
): PricingOptionDraft {
  return {
    id: overrides.id?.trim() || createPricingOptionId(),
    name: overrides.name ?? '',
    priceStr: overrides.priceStr ?? '0',
    seatsPerUnit: overrides.seatsPerUnit ?? 1,
    description: overrides.description ?? '',
  };
}

export interface ParsedPricingOptionsResult {
  validOptions: PricingOption[];
  minPrice: number;
  maxPrice: number;
  hasPaidOption: boolean;
  error: string | undefined;
}

export function parsePricingOptionsDraft(
  options: readonly PricingOptionDraft[],
  studioVerificationStatus?: StudioVerificationStatus,
): ParsedPricingOptionsResult {
  if (options.length < MIN_PRICING_OPTIONS) {
    return {
      validOptions: [],
      minPrice: 0,
      maxPrice: 0,
      hasPaidOption: false,
      error: 'Add at least 1 package option or switch to Single price.',
    };
  }
  if (options.length > MAX_PRICING_OPTIONS) {
    return {
      validOptions: [],
      minPrice: 0,
      maxPrice: 0,
      hasPaidOption: false,
      error: `You can add up to ${MAX_PRICING_OPTIONS} package options.`,
    };
  }

  const validOptions: PricingOption[] = [];
  const seenIds = new Set<string>();
  let firstError: string | undefined;
  let hasPaidOption = false;

  for (let i = 0; i < options.length; i++) {
    const row = options[i];
    const cleanName = row.name.trim();
    if (!cleanName && !firstError) {
      firstError = 'Enter a name for each package option.';
    }

    const { parsedPrice, isPriceValid } = derivePriceInfo(row.priceStr);
    const roundedPrice = isPriceValid ? Math.round(parsedPrice) : 0;
    if (!isPriceValid && !firstError) {
      firstError = 'Enter ฿0 or a valid THB price for each package option.';
    }
    if (isPriceValid && roundedPrice > 0) {
      hasPaidOption = true;
    }
    if (roundedPrice > MAX_PRICE_THB && !firstError) {
      firstError = PRICE_LIMIT_ERROR;
    }

    const seats = Number(row.seatsPerUnit);
    const seatsValid =
      Number.isFinite(seats) &&
      Number.isInteger(seats) &&
      seats >= MIN_OPTION_SEATS &&
      seats <= MAX_OPTION_SEATS;
    if (!seatsValid && !firstError) {
      firstError = `Seats per unit must be from ${MIN_OPTION_SEATS} to ${MAX_OPTION_SEATS}.`;
    }

    let id = row.id.trim() || `pkg-${i + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    seenIds.add(id);

    const cleanDesc = row.description.trim();
    if (cleanName && isPriceValid && seatsValid) {
      validOptions.push({
        id,
        name: cleanName,
        price: roundedPrice,
        seatsPerUnit: seats,
        ...(cleanDesc ? { description: cleanDesc } : {}),
      });
    }
  }

  if (
    !firstError &&
    hasPaidOption &&
    studioVerificationStatus !== undefined &&
    studioVerificationStatus !== 'approved'
  ) {
    firstError =
      'Your Studio must be verified before publishing paid package options. Set all prices to ฿0 or save as a draft.';
  }

  const prices = validOptions.map((o) => o.price);
  const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;

  return {
    validOptions,
    minPrice,
    maxPrice,
    hasPaidOption,
    error: firstError,
  };
}

export function deriveWizardPricingSummary(
  values: Pick<
    ListingWizardValues,
    'pricingMode' | 'priceStr' | 'pricingOptions'
  >,
) {
  if (values.pricingMode === 'packages') {
    const parsed = parsePricingOptionsDraft(values.pricingOptions);
    const allPrices = values.pricingOptions
      .map((opt) => derivePriceInfo(opt.priceStr))
      .filter((info) => info.isPriceValid)
      .map((info) => Math.round(info.parsedPrice));
    const basePrice = allPrices.length > 0 ? Math.min(...allPrices) : 0;
    const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) : 0;
    const hasPaidPricing = allPrices.some((p) => p > 0);
    return {
      pricingMode: 'packages' as const,
      basePrice,
      minPrice: basePrice,
      maxPrice,
      isPaidListing: hasPaidPricing,
      isFreeListing: allPrices.length > 0 && !hasPaidPricing,
      validOptions: parsed.validOptions,
      optionCount: values.pricingOptions.length,
    };
  }

  const { parsedPrice, isPriceValid, isFreeListing, isPaidListing } =
    derivePriceInfo(values.priceStr);
  const basePrice = isPriceValid ? Math.max(0, Math.round(parsedPrice)) : 0;
  return {
    pricingMode: 'single' as const,
    basePrice,
    minPrice: basePrice,
    maxPrice: basePrice,
    isPaidListing,
    isFreeListing,
    validOptions: [] as PricingOption[],
    optionCount: 0,
  };
}

export function isWizardPaidPublishBlocked(
  values: Pick<
    ListingWizardValues,
    'pricingMode' | 'priceStr' | 'pricingOptions'
  >,
  studioVerificationStatus?: StudioVerificationStatus,
): boolean {
  const summary = deriveWizardPricingSummary(values);
  return summary.isPaidListing && studioVerificationStatus !== 'approved';
}

export function canPublishWizardListing(
  values: Pick<
    ListingWizardValues,
    'pricingMode' | 'priceStr' | 'pricingOptions'
  >,
  studioVerificationStatus?: StudioVerificationStatus,
): boolean {
  const summary = deriveWizardPricingSummary(values);
  if (!summary.isPaidListing) return true;
  return studioVerificationStatus === 'approved';
}

export type WizardPricingStyle = 'per_guest' | 'private_group';

export interface WizardIncludedItem {
  name: string;
  description: string;
}

export const VENUE_TBD_LABEL = 'Venue TBD (Bangkok)';

const EARLY_BIRD_LINE_RE = /^Early bird:\s*(\d{1,2})%\s*off$/i;

export function formatIncludedItem(item: WizardIncludedItem): string {
  const name = item.name.trim();
  const description = item.description.trim();
  if (!name) return description;
  return description ? `${name} — ${description}` : name;
}

export function parseIncludedItems(
  items: readonly string[] | undefined,
): WizardIncludedItem[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((raw) => raw.trim())
    .filter(Boolean)
    .map((raw) => {
      const separatorIdx = raw.indexOf(' — ');
      if (separatorIdx === -1) {
        return { name: raw, description: '' };
      }
      return {
        name: raw.slice(0, separatorIdx).trim(),
        description: raw.slice(separatorIdx + 3).trim(),
      };
    });
}

export function parseStudioOnlineProfiles(
  studio?: Pick<StudioRow, 'verification_link' | 'verification_note'> | null,
): string[] {
  const links: string[] = [];
  const primary = studio?.verification_link?.trim();
  if (primary) links.push(primary);
  const note = studio?.verification_note?.trim();
  if (note) {
    for (const line of note.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (/^https?:\/\//i.test(trimmed) && !links.includes(trimmed)) {
        links.push(trimmed);
      }
    }
  }
  return links;
}

export interface ListingWizardValues {
  images: ListingImage[];
  title: string;
  categories: ListingCategory[];
  customCategoriesText: string;
  level: string;
  description: string;
  takeHome: string;
  youthAllowed: boolean;
  youthMinAgeStr: string;
  youthMaxAgeStr: string;
  highlights: string[];
  useStudioLocation: boolean;
  googleMapsUrl: string;
  meetingPoint: string;
  meetingNote: string;
  venuePin?: MapPin | null;
  saveLocationAsStudioDefault: boolean;
  steps: ListingAboutStep[];
  included: string[];
  goodToKnow: string[];
  durationHours: number;
  maxGroupSize: number;
  sessionTimes: Record<string, string[]>;
  scheduleConfig: ListingScheduleConfig;
  pricingMode: PricingMode;
  priceStr: string;
  pricingOptions: PricingOptionDraft[];
  cancellationPolicy: CancellationPolicy;
  promptPayQr: PromptPayQrConfig | null;
  videoUrl: string;
  video: ListingVideo | null;
  hostName?: string;
  hostBio?: string;
  hostIds: string[];
  onlineProfiles?: string[];
  venueFlexible?: boolean;
  datesFlexible?: boolean;
  pricingStyle?: WizardPricingStyle;
  earlyBirdPercentStr?: string;
  duoPriceStr?: string;
  includedItems?: WizardIncludedItem[];
}

export type ListingWizardErrorField =
  | 'images'
  | 'videoUrl'
  | 'title'
  | 'categories'
  | 'description'
  | 'youthMinAgeStr'
  | 'youthMaxAgeStr'
  | 'googleMapsUrl'
  | 'meetingPoint'
  | 'durationHours'
  | 'maxGroupSize'
  | 'sessionTimes'
  | 'priceStr'
  | 'pricingOptions'
  | 'promptPayQr'
  | 'hostName'
  | 'hostIds'
  | 'onlineProfiles'
  | 'earlyBirdPercentStr'
  | 'duoPriceStr';

export type ListingWizardErrors = Partial<
  Record<ListingWizardErrorField, string>
>;

export interface ListingValidationContext {
  studioVerificationStatus?: StudioVerificationStatus;
  studioDefaultGoogleMapsUrl?: string | null;
  availableHostIds?: readonly string[];
  savedListing?: Pick<Listing, 'status' | 'sessions'>;
  now?: Date;
}

function validateYouthAgeFields(
  values: Pick<
    ListingWizardValues,
    'youthAllowed' | 'youthMinAgeStr' | 'youthMaxAgeStr'
  >,
  requireMinAge: boolean,
): Pick<ListingWizardErrors, 'youthMinAgeStr' | 'youthMaxAgeStr'> {
  if (!values.youthAllowed) return {};
  const errors: Pick<ListingWizardErrors, 'youthMinAgeStr' | 'youthMaxAgeStr'> =
    {};
  const minTrimmed = values.youthMinAgeStr.trim();
  const maxTrimmed = values.youthMaxAgeStr.trim();

  const minAge = parseAgeInt(minTrimmed);
  if (minTrimmed === '') {
    if (requireMinAge) {
      errors.youthMinAgeStr = 'Enter a minimum age from 0 to 17.';
    }
  } else if (minAge === null || minAge < 0 || minAge > 17) {
    errors.youthMinAgeStr = 'Enter a minimum age from 0 to 17.';
  }

  const maxAge = parseAgeInt(maxTrimmed);
  if (maxTrimmed !== '') {
    if (maxAge === null || maxAge < 0 || maxAge > 17) {
      errors.youthMaxAgeStr = 'Enter a maximum age from 0 to 17.';
    } else if (
      minAge !== null &&
      minAge >= 0 &&
      minAge <= 17 &&
      maxAge < minAge
    ) {
      errors.youthMaxAgeStr = 'Maximum age must be at least the minimum age.';
    }
  }

  return errors;
}

export function validateDraftListing(
  values: ListingWizardValues,
  _context?: ListingValidationContext,
): ListingWizardErrors {
  const errors: ListingWizardErrors = {};

  if (!values.title.trim()) {
    errors.title = 'Enter a workshop title.';
  }

  if (!values.useStudioLocation && values.googleMapsUrl.trim()) {
    if (!getSafeGoogleMapsUrl(values.googleMapsUrl)) {
      errors.googleMapsUrl =
        'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).';
    }
  }

  if (values.pricingMode === 'packages') {
    const pkgResult = parsePricingOptionsDraft(values.pricingOptions);
    if (pkgResult.error) {
      errors.pricingOptions = pkgResult.error;
    }
  } else if (values.priceStr.trim() !== '') {
    const { isPriceValid, parsedPrice } = derivePriceInfo(values.priceStr);
    if (!isPriceValid) {
      errors.priceStr = 'Enter ฿0 for a free workshop or a valid THB price.';
    } else if (Math.round(parsedPrice) > MAX_PRICE_THB) {
      errors.priceStr = PRICE_LIMIT_ERROR;
    }
  }

  if (!isValidDurationHours(values.durationHours)) {
    errors.durationHours =
      'Choose a duration from 30 mins to 8 hrs (in 30-min steps).';
  }

  if (
    !Number.isFinite(values.maxGroupSize) ||
    !Number.isInteger(values.maxGroupSize) ||
    values.maxGroupSize < MIN_CAPACITY ||
    values.maxGroupSize > MAX_CAPACITY
  ) {
    errors.maxGroupSize = 'Enter a capacity from 1 to 30 seats.';
  }

  Object.assign(errors, validateYouthAgeFields(values, false));

  if (values.videoUrl?.trim() && !values.video) {
    errors.videoUrl = LISTING_VIDEO_ERROR;
  }

  return errors;
}

export function validatePublishListing(
  values: ListingWizardValues,
  context?: ListingValidationContext,
): ListingWizardErrors {
  const errors: ListingWizardErrors = {};

  if (values.images.length < MIN_LISTING_PHOTOS) {
    errors.images = `Add at least ${MIN_LISTING_PHOTOS} photos.`;
  }

  if (!values.title.trim()) {
    errors.title = 'Enter a workshop title.';
  }

  const presetCategories = normalizeListingCategories(values.categories);
  const customCategories = parseCustomCategories(values.customCategoriesText);
  if (presetCategories.length === 0 && customCategories.length === 0) {
    errors.categories = 'Select at least 1 category or add a custom specialty.';
  }

  if (!values.description.trim()) {
    errors.description = 'Add a description for guests.';
  }

  Object.assign(errors, validateYouthAgeFields(values, true));

  if (!values.venueFlexible) {
    const studioMapsUrl = getSafeGoogleMapsUrl(
      context?.studioDefaultGoogleMapsUrl,
    );
    const effectiveMapsUrl =
      values.useStudioLocation && studioMapsUrl
        ? studioMapsUrl
        : getSafeGoogleMapsUrl(values.googleMapsUrl);
    if (values.googleMapsUrl.trim() && !effectiveMapsUrl) {
      errors.googleMapsUrl =
        'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).';
    } else if (!values.meetingPoint.trim() && !effectiveMapsUrl) {
      errors.meetingPoint =
        'Enter a meeting point address or check Venue not confirmed yet.';
    }
  }

  if (!isValidDurationHours(values.durationHours)) {
    errors.durationHours =
      'Choose a duration from 30 mins to 8 hrs (in 30-min steps).';
  }

  if (
    !Number.isFinite(values.maxGroupSize) ||
    !Number.isInteger(values.maxGroupSize) ||
    values.maxGroupSize < MIN_CAPACITY ||
    values.maxGroupSize > MAX_CAPACITY
  ) {
    errors.maxGroupSize = 'Enter a capacity from 1 to 30 seats.';
  }

  const savedKeys = new Set(
    context?.savedListing?.sessions
      ?.filter((s) => s.status !== 'cancelled')
      .map((s) => `${s.dateIso}|${s.startTime}`),
  );
  const passed = findPassedSessionTime(
    values.sessionTimes,
    savedKeys,
    context?.now,
  );
  if (passed) {
    errors.sessionTimes = `${describePassedTime(passed.dateIso, passed.time, context?.now)} Remove it to save.`;
  } else if (
    needsUpcomingSession(context?.savedListing, context?.now) &&
    !hasUpcomingSessionTime(values.sessionTimes, context?.now)
  ) {
    errors.sessionTimes = 'Add at least 1 upcoming session date and time.';
  }

  if (values.pricingMode === 'packages') {
    const pkgResult = parsePricingOptionsDraft(
      values.pricingOptions,
      context?.studioVerificationStatus ?? 'unverified',
    );
    if (pkgResult.error) {
      errors.pricingOptions = pkgResult.error;
    }
    if (pkgResult.hasPaidOption && !values.promptPayQr?.qrImageUrl?.trim()) {
      errors.promptPayQr =
        'Upload a Static PromptPay QR for this paid workshop before publishing (or save as a draft).';
    }
  } else {
    const { isPriceValid, isPaidListing, parsedPrice } = derivePriceInfo(
      values.priceStr,
    );
    if (!isPriceValid) {
      errors.priceStr = 'Enter ฿0 for a free workshop or a valid THB price.';
    } else if (Math.round(parsedPrice) > MAX_PRICE_THB) {
      errors.priceStr = PRICE_LIMIT_ERROR;
    } else if (isPaidListing) {
      if (context?.studioVerificationStatus !== 'approved') {
        errors.priceStr =
          'Your Studio must be verified before publishing a paid workshop. Set price to ฿0 or save as a draft.';
      }
      if (!values.promptPayQr?.qrImageUrl?.trim()) {
        errors.promptPayQr =
          'Upload a Static PromptPay QR for this paid workshop before publishing (or save as a draft).';
      }
    }
  }

  if (values.videoUrl?.trim() && !values.video) {
    errors.videoUrl = LISTING_VIDEO_ERROR;
  }

  return errors;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateWizardStep(
  stepId: WizardStepId,
  values: ListingWizardValues,
  context?: ListingValidationContext,
): Record<string, string> {
  const errors: Record<string, string> = {};

  switch (stepId) {
    case 'categories': {
      const presetCategories = normalizeListingCategories(values.categories);
      const customCategories = parseCustomCategories(
        values.customCategoriesText,
      );
      if (presetCategories.length === 0 && customCategories.length === 0) {
        errors.categories =
          'Select at least 1 category or add a custom specialty.';
      }
      return errors;
    }

    case 'host_info': {
      if (!values.hostName?.trim()) {
        errors.hostName = 'Studio name is required.';
      }
      return errors;
    }

    case 'online_profiles': {
      const profiles = values.onlineProfiles ?? [];
      for (const link of profiles) {
        if (link.trim() && !isValidHttpUrl(link)) {
          errors.onlineProfiles =
            'Enter a valid http:// or https:// link (for example, Instagram, Facebook, Google Maps, or your website).';
          break;
        }
      }
      return errors;
    }

    case 'about': {
      if (!values.title.trim()) {
        errors.title = 'Enter a workshop title.';
      }
      if (!values.description.trim()) {
        errors.description = 'Add a description for guests.';
      }
      Object.assign(errors, validateYouthAgeFields(values, true));
      return errors;
    }

    case 'hosts': {
      const available = context?.availableHostIds;
      const selected = (values.hostIds ?? []).filter((id) => id.trim() !== '');
      if (available && available.length > 0 && selected.length === 0) {
        errors.hostIds = 'Select at least 1 host.';
      }
      return errors;
    }

    case 'meeting_point': {
      if (values.venueFlexible) {
        return errors;
      }
      if (!values.meetingPoint.trim()) {
        errors.meetingPoint =
          'Enter a meeting point address or check Venue not confirmed yet.';
      }
      return errors;
    }

    case 'photos': {
      if (values.images.length < MIN_LISTING_PHOTOS) {
        errors.images = `Add at least ${MIN_LISTING_PHOTOS} photos.`;
      }
      if (values.videoUrl?.trim() && !values.video) {
        errors.videoUrl = LISTING_VIDEO_ERROR;
      }
      return errors;
    }

    case 'duration': {
      if (!isValidDurationHours(values.durationHours)) {
        errors.durationHours =
          'Choose a duration from 30 mins to 8 hrs (in 30-min steps).';
      }
      return errors;
    }

    case 'itinerary':
    case 'included':
    case 'published':
      return errors;

    case 'dates': {
      if (values.datesFlexible) {
        return errors;
      }
      const savedKeys = new Set(
        context?.savedListing?.sessions
          ?.filter((s) => s.status !== 'cancelled')
          .map((s) => `${s.dateIso}|${s.startTime}`),
      );
      const passed = findPassedSessionTime(
        values.sessionTimes,
        savedKeys,
        context?.now,
      );
      if (passed) {
        errors.sessionTimes = `${describePassedTime(passed.dateIso, passed.time, context?.now)} Remove it to save.`;
      } else if (
        needsUpcomingSession(context?.savedListing, context?.now) &&
        !hasUpcomingSessionTime(values.sessionTimes, context?.now)
      ) {
        errors.sessionTimes = 'Add at least 1 upcoming session date and time.';
      }
      return errors;
    }

    case 'pricing': {
      if (
        !Number.isFinite(values.maxGroupSize) ||
        !Number.isInteger(values.maxGroupSize) ||
        values.maxGroupSize < MIN_CAPACITY ||
        values.maxGroupSize > MAX_CAPACITY
      ) {
        errors.maxGroupSize = 'Enter a capacity from 1 to 30 seats.';
      }
      if (values.pricingMode === 'packages') {
        const pkgResult = parsePricingOptionsDraft(values.pricingOptions);
        if (pkgResult.error) {
          errors.pricingOptions = pkgResult.error;
        }
      } else {
        const { isPriceValid, parsedPrice } = derivePriceInfo(values.priceStr);
        if (!isPriceValid) {
          errors.priceStr =
            'Enter ฿0 for a free workshop or a valid THB price.';
        } else if (Math.round(parsedPrice) > MAX_PRICE_THB) {
          errors.priceStr = PRICE_LIMIT_ERROR;
        }
      }
      return errors;
    }

    case 'discounts': {
      const eb = values.earlyBirdPercentStr?.trim() ?? '';
      if (eb !== '') {
        const pct = Number(eb);
        if (!Number.isInteger(pct) || pct < 1 || pct > 99) {
          errors.earlyBirdPercentStr =
            'Enter a whole-number discount between 1% and 99%.';
        }
      }
      const duo = values.duoPriceStr?.trim() ?? '';
      if (duo !== '') {
        const { isPriceValid, parsedPrice } = derivePriceInfo(duo);
        if (!isPriceValid) {
          errors.duoPriceStr = 'Enter a valid THB duo price.';
        } else if (Math.round(parsedPrice) > MAX_PRICE_THB) {
          errors.duoPriceStr = PRICE_LIMIT_ERROR;
        }
      }
      return errors;
    }

    case 'payment': {
      const { isPaidListing } = deriveWizardPricingSummary(values);
      if (isPaidListing && !values.promptPayQr?.qrImageUrl?.trim()) {
        errors.promptPayQr =
          'Upload your Static PromptPay QR to accept bookings.';
      }
      return errors;
    }

    case 'preview': {
      const publishErrors = validatePublishListing(values, context);
      for (const [key, value] of Object.entries(publishErrors)) {
        if (value) errors[key] = value;
      }
      return errors;
    }
  }
}

export function getFirstWizardErrorStep(
  errors: ListingWizardErrors,
): WizardStep | null {
  if (
    errors.images ||
    errors.videoUrl ||
    errors.title ||
    errors.categories ||
    errors.description ||
    errors.youthMinAgeStr ||
    errors.youthMaxAgeStr ||
    errors.googleMapsUrl
  ) {
    return 1;
  }
  if (
    errors.durationHours ||
    errors.maxGroupSize ||
    errors.sessionTimes ||
    errors.priceStr ||
    errors.pricingOptions
  ) {
    return 2;
  }
  if (errors.promptPayQr) {
    return 3;
  }
  return null;
}

// A gathering made for children must not read as "Adults only (18+)"
export function isYouthOptionRequired(
  categories: readonly ListingCategory[],
): boolean {
  return categories.includes('Kids');
}

export function buildNewWizardFormValues(
  studio?: StudioRow | null,
): ListingWizardValues {
  const studioCategories = normalizeListingCategories(
    studio?.teaching_categories,
  );
  const studioHasLocation = hasStudioDefaultLocation(studio);
  const categories = studioCategories.length === 1 ? [studioCategories[0]] : [];
  const studioHosts = parseStudioHosts(studio?.hosts);
  const defaultHostId =
    studioHosts.find((h) => h.isOwner)?.id ??
    studioHosts[0]?.id ??
    (studio ? 'owner' : undefined);
  return {
    images: [],
    title: '',
    categories,
    customCategoriesText: '',
    level: 'Beginner friendly',
    description: '',
    takeHome: '',
    youthAllowed: isYouthOptionRequired(categories),
    youthMinAgeStr: '',
    youthMaxAgeStr: '',
    highlights: [],
    useStudioLocation: studioHasLocation,
    googleMapsUrl: '',
    venuePin: null,
    meetingPoint: studio?.default_meeting_point?.trim() ?? '',
    meetingNote: studio?.default_meeting_note?.trim() ?? '',
    saveLocationAsStudioDefault: !studioHasLocation,
    steps: [],
    included: [],
    goodToKnow: [],
    durationHours: 2,
    maxGroupSize: 8,
    sessionTimes: {},
    scheduleConfig: { mode: 'fixed' },
    pricingMode: 'single',
    priceStr: '0',
    pricingOptions: [],
    cancellationPolicy: 'non_refundable',
    promptPayQr: null,
    videoUrl: '',
    video: null,
    hostName: studio?.name?.trim() ?? '',
    hostBio: studio?.bio?.trim() ?? '',
    hostIds: defaultHostId ? [defaultHostId] : [],
    onlineProfiles: parseStudioOnlineProfiles(studio),
    venueFlexible: false,
    datesFlexible: false,
    pricingStyle: 'per_guest',
    earlyBirdPercentStr: '',
    duoPriceStr: '',
    includedItems: [],
  };
}

export function buildWizardFormValuesFromListing(
  listing: Listing,
  studio?: StudioRow | null,
): ListingWizardValues {
  const categories =
    Array.isArray(listing.categories) && listing.categories.length > 0
      ? normalizeListingCategories(listing.categories)
      : listing.category !== 'Other'
        ? normalizeListingCategories([listing.category])
        : [];
  const customCategories =
    Array.isArray(listing.customCategories) &&
    listing.customCategories.length > 0
      ? listing.customCategories
      : listing.category === 'Other' && listing.customCategoryLabel?.trim()
        ? [listing.customCategoryLabel.trim()]
        : [];
  const useStudioLocation = isListingUsingStudioLocation(listing, studio);
  const parsedAges = parseYouthAgeRange(listing.youthNote);
  const existingOptions = Array.isArray(listing.pricingOptions)
    ? listing.pricingOptions.slice(0, MAX_PRICING_OPTIONS)
    : [];
  const hasPackages = existingOptions.length > 0;
  const isPrivateGroupPackage =
    existingOptions.length === 1 && existingOptions[0].id === 'private-group';
  const duoOption = existingOptions.find(
    (opt) => opt.id === 'duo' && opt.seatsPerUnit === 2,
  );
  const earlyBirdLine = listing.about.goodToKnow.find((line) =>
    EARLY_BIRD_LINE_RE.test(line.trim()),
  );
  const earlyBirdMatch = earlyBirdLine
    ? EARLY_BIRD_LINE_RE.exec(earlyBirdLine.trim())
    : null;
  const includedItems = parseIncludedItems(listing.about.included);
  const studioHosts = parseStudioHosts(studio?.hosts);
  const defaultHostId =
    studioHosts.find((h) => h.isOwner)?.id ??
    studioHosts[0]?.id ??
    (studio ? 'owner' : undefined);
  const hostIds =
    listing.hostIds && listing.hostIds.length > 0
      ? [...listing.hostIds]
      : defaultHostId
        ? [defaultHostId]
        : [];
  const isVenueTbd = listing.meetingPoint === VENUE_TBD_LABEL;

  return {
    images: listing.images.slice(0, 8),
    title: listing.title,
    categories,
    customCategoriesText: customCategories.join(', '),
    level: listing.level ?? 'All levels',
    description: listing.about.intro ?? '',
    takeHome: listing.about.takeHome ?? '',
    youthAllowed:
      Boolean(listing.youthAllowed) || isYouthOptionRequired(categories),
    youthMinAgeStr: parsedAges.minAge !== null ? String(parsedAges.minAge) : '',
    youthMaxAgeStr: parsedAges.maxAge !== null ? String(parsedAges.maxAge) : '',
    highlights: [...(listing.highlights ?? [])],
    useStudioLocation,
    googleMapsUrl: useStudioLocation ? '' : (listing.googleMapsUrl ?? ''),
    venuePin: listing.venuePin ?? null,
    meetingPoint: isVenueTbd ? '' : (listing.meetingPoint ?? ''),
    meetingNote: listing.meetingNote ?? '',
    saveLocationAsStudioDefault: false,
    steps: listing.about.steps.map((s) => ({ ...s })),
    included: [...listing.about.included],
    goodToKnow: [...listing.about.goodToKnow],
    durationHours: listing.durationHours,
    maxGroupSize: listing.maxGroupSize,
    sessionTimes: extractEditableSessionTimes(listing),
    scheduleConfig: normalizeScheduleConfigForEditor(listing.scheduleConfig),
    pricingMode: hasPackages ? 'packages' : 'single',
    priceStr: String(listing.price),
    pricingOptions: hasPackages
      ? existingOptions.map((opt) =>
          createEmptyPricingOptionDraft({
            id: opt.id,
            name: opt.name,
            priceStr: String(opt.price),
            seatsPerUnit: opt.seatsPerUnit,
            description: opt.description ?? '',
          }),
        )
      : [],
    cancellationPolicy: resolveInitialCancellationPolicy(listing),
    promptPayQr: listing.promptPayQr ? { ...listing.promptPayQr } : null,
    videoUrl: listing.video ? listingVideoPageUrl(listing.video) : '',
    video: listing.video ? { ...listing.video } : null,
    hostName: studio?.name?.trim() || listing.hostName || '',
    hostBio: studio?.bio?.trim() || listing.hostBio || '',
    hostIds,
    onlineProfiles: parseStudioOnlineProfiles(studio),
    venueFlexible: isVenueTbd,
    datesFlexible: false,
    pricingStyle: isPrivateGroupPackage ? 'private_group' : 'per_guest',
    earlyBirdPercentStr: earlyBirdMatch ? earlyBirdMatch[1] : '',
    duoPriceStr: duoOption ? String(duoOption.price) : '',
    includedItems,
  };
}

export function buildWizardSubmissionInput(
  values: ListingWizardValues,
  targetStatus: ListingStatus,
  studio?: StudioLocationSource | null,
): Omit<HostListingInput, 'ownerId'> {
  const categories = normalizeListingCategories(values.categories);
  const customCategories = parseCustomCategories(values.customCategoriesText);
  const { category, customCategoryLabel } = syncPrimaryCategory(
    categories,
    customCategories,
  );
  const description = values.description.trim();
  const tagline = deriveTaglineFromDescription(description);
  const pricingSummary = deriveWizardPricingSummary(values);
  const roundedPrice = pricingSummary.basePrice;
  const location = resolveEffectiveListingLocation(
    {
      useStudioLocation: values.useStudioLocation,
      googleMapsUrl: values.googleMapsUrl,
      meetingPoint: values.meetingPoint,
      meetingNote: values.meetingNote,
    },
    studio,
  );
  const youthNote = formatYouthNote(
    values.youthAllowed,
    values.youthMinAgeStr,
    values.youthMaxAgeStr,
  );

  const formattedIncludedItems = (values.includedItems ?? [])
    .map(formatIncludedItem)
    .filter(Boolean);
  const resolvedIncluded =
    formattedIncludedItems.length > 0
      ? formattedIncludedItems
      : values.included.map((i) => i.trim()).filter(Boolean);

  const cleanHighlights = values.highlights
    .map((h) => h.trim())
    .filter(Boolean);

  let resolvedPricingOptions: PricingOption[] =
    values.pricingMode === 'packages' ? pricingSummary.validOptions : [];
  if (values.pricingMode === 'single') {
    if (values.pricingStyle === 'private_group') {
      resolvedPricingOptions = [
        {
          id: 'private-group',
          name: 'Private group',
          price: roundedPrice,
          seatsPerUnit: Math.min(
            MAX_OPTION_SEATS,
            Math.max(MIN_OPTION_SEATS, values.maxGroupSize),
          ),
        },
      ];
    } else if (values.duoPriceStr?.trim()) {
      const duoInfo = derivePriceInfo(values.duoPriceStr);
      if (duoInfo.isPriceValid) {
        resolvedPricingOptions = [
          {
            id: 'duo',
            name: 'Duo (2 guests)',
            price: Math.max(0, Math.round(duoInfo.parsedPrice)),
            seatsPerUnit: 2,
          },
        ];
      }
    }
  }

  const goodToKnow = values.goodToKnow
    .map((g) => g.trim())
    .filter((g) => Boolean(g) && !EARLY_BIRD_LINE_RE.test(g));
  const ebRaw = values.earlyBirdPercentStr?.trim() ?? '';
  if (ebRaw) {
    const pct = Number(ebRaw);
    if (Number.isInteger(pct) && pct >= 1 && pct <= 99) {
      goodToKnow.push(`Early bird: ${pct}% off`);
    }
  }

  return {
    title: values.title.trim(),
    tagline,
    category,
    categories,
    customCategoryLabel,
    customCategories,
    neighborhood: location.neighborhood,
    meetingPoint: values.venueFlexible
      ? VENUE_TBD_LABEL
      : location.meetingPoint,
    meetingNote: location.meetingNote || undefined,
    googleMapsUrl: location.googleMapsUrl,
    venuePin: values.venueFlexible ? null : (values.venuePin ?? null),
    highlights: cleanHighlights,
    hostIds: (values.hostIds ?? []).map((id) => id.trim()).filter(Boolean),
    level: values.level.trim() || 'All levels',
    price: roundedPrice,
    pricingOptions: resolvedPricingOptions,
    youthAllowed: values.youthAllowed,
    youthPrice: roundedPrice,
    youthNote,
    durationHours: values.durationHours,
    maxGroupSize: values.maxGroupSize,
    cancellationPolicy: values.cancellationPolicy,
    images: values.images.slice(0, 8),
    video: values.videoUrl?.trim() ? (values.video ?? null) : null,
    about: {
      intro: description,
      steps: values.steps.filter(
        (s) => s.title.trim().length > 0 || s.description.trim().length > 0,
      ),
      included: resolvedIncluded,
      ...(values.takeHome.trim() ? { takeHome: values.takeHome.trim() } : {}),
      goodToKnow,
    },
    promptPayQr:
      pricingSummary.isPaidListing && values.promptPayQr?.qrImageUrl?.trim()
        ? values.promptPayQr
        : null,
    status: targetStatus,
    slots:
      values.datesFlexible && targetStatus === 'paused'
        ? {}
        : values.sessionTimes,
    scheduleConfig: sanitizeScheduleConfigForSave(
      values.scheduleConfig,
      values.maxGroupSize,
    ),
  };
}
