import { createContext, useContext, useMemo, type Context } from 'react';
import type { StudioRow } from '../lib/supabase';
import type { NormalizedStudioProfileInput } from '../utils/studioProfile';
import type {
  AnalyticsConsent,
  Booking,
  UserProfile,
  Listing,
  PromptPayQrConfig,
  CreateBookingInput,
  CreateHostListingInput,
  AddWalkInGuestInput,
  SignUpOnboardingInput,
  HostOnboardingInput,
  SubmitStudioVerificationInput,
} from '../types';

// Actions keep a stable identity so action-only consumers skip state changes
export interface AppActions {
  refreshPublicListings: () => Promise<void>;
  ensurePublicListings: () => void;
  ensureSavedListings: () => void;
  toggleSave: (slug: string) => boolean;
  createBooking: (data: CreateBookingInput) => Booking;
  cancelBooking: (id: string) => void;
  checkInBooking: (id: string) => void;
  createHostListing: (input: CreateHostListingInput) => Listing;
  updateHostListing: (
    slug: string,
    input: CreateHostListingInput,
  ) => Listing | undefined;
  toggleHostListingStatus: (slug: string) => void;
  deleteHostListing: (slug: string) => void;
  addWalkInGuest: (input: AddWalkInGuestInput) => Booking;
  setHostPromptPayQr: (config: PromptPayQrConfig | null) => void;
  updateProfile: (patch: Partial<UserProfile>) => void;
  updateStudioProfile: (
    input: NormalizedStudioProfileInput,
  ) => Promise<{ studio: StudioRow | null; error: string | null }>;
  completeSignUpOnboarding: (input: SignUpOnboardingInput) => void;
  completeHostOnboarding: (input: HostOnboardingInput) => void;
  submitStudioVerification: (input: SubmitStudioVerificationInput) => {
    error: string | null;
  };
  loginUser: (contact?: string) => void;
  signOut: () => void;
  setAnalyticsChoice: (accepted: boolean) => void;
  showToast: (msg: string) => void;
  clearToast: () => void;
}

export interface SavedSlice {
  savedSlugs: string[];
  isSaved: (slug: string) => boolean;
}

export interface BookingsSlice {
  bookings: Booking[];
  getBookingById: (id: string | undefined) => Booking | undefined;
  getBookingsForListing: (slug: string) => Booking[];
}

export interface ProfileSlice {
  profile: UserProfile;
  analyticsConsent: AnalyticsConsent | null;
}

export interface HostSlice {
  hostListings: Listing[];
  publishedHostListings: Listing[];
  hostPromptPayQr: PromptPayQrConfig | null;
}

export interface ListingsSlice {
  allListings: Listing[];
  listingsLoading: boolean;
  listingsLoaded: boolean;
  listingsError: string | null;
  // May return a cardOnly Listing: fetch by slug when detail fields are needed
  getListing: (slug: string | undefined) => Listing | undefined;
}

export type AppStoreContextValue = AppActions &
  SavedSlice &
  BookingsSlice &
  ProfileSlice &
  HostSlice &
  ListingsSlice;

export const AppActionsContext = createContext<AppActions | null>(null);
export const SavedContext = createContext<SavedSlice | null>(null);
export const BookingsContext = createContext<BookingsSlice | null>(null);
export const ProfileContext = createContext<ProfileSlice | null>(null);
export const HostContext = createContext<HostSlice | null>(null);
export const ListingsContext = createContext<ListingsSlice | null>(null);

function useRequired<T>(ctx: Context<T | null>): T {
  const value = useContext(ctx);
  if (!value) {
    throw new Error('Store hooks must be used within an AppStoreProvider');
  }
  return value;
}

export const useAppActions = () => useRequired(AppActionsContext);
export const useSavedSlice = () => useRequired(SavedContext);
export const useBookingsSlice = () => useRequired(BookingsContext);
export const useProfileSlice = () => useRequired(ProfileContext);
export const useHostSlice = () => useRequired(HostContext);
export const useListingsSlice = () => useRequired(ListingsContext);

// Re-renders on any store change; prefer the slice hooks in always-mounted components
export function useAppStore(): AppStoreContextValue {
  const actions = useAppActions();
  const saved = useSavedSlice();
  const bookings = useBookingsSlice();
  const profile = useProfileSlice();
  const host = useHostSlice();
  const listings = useListingsSlice();
  return useMemo(
    () => ({
      ...actions,
      ...saved,
      ...bookings,
      ...profile,
      ...host,
      ...listings,
    }),
    [actions, saved, bookings, profile, host, listings],
  );
}
