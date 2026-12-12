import type {
  AnalyticsConsent,
  Booking,
  UserProfile,
  Listing,
  PromptPayQrConfig,
  StudioAddress,
  StudioVerificationStatus,
  UserRole,
} from '../types';
import { sanitizeAnalyticsConsent } from '../utils/analyticsConsent';
import { getSafeGoogleMapsUrl } from '../utils/studioProfile';
import { isSafeQrImageUrl } from '../utils/url';
import {
  sanitizeBooking,
  sanitizeHostWorkshop,
  sanitizeList,
  sanitizePromptPayQr,
} from './savedItems';

export { sanitizePromptPayQr };

export function sanitizeCustomCategories(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned.length > 0 ? cleaned : undefined;
}
function sanitizeStudioAddress(raw: unknown): StudioAddress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const line1 = typeof obj.line1 === 'string' ? obj.line1.trim() : '';
  const line2 = typeof obj.line2 === 'string' ? obj.line2.trim() : '';
  const city = typeof obj.city === 'string' ? obj.city.trim() : '';
  const postalCode =
    typeof obj.postalCode === 'string' ? obj.postalCode.trim() : '';
  if (!line1 && !city && !postalCode) return undefined;
  return {
    line1,
    ...(line2 ? { line2 } : {}),
    city,
    postalCode,
  };
}

const VALID_VERIFICATION_STATUSES = new Set<StudioVerificationStatus>([
  'unverified',
  'pending',
  'approved',
  'rejected',
]);

function sanitizeStudioVerificationStatus(
  raw: unknown,
): StudioVerificationStatus | undefined {
  return typeof raw === 'string' &&
    VALID_VERIFICATION_STATUSES.has(raw as StudioVerificationStatus)
    ? (raw as StudioVerificationStatus)
    : undefined;
}

function sanitizeOptionalNote(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed || null;
}

function sanitizeOptionalTrimmedString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed || undefined;
}

export const STORAGE_KEY = 'goooodstuff_poc_v1';
export interface PersistedState {
  bookings: Booking[];
  savedSlugs: string[];
  profile: UserProfile;
  hostWorkshops: Listing[];
  hostPromptPayQr: PromptPayQrConfig | null;
  analyticsConsent: AnalyticsConsent | null;
}
export const DEFAULT_PROFILE: UserProfile = {
  name: 'Panisara',
  tagline: 'Bangkok · Curious explorer',
  email: 'panisara@example.com',
  phone: '+66 81 234 5678',
  role: 'guest',
  isAuthenticated: false,
  interests: ['Craft', 'Food', 'Wellness'],
  savedAreas: ['Ari', 'Phrom Phong', 'Thonglor'],
  onboardingCompleted: false,
};
export const DEFAULT_STATE: PersistedState = {
  bookings: [],
  savedSlugs: [],
  profile: DEFAULT_PROFILE,
  hostWorkshops: [],
  hostPromptPayQr: null,
  analyticsConsent: null,
};
export function loadInitialState(): PersistedState {
  if (typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const rawProfile =
      parsed.profile && typeof parsed.profile === 'object'
        ? (parsed.profile as Partial<UserProfile>)
        : {};
    // Saved v1 profiles can hold the old 'explorer' role
    const role: UserRole = rawProfile.role === 'host' ? 'host' : 'guest';
    const contact =
      typeof rawProfile.contact === 'string' && rawProfile.contact.trim()
        ? rawProfile.contact.trim()
        : undefined;
    const studioName =
      typeof rawProfile.studioName === 'string' && rawProfile.studioName.trim()
        ? rawProfile.studioName.trim()
        : undefined;
    const studioAddress = sanitizeStudioAddress(rawProfile.studioAddress);
    const hostBio = sanitizeOptionalTrimmedString(rawProfile.hostBio);
    const defaultMeetingPoint = sanitizeOptionalTrimmedString(
      rawProfile.defaultMeetingPoint,
    );
    const defaultMeetingNote = sanitizeOptionalTrimmedString(
      rawProfile.defaultMeetingNote,
    );
    const defaultGoogleMapsUrl =
      getSafeGoogleMapsUrl(rawProfile.defaultGoogleMapsUrl) ?? undefined;
    const rawDefaultPromptPayQr = sanitizePromptPayQr(
      rawProfile.defaultPromptPayQr,
    );
    const defaultPromptPayQr =
      rawDefaultPromptPayQr &&
      isSafeQrImageUrl(rawDefaultPromptPayQr.qrImageUrl)
        ? rawDefaultPromptPayQr
        : undefined;
    const hostContact = sanitizeOptionalTrimmedString(rawProfile.hostContact);
    const customCategories = sanitizeCustomCategories(
      rawProfile.customCategories,
    );
    const studioVerificationStatus = sanitizeStudioVerificationStatus(
      rawProfile.studioVerificationStatus,
    );
    const studioVerificationLink =
      typeof rawProfile.studioVerificationLink === 'string' &&
      rawProfile.studioVerificationLink.trim()
        ? rawProfile.studioVerificationLink.trim()
        : undefined;
    const studioVerificationNote = sanitizeOptionalNote(
      rawProfile.studioVerificationNote,
    );
    const studioRejectionNote = sanitizeOptionalNote(
      rawProfile.studioRejectionNote,
    );

    return {
      bookings: sanitizeList(parsed.bookings, sanitizeBooking),
      savedSlugs: Array.isArray(parsed.savedSlugs) ? parsed.savedSlugs : [],
      profile: {
        ...DEFAULT_PROFILE,
        ...rawProfile,
        role,
        isAuthenticated: Boolean(rawProfile.isAuthenticated),
        ...(contact ? { contact } : { contact: undefined }),
        ...(studioName ? { studioName } : { studioName: undefined }),
        ...(studioAddress ? { studioAddress } : {}),
        ...(hostBio ? { hostBio } : { hostBio: undefined }),
        ...(defaultMeetingPoint
          ? { defaultMeetingPoint }
          : { defaultMeetingPoint: undefined }),
        ...(defaultMeetingNote
          ? { defaultMeetingNote }
          : { defaultMeetingNote: undefined }),
        ...(defaultGoogleMapsUrl
          ? { defaultGoogleMapsUrl }
          : { defaultGoogleMapsUrl: undefined }),
        ...(defaultPromptPayQr
          ? { defaultPromptPayQr }
          : { defaultPromptPayQr: undefined }),
        ...(hostContact ? { hostContact } : { hostContact: undefined }),
        ...(studioVerificationStatus
          ? { studioVerificationStatus }
          : { studioVerificationStatus: undefined }),
        ...(studioVerificationLink
          ? { studioVerificationLink }
          : { studioVerificationLink: undefined }),
        ...(studioVerificationNote !== undefined
          ? { studioVerificationNote }
          : { studioVerificationNote: undefined }),
        ...(studioRejectionNote !== undefined
          ? { studioRejectionNote }
          : { studioRejectionNote: undefined }),
        interests: Array.isArray(rawProfile.interests)
          ? rawProfile.interests
          : DEFAULT_PROFILE.interests,
        ...(customCategories
          ? { customCategories }
          : { customCategories: undefined }),
        savedAreas: Array.isArray(rawProfile.savedAreas)
          ? rawProfile.savedAreas
          : DEFAULT_PROFILE.savedAreas,
      },
      hostWorkshops: sanitizeList(parsed.hostWorkshops, sanitizeHostWorkshop),
      hostPromptPayQr: sanitizePromptPayQr(parsed.hostPromptPayQr) ?? null,
      analyticsConsent: sanitizeAnalyticsConsent(parsed.analyticsConsent),
    };
  } catch {
    return DEFAULT_STATE;
  }
}
