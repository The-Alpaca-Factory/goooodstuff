import { createContext, useContext } from 'react';
import type { StudioRow } from '../lib/supabase';
import type { NormalizedStudioProfileInput } from '../utils/studioProfile';
import type {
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

export interface AppStoreContextValue {
  bookings: Booking[];
  savedSlugs: string[];
  profile: UserProfile;
  hostListings: Listing[];
  publishedHostListings: Listing[];
  allListings: Listing[];
  listingsLoading: boolean;
  listingsError: string | null;
  refreshPublicListings: () => Promise<void>;
  hostPromptPayQr: PromptPayQrConfig | null;
  // May return a cardOnly Listing: fetch by slug when detail fields are needed
  getListing: (slug: string | undefined) => Listing | undefined;
  toggleSave: (slug: string) => boolean;
  isSaved: (slug: string) => boolean;
  createBooking: (data: CreateBookingInput) => Booking;
  cancelBooking: (id: string) => void;
  checkInBooking: (id: string) => void;
  getBookingById: (id: string | undefined) => Booking | undefined;
  getBookingsForListing: (slug: string) => Booking[];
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
  showToast: (msg: string) => void;
  clearToast: () => void;
}
export const AppStoreContext = createContext<AppStoreContextValue | null>(null);
export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error('useAppStore must be used within an AppStoreProvider');
  }
  return ctx;
}
