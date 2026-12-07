import type {
  Booking,
  UserProfile,
  Listing,
  PromptPayQrConfig,
  UserRole,
} from '../types';
import { sanitizeBooking, sanitizeHostWorkshop, sanitizeList } from './savedItems';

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
export const STORAGE_KEY = 'goooodstuff_poc_v1';
export interface PersistedState {
  bookings: Booking[];
  savedSlugs: string[];
  profile: UserProfile;
  hostWorkshops: Listing[];
  hostPromptPayQr: PromptPayQrConfig | null;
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
};
export function sanitizePromptPayQr(
  raw: unknown
): PromptPayQrConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Partial<PromptPayQrConfig>;
  const qrImageUrl =
    typeof candidate.qrImageUrl === 'string' ? candidate.qrImageUrl.trim() : '';
  if (!qrImageUrl) return undefined;
  const accountName =
    typeof candidate.accountName === 'string' && candidate.accountName.trim()
      ? candidate.accountName.trim()
      : undefined;
  const promptPayId =
    typeof candidate.promptPayId === 'string' && candidate.promptPayId.trim()
      ? candidate.promptPayId.trim()
      : undefined;
  return {
    qrImageUrl,
    ...(accountName ? { accountName } : {}),
    ...(promptPayId ? { promptPayId } : {}),
  };
}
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
    const hostBio =
      typeof rawProfile.hostBio === 'string' && rawProfile.hostBio.trim()
        ? rawProfile.hostBio.trim()
        : undefined;
    const customCategories = sanitizeCustomCategories(
      rawProfile.customCategories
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
        ...(hostBio ? { hostBio } : { hostBio: undefined }),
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
    };
  } catch {
    return DEFAULT_STATE;
  }
}
