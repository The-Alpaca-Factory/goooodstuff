import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ALL_CATEGORIES } from '../data/listings';
import { fetchPublishedListings } from '../services/listingsService';
import { useAuth } from './auth';
import type { ListingCategory, Listing } from '../types';
import {
  DEFAULT_PROFILE,
  loadInitialState,
  sanitizeCustomCategories,
  STORAGE_KEY,
  type PersistedState,
} from './persistedState';
import { useToastActions } from './toast';
import { AppStoreContext, type AppStoreContextValue } from './appStore';
import { useBookingActions } from './useBookingActions';
import { useHostListingActions } from './useHostListingActions';
import { useProfileActions } from './useProfileActions';

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const { isSupabaseConfigured, authLoading, user, dbProfile, dbStudio } =
    useAuth();

  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const stateRef = useRef(state);
  stateRef.current = state;

  const [publicListings, setPublicListings] = useState<Listing[]>([]);
  const publicListingsRef = useRef(publicListings);
  publicListingsRef.current = publicListings;
  const [listingsLoading, setListingsLoading] =
    useState<boolean>(isSupabaseConfigured);
  const [listingsError, setListingsError] = useState<string | null>(null);

  const { showToast, clearToast } = useToastActions();
  const isFirstPersistRef = useRef(true);

  const refreshPublicListings = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setPublicListings([]);
      setListingsLoading(false);
      setListingsError(null);
      return;
    }

    setListingsLoading(true);
    setListingsError(null);
    const { listings, error } = await fetchPublishedListings();
    if (error) {
      setListingsError(error);
    } else {
      setPublicListings(listings);
    }
    setListingsLoading(false);
  }, [isSupabaseConfigured]);

  // Public Discover works without login through the anon key
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setListingsLoading(false);
      return;
    }
    void refreshPublicListings();
  }, [isSupabaseConfigured, refreshPublicListings]);

  useEffect(() => {
    if (!isSupabaseConfigured || authLoading) return;

    if (!user) {
      setState((prev) => {
        if (!prev.profile.id) return prev;
        return {
          ...prev,
          profile: {
            ...prev.profile,
            id: undefined,
            isAdmin: false,
            studioId: undefined,
            studioVerificationStatus: undefined,
            studioVerificationLink: undefined,
            studioVerificationNote: undefined,
            studioRejectionNote: undefined,
            isAuthenticated: false,
          },
        };
      });
      return;
    }

    if (!dbProfile) return;

    const validCategories = new Set<string>(ALL_CATEGORIES);
    const hydratedInterests = (dbProfile.interests ?? []).filter(
      (item): item is ListingCategory => validCategories.has(item),
    );
    const hydratedCustom = sanitizeCustomCategories(
      dbProfile.custom_categories,
    );
    const hydratedAreas = Array.isArray(dbProfile.favorite_neighborhoods)
      ? dbProfile.favorite_neighborhoods
      : [];
    const dbContact = dbProfile.contact_phone_or_line?.trim() || undefined;
    const dbEmail = dbProfile.email?.trim() || user.email || '';
    const displayName =
      dbProfile.display_name.trim() ||
      dbEmail.split('@')[0] ||
      DEFAULT_PROFILE.name;

    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        id: user.id,
        name: displayName,
        email: dbEmail || prev.profile.email,
        phone:
          dbContact && /^[+\d]/.test(dbContact)
            ? dbContact
            : prev.profile.phone,
        contact: dbContact ?? (dbEmail || undefined),
        isAdmin: Boolean(dbProfile.is_admin),
        role: dbStudio ? 'host' : 'guest',
        studioId: dbStudio?.id,
        studioName: dbStudio?.name,
        hostBio: dbStudio?.bio || undefined,
        studioVerificationStatus: dbStudio?.verification_status,
        studioVerificationLink: dbStudio?.verification_link ?? undefined,
        studioVerificationNote: dbStudio?.verification_note ?? null,
        studioRejectionNote: dbStudio?.rejection_note ?? null,
        tagline: dbStudio
          ? `${dbStudio.name} · Bangkok host`
          : 'Bangkok · Curious explorer',
        interests: hydratedInterests,
        customCategories: hydratedCustom,
        savedAreas: hydratedAreas,
        isAuthenticated: true,
        onboardingCompleted: Boolean(dbProfile.onboarding_completed),
      },
    }));
  }, [isSupabaseConfigured, authLoading, user, dbProfile, dbStudio]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      if (!isFirstPersistRef.current) {
        showToast('Storage full — try smaller or fewer photos to save changes');
      }
    }
    isFirstPersistRef.current = false;
  }, [state, showToast]);

  const publishedHostListings = useMemo(
    () => state.hostWorkshops.filter((w) => w.status !== 'paused'),
    [state.hostWorkshops],
  );

  // When Supabase is configured, public Discover loads 100% from Postgres (zero hardcoded samples).
  const allListings = useMemo(
    () => (isSupabaseConfigured ? publicListings : publishedHostListings),
    [isSupabaseConfigured, publicListings, publishedHostListings],
  );

  const getListing = useCallback(
    (slug: string | undefined): Listing | undefined => {
      if (!slug) return undefined;
      if (isSupabaseConfigured) {
        return (
          publicListings.find((l) => l.slug === slug) ??
          state.hostWorkshops.find((w) => w.slug === slug)
        );
      }
      return state.hostWorkshops.find((w) => w.slug === slug);
    },
    [isSupabaseConfigured, publicListings, state.hostWorkshops],
  );

  const {
    toggleSave,
    isSaved,
    createBooking,
    cancelBooking,
    checkInBooking,
    getBookingById,
    getBookingsForListing,
  } = useBookingActions({ state, setState, stateRef });

  const {
    createHostListing,
    updateHostListing,
    toggleHostListingStatus,
    deleteHostListing,
    addWalkInGuest,
    setHostPromptPayQr,
  } = useHostListingActions({
    setState,
    stateRef,
    publicListingsRef,
    showToast,
  });

  const {
    updateProfile,
    updateStudioProfile,
    completeSignUpOnboarding,
    completeHostOnboarding,
    submitStudioVerification,
    loginUser,
    signOut,
  } = useProfileActions({ setState, stateRef });

  const value = useMemo<AppStoreContextValue>(
    () => ({
      bookings: state.bookings,
      savedSlugs: state.savedSlugs,
      profile: state.profile,
      hostListings: state.hostWorkshops,
      publishedHostListings,
      allListings,
      listingsLoading,
      listingsError,
      refreshPublicListings,
      hostPromptPayQr: state.hostPromptPayQr,
      getListing,
      toggleSave,
      isSaved,
      createBooking,
      cancelBooking,
      checkInBooking,
      getBookingById,
      getBookingsForListing,
      createHostListing,
      updateHostListing,
      toggleHostListingStatus,
      deleteHostListing,
      addWalkInGuest,
      setHostPromptPayQr,
      updateProfile,
      updateStudioProfile,
      completeSignUpOnboarding,
      completeHostOnboarding,
      submitStudioVerification,
      loginUser,
      signOut,
      showToast,
      clearToast,
    }),
    [
      state.bookings,
      state.savedSlugs,
      state.profile,
      state.hostWorkshops,
      publishedHostListings,
      allListings,
      listingsLoading,
      listingsError,
      refreshPublicListings,
      state.hostPromptPayQr,
      getListing,
      toggleSave,
      isSaved,
      createBooking,
      cancelBooking,
      checkInBooking,
      getBookingById,
      getBookingsForListing,
      createHostListing,
      updateHostListing,
      toggleHostListingStatus,
      deleteHostListing,
      addWalkInGuest,
      setHostPromptPayQr,
      updateProfile,
      updateStudioProfile,
      completeSignUpOnboarding,
      completeHostOnboarding,
      submitStudioVerification,
      loginUser,
      signOut,
      showToast,
      clearToast,
    ],
  );

  return (
    <AppStoreContext.Provider value={value}>
      {children}
    </AppStoreContext.Provider>
  );
}
