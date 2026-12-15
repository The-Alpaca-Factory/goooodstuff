import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ALL_CATEGORIES } from '../data/listings';
import { useAuthSession, useAccount } from './auth';
import { setAnalyticsConsent } from '../services/analytics';
import { hasAnalyticsConsent } from '../utils/analyticsConsent';
import type { ListingCategory } from '../types';
import {
  DEFAULT_PROFILE,
  loadInitialState,
  sanitizeCustomCategories,
  STORAGE_KEY,
  type PersistedState,
} from './persistedState';
import type { StoreState } from './storeActionDeps';
import { useToastActions } from './toast';
import {
  AppActionsContext,
  BookingsContext,
  ListingsContext,
  ProfileContext,
  SavedContext,
  type AppActions,
  type BookingsSlice,
  type ListingsSlice,
  type ProfileSlice,
  type SavedSlice,
} from './appStore';
import { usePublicListings } from './usePublicListings';
import { useAnalyticsConsent } from './useAnalyticsConsent';
import { useSavedActions } from './useSavedActions';
import { useProfileActions } from './useProfileActions';
import {
  createSupabaseBookingActions,
  type BookingActions,
} from '../services/bookingActions';

const supabaseBookingActions = createSupabaseBookingActions();

export function AppStoreProvider({
  children,
  bookingActions = supabaseBookingActions,
}: {
  children: ReactNode;
  // Tests inject an in-memory fake; the app uses the Supabase adapter
  bookingActions?: BookingActions;
}) {
  const { authLoading, forcedSignOutCount, user } = useAuthSession();
  const { dbProfile, dbStudio } = useAccount();

  const [state, setState] = useState<StoreState>(() => {
    const initial = loadInitialState();
    // Before the first render, so child effects' first events are not dropped
    setAnalyticsConsent(hasAnalyticsConsent(initial.analyticsConsent));
    return { ...initial, bookings: [] };
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  const { showToast, clearToast } = useToastActions();
  const isFirstPersistRef = useRef(true);

  useEffect(() => {
    if (forcedSignOutCount > 0) {
      showToast("You've been signed out. Please sign in again.");
    }
  }, [forcedSignOutCount, showToast]);

  useEffect(() => {
    if (authLoading) return;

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
            hostContact: undefined,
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
        defaultMeetingPoint:
          dbStudio?.default_meeting_point?.trim() || undefined,
        defaultMeetingNote: dbStudio?.default_meeting_note?.trim() || undefined,
        defaultGoogleMapsUrl:
          dbStudio?.default_google_maps_url?.trim() || undefined,
        hostContact: dbStudio?.host_contact?.trim() || undefined,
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
  }, [authLoading, user, dbProfile, dbStudio]);

  const { savedSlugs, profile: savedProfile, analyticsConsent } = state;
  useEffect(() => {
    try {
      const persisted: PersistedState = {
        savedSlugs,
        profile: savedProfile,
        analyticsConsent,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      if (!isFirstPersistRef.current) {
        showToast('Storage full — try smaller or fewer photos to save changes');
      }
    }
    isFirstPersistRef.current = false;
  }, [savedSlugs, savedProfile, analyticsConsent, showToast]);

  const { setAnalyticsChoice } = useAnalyticsConsent({
    analyticsConsent,
    setState,
    authLoading,
    userId: user?.id,
  });

  const {
    refreshPublicListings,
    refreshLoadedListings,
    ensurePublicListings,
    ensureSavedListings,
    allListings,
    listingsLoading,
    listingsLoaded,
    listingsError,
    getListing,
  } = usePublicListings(savedSlugs);

  const { toggleSave } = useSavedActions(setState);

  const {
    updateProfile,
    updateStudioProfile,
    completeSignUpOnboarding,
    signOut,
  } = useProfileActions({ setState, stateRef });

  const actions = useMemo<AppActions>(
    () => ({
      refreshPublicListings,
      refreshLoadedListings,
      ensurePublicListings,
      ensureSavedListings,
      toggleSave,
      bookingActions,
      updateProfile,
      updateStudioProfile,
      completeSignUpOnboarding,
      signOut,
      setAnalyticsChoice,
      showToast,
      clearToast,
    }),
    [
      refreshPublicListings,
      refreshLoadedListings,
      ensurePublicListings,
      ensureSavedListings,
      toggleSave,
      bookingActions,
      updateProfile,
      updateStudioProfile,
      completeSignUpOnboarding,
      signOut,
      setAnalyticsChoice,
      showToast,
      clearToast,
    ],
  );

  const saved = useMemo<SavedSlice>(
    () => ({
      savedSlugs: state.savedSlugs,
      isSaved: (slug) => state.savedSlugs.includes(slug),
    }),
    [state.savedSlugs],
  );

  const bookings = useMemo<BookingsSlice>(
    () => ({
      bookings: state.bookings,
      getBookingById: (id) =>
        id ? state.bookings.find((b) => b.id === id) : undefined,
    }),
    [state.bookings],
  );

  const profile = useMemo<ProfileSlice>(
    () => ({
      profile: state.profile,
      analyticsConsent: state.analyticsConsent,
    }),
    [state.profile, state.analyticsConsent],
  );

  const listings = useMemo<ListingsSlice>(
    () => ({
      allListings,
      listingsLoading,
      listingsLoaded,
      listingsError,
      getListing,
    }),
    [allListings, listingsLoading, listingsLoaded, listingsError, getListing],
  );

  return (
    <AppActionsContext.Provider value={actions}>
      <SavedContext.Provider value={saved}>
        <BookingsContext.Provider value={bookings}>
          <ProfileContext.Provider value={profile}>
            <ListingsContext.Provider value={listings}>
              {children}
            </ListingsContext.Provider>
          </ProfileContext.Provider>
        </BookingsContext.Provider>
      </SavedContext.Provider>
    </AppActionsContext.Provider>
  );
}
