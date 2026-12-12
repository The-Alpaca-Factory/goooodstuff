import { ALL_CATEGORIES } from '../data/listings';
import type { StudioRow, StudioVerificationStatus } from '../lib/supabase';
import type { ListingCategory, UserProfile } from '../types';
import { parseCustomCategories } from './personalization';

export interface StudioProfileFormValues {
  name: string;
  bio: string;
  primaryNeighborhood: string;
  defaultMeetingPoint: string;
  defaultGoogleMapsUrl: string;
  defaultMeetingNote: string;
  hostContact: string;
  teachingCategories: ListingCategory[];
  customCategoriesText: string;
}

export interface NormalizedStudioProfileInput {
  name: string;
  bio: string;
  primaryNeighborhood: string;
  defaultMeetingPoint: string;
  defaultGoogleMapsUrl: string | null;
  defaultMeetingNote: string;
  hostContact: string | null;
  teachingCategories: ListingCategory[];
  customCategories: string[];
}

export interface StudioProfileFormErrors {
  name?: string;
  primaryNeighborhood?: string;
  defaultGoogleMapsUrl?: string;
}

export interface StudioVerificationNotice {
  title: string;
  description: string;
  showVerifyLink: boolean;
  ctaLabel?: string;
}

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

// Matches studios_default_google_maps_url_safe: strictly https:// with a domain and no whitespace
export function getSafeGoogleMapsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.trim();
    if (!host || !host.includes('.')) return null;
    return trimmed;
  } catch {
    return null;
  }
}

function normalizeCategoryList(
  raw: readonly string[] | undefined,
): ListingCategory[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ListingCategory>();
  const result: ListingCategory[] = [];
  for (const item of raw) {
    if (!VALID_CATEGORIES.has(item)) continue;
    const category = item as ListingCategory;
    if (seen.has(category)) continue;
    seen.add(category);
    result.push(category);
  }
  return result;
}

export function buildInitialStudioProfileForm(
  profile: UserProfile,
  studio?: StudioRow | null,
): StudioProfileFormValues {
  const name = studio?.name?.trim() || profile.studioName?.trim() || '';
  const bio = studio?.bio?.trim() || profile.hostBio?.trim() || '';
  const primaryNeighborhood =
    studio?.primary_neighborhood?.trim() ||
    profile.savedAreas?.[0]?.trim() ||
    'Ari';
  const defaultMeetingPoint = studio
    ? (studio.default_meeting_point?.trim() ?? '')
    : (profile.defaultMeetingPoint?.trim() ?? '');
  const defaultGoogleMapsUrl = studio
    ? (studio.default_google_maps_url?.trim() ?? '')
    : (profile.defaultGoogleMapsUrl?.trim() ?? '');
  const defaultMeetingNote = studio
    ? (studio.default_meeting_note?.trim() ?? '')
    : (profile.defaultMeetingNote?.trim() ?? '');
  const hostContact = studio
    ? (studio.host_contact?.trim() ?? '')
    : (profile.hostContact?.trim() ?? '');
  const teachingCategories = normalizeCategoryList(
    studio ? studio.teaching_categories : profile.interests,
  );
  const customCategories = studio
    ? (studio.custom_categories ?? [])
    : (profile.customCategories ?? []);

  return {
    name,
    bio,
    primaryNeighborhood,
    defaultMeetingPoint,
    defaultGoogleMapsUrl,
    defaultMeetingNote,
    hostContact,
    teachingCategories,
    customCategoriesText: customCategories.join(', '),
  };
}

export function validateStudioProfileForm(
  values: StudioProfileFormValues,
): StudioProfileFormErrors {
  const errors: StudioProfileFormErrors = {};
  if (!values.name.trim()) {
    errors.name = 'Studio name is required.';
  }
  if (!values.primaryNeighborhood.trim()) {
    errors.primaryNeighborhood = 'Select or enter your Studio neighborhood.';
  }
  if (
    values.defaultGoogleMapsUrl.trim() &&
    !getSafeGoogleMapsUrl(values.defaultGoogleMapsUrl)
  ) {
    errors.defaultGoogleMapsUrl =
      'Enter a valid https:// Google Maps link (e.g. https://maps.app.goo.gl/...).';
  }
  return errors;
}

export function normalizeStudioProfileInput(
  values: StudioProfileFormValues,
): NormalizedStudioProfileInput {
  return {
    name: values.name.trim(),
    bio: values.bio.trim(),
    primaryNeighborhood: values.primaryNeighborhood.trim() || 'Ari',
    defaultMeetingPoint: values.defaultMeetingPoint.trim(),
    defaultGoogleMapsUrl: getSafeGoogleMapsUrl(values.defaultGoogleMapsUrl),
    defaultMeetingNote: values.defaultMeetingNote.trim(),
    hostContact: values.hostContact.trim() || null,
    teachingCategories: normalizeCategoryList(values.teachingCategories),
    customCategories: parseCustomCategories(values.customCategoriesText),
  };
}

export function applyStudioProfileUpdateToUserProfile(
  prev: UserProfile,
  input: NormalizedStudioProfileInput,
): UserProfile {
  const cleanName =
    input.name.trim() || prev.studioName || `${prev.name}'s Studio`;
  const cleanBio = input.bio.trim();
  const cleanNeighborhood = input.primaryNeighborhood.trim() || 'Ari';
  const cleanMeetingPoint = input.defaultMeetingPoint.trim();
  const cleanGoogleMapsUrl = getSafeGoogleMapsUrl(input.defaultGoogleMapsUrl);
  const cleanMeetingNote = input.defaultMeetingNote.trim();
  const cleanHostContact = input.hostContact?.trim() || undefined;
  const cleanCategories = normalizeCategoryList(input.teachingCategories);
  const cleanCustom = parseCustomCategories(input.customCategories.join(','));

  return {
    ...prev,
    role: 'host',
    studioName: cleanName,
    hostBio: cleanBio || undefined,
    defaultMeetingPoint: cleanMeetingPoint || undefined,
    defaultGoogleMapsUrl: cleanGoogleMapsUrl ?? undefined,
    defaultMeetingNote: cleanMeetingNote || undefined,
    hostContact: cleanHostContact,
    tagline: `${cleanName} · Bangkok host`,
    interests: cleanCategories,
    customCategories: cleanCustom.length > 0 ? cleanCustom : undefined,
    savedAreas: [cleanNeighborhood],
    // Preserve existing verification status (e.g., 'approved') across profile edits
    studioVerificationStatus: prev.studioVerificationStatus ?? 'unverified',
  };
}

export function hasHostStudioProfile(
  isSupabaseConfigured: boolean,
  profile: UserProfile,
  studio?: StudioRow | null,
): boolean {
  if (isSupabaseConfigured) {
    return Boolean(studio);
  }
  return profile.role === 'host' || Boolean(profile.studioName?.trim());
}

export function getStudioVerificationNotice(
  status: StudioVerificationStatus,
  rejectionNote?: string | null,
): StudioVerificationNotice {
  if (status === 'approved') {
    return {
      title: 'Verified Studio',
      description:
        'You can publish both free and paid workshops. Editing your Studio Profile keeps your Verified status.',
      showVerifyLink: false,
    };
  }
  if (status === 'pending') {
    return {
      title: 'Verification in review',
      description:
        'Our team is reviewing your Studio. You can publish free workshops now while we check your details.',
      showVerifyLink: true,
      ctaLabel: 'View verification status',
    };
  }
  if (status === 'rejected') {
    return {
      title: 'Verification needs updates',
      description:
        rejectionNote?.trim() ||
        'Update your Studio details and submit verification again when you want to publish paid workshops.',
      showVerifyLink: true,
      ctaLabel: 'Resubmit verification',
    };
  }
  return {
    title: 'Unverified Studio',
    description:
      'You can publish free (฿0) workshops right away. Verify once when you are ready to host paid workshops.',
    showVerifyLink: true,
    ctaLabel: 'Verify Studio',
  };
}
