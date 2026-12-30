import { ALL_CATEGORIES } from '../../shared/data/listings';
import type { StudioRow, StudioVerificationStatus } from '../lib/supabase';
import type {
  ListingCategory,
  StudioHostMember,
  UserProfile,
} from '../../shared/types';
import { parseCustomCategories } from './personalization';
import { derivePrimaryAreaFromAddress } from './studioAddress';
import { getSafeGoogleMapsUrl } from '../../shared/utils/url';

export { getSafeGoogleMapsUrl };

export const STUDIO_BIO_MAX_LENGTH = 300;
export const HOST_BIO_MAX_LENGTH = 300;

export const STUDIO_CATEGORY_OPTIONS: ListingCategory[] = [
  'Craft',
  'Food',
  'Wellness',
  'Outdoor',
  'Culture',
  'Social',
  'Kids',
];

export interface StudioProfileFormValues {
  photoUrl: string;
  name: string;
  bio: string;
  address: string;
  primaryNeighborhood: string;
  lineOfficialAccount: string;
  socialLinks: string[];
  teachingCategories: ListingCategory[];
  hosts: StudioHostMember[];
}

export interface NormalizedStudioProfileInput {
  photoUrl: string | null;
  name: string;
  bio: string;
  address: string;
  primaryNeighborhood: string;
  lineOfficialAccount: string | null;
  socialLinks: string[];
  teachingCategories: ListingCategory[];
  hosts: StudioHostMember[];
  // Optional legacy fields retained for backward compatibility with older callers
  defaultMeetingPoint?: string;
  defaultGoogleMapsUrl?: string | null;
  defaultMeetingNote?: string;
  hostContact?: string | null;
  customCategories?: string[];
}

export interface StudioProfileFormErrors {
  name?: string;
  bio?: string;
  socialLinks?: string;
  hosts?: string;
}

export interface StudioVerificationNotice {
  title: string;
  description: string;
  showVerifyLink: boolean;
  ctaLabel?: string;
}

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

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

export function isValidSocialUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export function parseStudioHosts(raw: unknown): StudioHostMember[] {
  if (!Array.isArray(raw)) return [];
  const parsed: StudioHostMember[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const isOwner =
      typeof record.isOwner === 'boolean' ? record.isOwner : i === 0;
    const rawId = typeof record.id === 'string' ? record.id.trim() : '';
    const id = rawId || (isOwner ? 'owner' : `host-${i}`);
    const name = typeof record.name === 'string' ? record.name.trim() : '';
    const bio = typeof record.bio === 'string' ? record.bio.trim() : '';
    const photoUrl =
      typeof record.photoUrl === 'string' ? record.photoUrl.trim() : '';
    parsed.push({
      id,
      name,
      bio,
      photoUrl,
      isOwner,
    });
  }
  if (parsed.length > 0 && !parsed.some((host) => host.isOwner)) {
    parsed[0] = { ...parsed[0], isOwner: true };
  }
  return parsed;
}

export function normalizeStudioHosts(
  hosts: readonly StudioHostMember[],
): StudioHostMember[] {
  const result: StudioHostMember[] = [];
  for (let i = 0; i < hosts.length; i += 1) {
    const host = hosts[i];
    const name = host.name.trim();
    const bio = host.bio.trim();
    const photoUrl = host.photoUrl?.trim() ?? '';
    const isOwner = Boolean(host.isOwner);
    if (!isOwner && !name && !bio && !photoUrl) continue;
    const id = host.id.trim() || (isOwner ? 'owner' : `host-${i}`);
    result.push({
      id,
      name,
      bio,
      ...(photoUrl ? { photoUrl } : {}),
      ...(isOwner ? { isOwner: true } : {}),
    });
  }
  return result;
}

function normalizeSocialLinks(raw: readonly string[] | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function isStudioProfileComplete(
  studio: StudioRow | null | undefined,
): boolean {
  return Boolean(
    studio &&
    studio.name?.trim() &&
    studio.bio?.trim() &&
    (studio.teaching_categories?.length ?? 0) > 0,
  );
}

export function buildInitialStudioProfileForm(
  studio: StudioRow | null | undefined,
  fallbackOwnerName?: string,
): StudioProfileFormValues {
  const photoUrl = studio?.photo_url?.trim() ?? '';
  const name = studio?.name?.trim() ?? '';
  const bio = studio?.bio?.trim() ?? '';
  const address = studio?.default_meeting_point?.trim() ?? '';
  const primaryNeighborhood = studio?.primary_neighborhood?.trim() || 'Bangkok';
  const lineOfficialAccount = studio?.host_contact?.trim() ?? '';
  const parsedSocialLinks = normalizeSocialLinks(studio?.social_links);
  const socialLinks = parsedSocialLinks.length > 0 ? parsedSocialLinks : [''];
  const teachingCategories = normalizeCategoryList(studio?.teaching_categories);
  const parsedHosts = parseStudioHosts(studio?.hosts);
  const hosts =
    parsedHosts.length > 0
      ? parsedHosts
      : [
          {
            id: 'owner',
            name: fallbackOwnerName?.trim() ?? '',
            bio: '',
            photoUrl: '',
            isOwner: true,
          },
        ];

  return {
    photoUrl,
    name,
    bio,
    address,
    primaryNeighborhood,
    lineOfficialAccount,
    socialLinks,
    teachingCategories,
    hosts,
  };
}

export function validateStudioProfileForm(
  values: StudioProfileFormValues,
): StudioProfileFormErrors {
  const errors: StudioProfileFormErrors = {};
  if (!values.name.trim()) {
    errors.name = 'Studio name is required.';
  }
  if (values.bio.length > STUDIO_BIO_MAX_LENGTH) {
    errors.bio = 'Studio bio must be 300 characters or fewer.';
  }
  if (
    values.socialLinks.some(
      (link) => link.trim() !== '' && !isValidSocialUrl(link),
    )
  ) {
    errors.socialLinks =
      'Enter a valid website or social link starting with https:// or http://.';
  }
  if (values.hosts.some((host) => host.bio.length > HOST_BIO_MAX_LENGTH)) {
    errors.hosts = 'Host bio must be 300 characters or fewer.';
  }
  return errors;
}

export function normalizeStudioProfileInput(
  values: StudioProfileFormValues,
): NormalizedStudioProfileInput {
  const cleanAddress = values.address.trim();
  const matchedFromAddress = cleanAddress
    ? derivePrimaryAreaFromAddress({
        line1: cleanAddress,
        city: '',
        postalCode: '',
      })
    : '';
  const primaryNeighborhood =
    matchedFromAddress && matchedFromAddress !== 'Bangkok'
      ? matchedFromAddress
      : values.primaryNeighborhood.trim() || 'Bangkok';

  return {
    photoUrl: values.photoUrl.trim() || null,
    name: values.name.trim(),
    bio: values.bio.trim(),
    address: cleanAddress,
    primaryNeighborhood,
    lineOfficialAccount: values.lineOfficialAccount.trim() || null,
    socialLinks: normalizeSocialLinks(values.socialLinks),
    teachingCategories: normalizeCategoryList(values.teachingCategories),
    hosts: normalizeStudioHosts(values.hosts),
  };
}

export function applyStudioProfileUpdateToUserProfile(
  prev: UserProfile,
  input: NormalizedStudioProfileInput,
): UserProfile {
  const cleanName =
    input.name.trim() || prev.studioName || `${prev.name}'s Studio`;
  const cleanBio = input.bio.trim();
  const cleanNeighborhood = input.primaryNeighborhood.trim() || 'Bangkok';
  const cleanMeetingPoint = (
    input.address ??
    input.defaultMeetingPoint ??
    ''
  ).trim();
  const cleanGoogleMapsUrl =
    input.defaultGoogleMapsUrl !== undefined
      ? getSafeGoogleMapsUrl(input.defaultGoogleMapsUrl)
      : prev.defaultGoogleMapsUrl;
  const cleanMeetingNote =
    input.defaultMeetingNote !== undefined
      ? input.defaultMeetingNote.trim()
      : (prev.defaultMeetingNote ?? '');
  const rawContact =
    input.lineOfficialAccount !== undefined
      ? input.lineOfficialAccount
      : input.hostContact;
  const cleanHostContact = rawContact?.trim() || undefined;
  const cleanCategories = normalizeCategoryList(input.teachingCategories);
  const cleanCustom =
    input.customCategories !== undefined
      ? parseCustomCategories(input.customCategories.join(','))
      : prev.customCategories;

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
    customCategories:
      cleanCustom && cleanCustom.length > 0 ? cleanCustom : undefined,
    savedAreas: [cleanNeighborhood],
    // Preserve existing verification status (e.g., 'approved') across profile edits
    studioVerificationStatus: prev.studioVerificationStatus ?? 'unverified',
  };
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
