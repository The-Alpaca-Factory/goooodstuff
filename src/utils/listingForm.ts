import {
  ALL_CATEGORIES,
  DISCOVER_DATES,
  PRESET_COVER_PHOTOS,
} from '../data/listings';
import type { StudioRow } from '../lib/supabase';
import { LISTING_VIDEO_ERROR, listingVideoPageUrl } from './listingVideo';
import { findPresetNeighborhood } from './neighborhoods';
import type {
  CancellationPolicy,
  Listing,
  ListingAboutStep,
  ListingCategory,
  ListingImage,
  ListingStatus,
  ListingVideo,
  PromptPayQrConfig,
  StudioVerificationStatus,
  UserProfile,
} from '../types';

export const SKILL_LEVELS = [
  'Beginner friendly',
  'All levels',
  'Intermediate',
] as const;

export const DURATION_OPTIONS = [
  { hours: 1, label: '1 hr' },
  { hours: 1.5, label: '1.5 hrs' },
  { hours: 2, label: '2 hrs' },
  { hours: 3, label: '3 hrs' },
  { hours: 4, label: '4 hrs' },
];

export const CANCELLATION_OPTIONS: Array<{
  value: CancellationPolicy;
  label: string;
  helper: string;
}> = [
  {
    value: 'free_24h',
    label: '24h Free Cancellation',
    helper: 'Guests can self-cancel up to 24 hours before session start.',
  },
  {
    value: 'non_refundable',
    label: 'Non-refundable',
    helper: 'Bookings are final once confirmed — no self-cancellation refunds.',
  },
];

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

export function buildDefaultSessionTimes(): Record<string, string[]> {
  const firstDate =
    DISCOVER_DATES[1]?.iso ?? DISCOVER_DATES[0]?.iso ?? '2026-12-07';
  const secondDate =
    DISCOVER_DATES[3]?.iso ?? DISCOVER_DATES[2]?.iso ?? firstDate;
  if (secondDate === firstDate) {
    return { [firstDate]: ['10:00', '14:00'] };
  }
  return {
    [firstDate]: ['14:00'],
    [secondDate]: ['10:00'],
  };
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

export function getMaxBookedSeats(sessions: Listing['sessions']): number {
  let max = 0;
  for (const s of sessions ?? []) {
    if (s.status === 'cancelled') continue;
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
    sessionTimes: buildDefaultSessionTimes(),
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
