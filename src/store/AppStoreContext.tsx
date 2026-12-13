import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ALL_CATEGORIES } from '../data/listings';
import {
  fetchListingsBySlugs,
  fetchPublishedListings,
} from '../services/listingsService';
import {
  readInjectedListings,
  takeEarlyListings,
} from '../services/prefetchedListings';
import { useAuthSession, useAccount } from './auth';
import {
  identify,
  reset as resetAnalytics,
  setAnalyticsConsent,
  track,
  trackPageview,
} from '../services/analytics';
import {
  createAnalyticsConsent,
  hasAnalyticsConsent,
} from '../utils/analyticsConsent';
import type { ListingCategory, Listing } from '../types';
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
  HostContext,
  ListingsContext,
  ProfileContext,
  SavedContext,
  type AppActions,
  type BookingsSlice,
  type HostSlice,
  type ListingsSlice,
  type ProfileSlice,
  type SavedSlice,
} from './appStore';
import { useSavedActions } from './useSavedActions';
import { useHostListingActions } from './useHostListingActions';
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
  const { isSupabaseConfigured, authLoading, forcedSignOutCount, user } =
    useAuthSession();
  const { dbProfile, dbStudio } = useAccount();

  const [state, setState] = useState<StoreState>(() => {
    const initial = loadInitialState();
    // Before the first render, so child effects' first events are not dropped
    setAnalyticsConsent(hasAnalyticsConsent(initial.analyticsConsent));
    return {
      ...initial,
      bookings: [],
      hostWorkshops: [],
      hostPromptPayQr: null,
    };
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  const injectedListings = isSupabaseConfigured ? readInjectedListings() : null;
  const listingsFromHtmlRef = useRef(injectedListings !== null);
  const [publicListings, setPublicListings] = useState<Listing[]>(
    () => injectedListings ?? [],
  );
  const publicListingsRef = useRef(publicListings);
  publicListingsRef.current = publicListings;
  const [savedExtraListings, setSavedExtraListings] = useState<Listing[]>([]);
  const savedFetchAttemptedRef = useRef(new Set<string>());
  const [listingsLoading, setListingsLoading] = useState<boolean>(false);
  const [listingsLoaded, setListingsLoaded] = useState<boolean>(
    !isSupabaseConfigured || injectedListings !== null,
  );
  const listingsRequestedRef = useRef(
    !isSupabaseConfigured || listingsFromHtmlRef.current,
  );
  const [savedListingsWanted, setSavedListingsWanted] = useState(false);
  const [listingsError, setListingsError] = useState<string | null>(null);

  const { showToast, clearToast } = useToastActions();
  const isFirstPersistRef = useRef(true);

  useEffect(() => {
    if (forcedSignOutCount > 0) {
      showToast("You've been signed out. Please sign in again.");
    }
  }, [forcedSignOutCount, showToast]);

  const refreshPublicListings = useCallback(async () => {
    listingsRequestedRef.current = true;
    if (!isSupabaseConfigured) {
      setPublicListings([]);
      setListingsLoading(false);
      setListingsLoaded(true);
      setListingsError(null);
      return;
    }

    listingsFromHtmlRef.current = false;
    setListingsLoading(true);
    setListingsError(null);
    const early = await takeEarlyListings();
    if (early) {
      setPublicListings(early);
    } else {
      const { listings, error } = await fetchPublishedListings();
      if (error) {
        setListingsError(error);
      } else {
        setPublicListings(listings);
      }
    }
    setListingsLoading(false);
    setListingsLoaded(true);
  }, [isSupabaseConfigured]);

  // Only Discover needs the card list; other routes skip the request (#263)
  const ensurePublicListings = useCallback(() => {
    if (listingsRequestedRef.current) return;
    void refreshPublicListings();
  }, [refreshPublicListings]);

  const ensureSavedListings = useCallback(
    () => setSavedListingsWanted(true),
    [],
  );

  // Saved listings outside the first Discover page are fetched by slug (#236)
  useEffect(() => {
    if (!isSupabaseConfigured || !savedListingsWanted || listingsLoading) {
      return;
    }
    const known = new Set([
      ...publicListings.map((l) => l.slug),
      ...state.hostWorkshops.map((w) => w.slug),
    ]);
    const missing = state.savedSlugs.filter(
      (slug) => !known.has(slug) && !savedFetchAttemptedRef.current.has(slug),
    );
    if (missing.length === 0) return;
    missing.forEach((slug) => savedFetchAttemptedRef.current.add(slug));
    const retry = () =>
      missing.forEach((slug) => savedFetchAttemptedRef.current.delete(slug));
    void fetchListingsBySlugs(missing)
      .then(({ listings, error }) => {
        if (error) retry();
        if (listings.length === 0) return;
        setSavedExtraListings((prev) => [
          ...prev.filter((p) => !listings.some((l) => l.slug === p.slug)),
          ...listings,
        ]);
      })
      .catch(retry);
  }, [
    isSupabaseConfigured,
    savedListingsWanted,
    listingsLoading,
    publicListings,
    state.hostWorkshops,
    state.savedSlugs,
  ]);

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
  }, [isSupabaseConfigured, authLoading, user, dbProfile, dbStudio]);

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

  const analyticsAccepted = hasAnalyticsConsent(state.analyticsConsent);
  useEffect(() => {
    setAnalyticsConsent(analyticsAccepted);
  }, [analyticsAccepted]);

  const userId = user?.id;
  useEffect(() => {
    if (authLoading) return;
    if (userId) identify(userId);
    else resetAnalytics();
  }, [authLoading, userId]);

  const setAnalyticsChoice = useCallback((accepted: boolean) => {
    setAnalyticsConsent(accepted);
    if (accepted) {
      const base = import.meta.env.BASE_URL;
      const { pathname } = window.location;
      const path = pathname.startsWith(base)
        ? `/${pathname.slice(base.length)}`
        : pathname;
      trackPageview(path);
      if (path === '/discover') track('discover_viewed');
    }
    setState((prev) => ({
      ...prev,
      analyticsConsent: createAnalyticsConsent(accepted),
    }));
  }, []);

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
          state.hostWorkshops.find((w) => w.slug === slug) ??
          savedExtraListings.find((l) => l.slug === slug)
        );
      }
      return state.hostWorkshops.find((w) => w.slug === slug);
    },
    [
      isSupabaseConfigured,
      publicListings,
      state.hostWorkshops,
      savedExtraListings,
    ],
  );

  const { toggleSave } = useSavedActions(setState);

  const {
    createHostListing,
    updateHostListing,
    toggleHostListingStatus,
    deleteHostListing,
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

  const actions = useMemo<AppActions>(
    () => ({
      refreshPublicListings,
      ensurePublicListings,
      ensureSavedListings,
      toggleSave,
      bookingActions,
      createHostListing,
      updateHostListing,
      toggleHostListingStatus,
      deleteHostListing,
      setHostPromptPayQr,
      updateProfile,
      updateStudioProfile,
      completeSignUpOnboarding,
      completeHostOnboarding,
      submitStudioVerification,
      loginUser,
      signOut,
      setAnalyticsChoice,
      showToast,
      clearToast,
    }),
    [
      refreshPublicListings,
      ensurePublicListings,
      ensureSavedListings,
      toggleSave,
      bookingActions,
      createHostListing,
      updateHostListing,
      toggleHostListingStatus,
      deleteHostListing,
      setHostPromptPayQr,
      updateProfile,
      updateStudioProfile,
      completeSignUpOnboarding,
      completeHostOnboarding,
      submitStudioVerification,
      loginUser,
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
      getBookingsForListing: (slug) =>
        state.bookings
          .filter((b) => b.activitySlug === slug)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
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

  const host = useMemo<HostSlice>(
    () => ({
      hostListings: state.hostWorkshops,
      publishedHostListings,
      hostPromptPayQr: state.hostPromptPayQr,
    }),
    [state.hostWorkshops, publishedHostListings, state.hostPromptPayQr],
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
            <HostContext.Provider value={host}>
              <ListingsContext.Provider value={listings}>
                {children}
              </ListingsContext.Provider>
            </HostContext.Provider>
          </ProfileContext.Provider>
        </BookingsContext.Provider>
      </SavedContext.Provider>
    </AppActionsContext.Provider>
  );
}
