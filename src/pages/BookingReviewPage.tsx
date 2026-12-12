import { useEffect, useMemo, useState } from 'react';
import { track } from '../services/analytics';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';
import { useLiveListing } from '../components/booking/useLiveListing';
import { fetchPublishedListingBySlug } from '../services/listingsService';
import { invalidateListingCache } from '../services/listingPrefetch';
import { createFreeBooking } from '../services/bookingsService';
import {
  CheckoutListingNotFound,
  CheckoutLoading,
} from '../components/booking/CheckoutListingStates';
import { ReviewFooter } from '../components/booking/ReviewFooter';
import { ReviewGuestDetailsForm } from '../components/booking/ReviewGuestDetailsForm';
import { ReviewGuestsSection } from '../components/booking/ReviewGuestsSection';
import {
  ReviewCancellationNotice,
  ReviewPriceSummary,
} from '../components/booking/ReviewPriceSummary';
import { ReviewSummaryCard } from '../components/booking/ReviewSummaryCard';
import { SignInNotice } from '../components/booking/SignInNotice';
import type { Session } from '../types';
import { buildLoginRedirectUrl, requiresUserSignIn } from '../utils/authStatus';
import { createListingNavState, getListingOrigin } from '../utils/navigation';
import { resolveInitialContact } from '../utils/bookingContact';
import {
  pickCheckoutDate,
  pickCheckoutSession,
  pickCheckoutTime,
} from '../utils/bookingSessionSelection';

export default function BookingReviewPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const origin = getListingOrigin(location.state);
  const {
    getListing,
    listingsLoading,
    profile,
    createBooking,
    updateProfile,
    refreshPublicListings,
    showToast,
  } = useAppStore();
  const {
    isSupabaseConfigured,
    authLoading,
    user,
    dbProfile,
    refreshProfileAndStudio,
  } = useAuth();

  const storeListing = getListing(slug);
  const { liveListing, setLiveListing, fetchingListing } = useLiveListing(
    slug,
    storeListing,
    isSupabaseConfigured,
  );

  const listing =
    liveListing ?? (storeListing?.cardOnly ? undefined : storeListing);
  const sessions = useMemo(
    () => (listing?.sessions ?? []).filter((s) => s.status !== 'cancelled'),
    [listing],
  );

  const selectedSession = useMemo<Session | null>(
    () => pickCheckoutSession(sessions, searchParams),
    [sessions, searchParams],
  );

  const selectedDate = useMemo(
    () =>
      listing ? pickCheckoutDate(listing, selectedSession, searchParams) : '',
    [selectedSession, listing, searchParams],
  );

  const selectedTime = useMemo(
    () =>
      listing
        ? pickCheckoutTime(listing, selectedSession, selectedDate, searchParams)
        : '',
    [selectedSession, listing, searchParams, selectedDate],
  );

  const [adults, setAdults] = useState(() => {
    const parsed = Number.parseInt(searchParams.get('adults') ?? '1', 10);
    if (Number.isNaN(parsed)) return 1;
    const max = listing?.maxGroupSize ?? 8;
    return Math.max(0, Math.min(max, parsed));
  });

  const [youths, setYouths] = useState(() => {
    if (listing && !listing.youthAllowed) return 0;
    const raw = searchParams.get('youth') ?? searchParams.get('youths') ?? '0';
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return 0;
    const max = listing?.maxGroupSize ?? 8;
    return Math.max(0, Math.min(max, parsed));
  });

  const [guestName, setGuestName] = useState(() => {
    return (
      searchParams.get('guestName')?.trim() ||
      dbProfile?.display_name?.trim() ||
      profile.name?.trim() ||
      ''
    );
  });

  const [guestContact, setGuestContact] = useState(() => {
    return (
      searchParams.get('guestContact')?.trim() ||
      resolveInitialContact(
        dbProfile?.contact_phone_or_line,
        profile.contact,
        profile.phone,
        isSupabaseConfigured,
      )
    );
  });

  const [guestNote, setGuestNote] = useState(
    () => searchParams.get('guestNote') ?? '',
  );

  const [contactError, setContactError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dbName =
      dbProfile?.display_name?.trim() || profile.name?.trim() || '';
    if (!guestName && dbName) {
      setGuestName(dbName);
    }
  }, [dbProfile?.display_name, profile.name, guestName]);

  useEffect(() => {
    const nextContact = resolveInitialContact(
      dbProfile?.contact_phone_or_line,
      profile.contact,
      profile.phone,
      isSupabaseConfigured,
    );
    if (!guestContact && nextContact) {
      setGuestContact(nextContact);
    }
  }, [
    dbProfile?.contact_phone_or_line,
    profile.contact,
    profile.phone,
    isSupabaseConfigured,
    guestContact,
  ]);

  const reviewSlug = listing?.slug;
  useEffect(() => {
    if (reviewSlug) track('review_opened', { listing_slug: reviewSlug });
  }, [reviewSlug]);

  const maxGuests = useMemo(() => {
    if (!listing) return 8;
    if (selectedSession) {
      return Math.max(
        0,
        Math.min(listing.maxGroupSize, selectedSession.remainingSeats),
      );
    }
    return Math.max(1, listing.maxGroupSize);
  }, [listing, selectedSession]);

  useEffect(() => {
    if (maxGuests < 1) return;
    const total = adults + youths;
    if (total > maxGuests) {
      const nextYouth = Math.min(youths, Math.max(0, maxGuests - 1));
      const nextAdults = Math.max(1, maxGuests - nextYouth);
      setYouths(nextYouth);
      setAdults(nextAdults);
    }
  }, [maxGuests, adults, youths]);

  if ((fetchingListing || listingsLoading) && !listing) {
    return <CheckoutLoading message="Loading booking details…" />;
  }

  if (!listing) {
    return <CheckoutListingNotFound />;
  }

  const safeAdults = adults + youths === 0 ? 1 : adults;
  const totalGuests = safeAdults + youths;
  const isFreeListing = listing.price === 0;
  const adultTotal = safeAdults * listing.price;
  const youthTotal = youths * (isFreeListing ? 0 : listing.youthPrice);
  const total = adultTotal + youthTotal;

  const isSessionSoldOut = Boolean(
    selectedSession &&
    (selectedSession.status !== 'open' || selectedSession.remainingSeats <= 0),
  );
  const requiresSignIn = requiresUserSignIn({
    isSupabaseConfigured,
    authLoading,
    hasSupabaseUser: Boolean(user),
    isLocalAuthenticated: Boolean(profile.isAuthenticated),
  });
  const currentUrl = `${location.pathname}${location.search}`;
  const loginRedirectUrl = buildLoginRedirectUrl(currentUrl);

  const isNonRefundable = listing.cancellationPolicyCode === 'non_refundable';

  const editParams = new URLSearchParams({
    date: selectedDate,
    time: selectedTime,
    adults: String(safeAdults),
    youth: String(youths),
  });
  if (selectedSession) {
    editParams.set('sessionId', selectedSession.id);
  }

  const handleConfirmFreeBooking = async () => {
    const trimmedContact = guestContact.trim();
    if (!trimmedContact) {
      setContactError(
        'Please enter your Thai phone number or LINE ID so the Host can reach you.',
      );
      return;
    }
    setContactError(null);
    setSubmitError(null);

    const resolvedName =
      guestName.trim() ||
      dbProfile?.display_name?.trim() ||
      profile.name?.trim() ||
      'Guest';
    const trimmedNote = guestNote.trim();

    if (isSupabaseConfigured) {
      if (!user) {
        navigate(loginRedirectUrl, { state: { from: currentUrl } });
        return;
      }
      if (!selectedSession) {
        setSubmitError('Please select an upcoming session before confirming.');
        return;
      }

      setSubmitting(true);
      const { booking, error } = await createFreeBooking({
        sessionId: selectedSession.id,
        adults: safeAdults,
        youths,
        guestName: resolvedName,
        guestContact: trimmedContact,
        guestNote: trimmedNote || null,
      });
      setSubmitting(false);
      if (slug) invalidateListingCache(slug);

      if (error || !booking) {
        setSubmitError(
          error ??
            'Unable to confirm your booking right now. Please try again.',
        );
        // Refresh listing so seat counts stay accurate if sold out concurrently
        if (slug) {
          const { listing: freshListing } =
            await fetchPublishedListingBySlug(slug);
          if (freshListing) setLiveListing(freshListing);
        }
        return;
      }

      updateProfile({
        name: resolvedName,
        contact: trimmedContact,
      });
      void refreshProfileAndStudio();
      void refreshPublicListings();
      showToast('Booking confirmed! Your Ticket is ready.');
      navigate(`/booking/${booking.id}/ticket`, { replace: true });
      return;
    }

    // Local preview fallback when Supabase env vars are absent
    const created = createBooking({
      activitySlug: listing.slug,
      activityTitle: listing.title,
      activityImage: listing.images[0]?.url ?? '',
      category: listing.category,
      customCategoryLabel: listing.customCategoryLabel,
      neighborhood: listing.neighborhood,
      meetingPoint: listing.meetingPoint,
      hostName: listing.hostName,
      date: selectedDate,
      time: selectedTime,
      durationLabel: listing.durationLabel,
      adults: safeAdults,
      youths,
      unitAdultPrice: 0,
      unitYouthPrice: 0,
      totalPrice: 0,
      guestName: resolvedName,
      guestContact: trimmedContact,
      guestNote: trimmedNote || undefined,
      notes: trimmedNote || undefined,
      paymentMethod: 'promptpay',
    });
    updateProfile({ contact: trimmedContact });
    showToast('Booking confirmed! Your Ticket is ready.');
    navigate(`/booking/${created.id}/ticket`, { replace: true });
  };

  const handleProceedToPayment = () => {
    const trimmedContact = guestContact.trim();
    if (!trimmedContact) {
      setContactError(
        'Please enter your Thai phone number or LINE ID so the Host can reach you.',
      );
      return;
    }
    setContactError(null);
    setSubmitError(null);

    const payParams = new URLSearchParams({
      date: selectedDate,
      time: selectedTime,
      adults: String(safeAdults),
      youth: String(youths),
      guestContact: trimmedContact,
    });
    if (selectedSession) {
      payParams.set('sessionId', selectedSession.id);
    }
    if (guestNote.trim()) {
      payParams.set('guestNote', guestNote.trim());
    }
    if (guestName.trim()) {
      payParams.set('guestName', guestName.trim());
    }

    navigate(`/listings/${listing.slug}/pay?${payParams.toString()}`, {
      state: createListingNavState(origin),
    });
  };

  const handlePrimaryCta = () => {
    if (requiresSignIn) {
      navigate(loginRedirectUrl, { state: { from: currentUrl } });
      return;
    }
    if (isFreeListing) {
      void handleConfirmFreeBooking();
      return;
    }
    handleProceedToPayment();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="relative flex shrink-0 items-center justify-center px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={() =>
            navigate(
              `/listings/${listing.slug}/book?${editParams.toString()}`,
              {
                replace: true,
                state: createListingNavState(origin),
              },
            )
          }
          aria-label="Back to date selection"
          className="absolute left-5 flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="gs-title text-[26px] text-foreground">Review Booking</h1>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-8 pt-2">
        {requiresSignIn && (
          <SignInNotice
            title="Sign in to confirm your booking"
            description="Your Ticket will be saved to your account so you can access it anytime."
          />
        )}

        <ReviewSummaryCard
          listing={listing}
          selectedDate={selectedDate}
          selectedTime={selectedTime}
          selectedSession={selectedSession}
          isSessionSoldOut={isSessionSoldOut}
          isFreeListing={isFreeListing}
          editUrl={`/listings/${listing.slug}/book?${editParams.toString()}`}
          navState={createListingNavState(origin)}
        />

        <ReviewGuestsSection
          listing={listing}
          safeAdults={safeAdults}
          youths={youths}
          totalGuests={totalGuests}
          maxGuests={maxGuests}
          isFreeListing={isFreeListing}
          isSessionSoldOut={isSessionSoldOut}
          onDecreaseAdults={() =>
            setAdults((a) => (a + youths > 1 && a > 0 ? a - 1 : a))
          }
          onIncreaseAdults={() =>
            setAdults((a) => (totalGuests < maxGuests ? a + 1 : a))
          }
          onDecreaseYouths={() =>
            setYouths((y) => (safeAdults + y > 1 && y > 0 ? y - 1 : y))
          }
          onIncreaseYouths={() =>
            setYouths((y) => (totalGuests < maxGuests ? y + 1 : y))
          }
        />

        <ReviewGuestDetailsForm
          hostName={listing.hostName}
          guestName={guestName}
          guestContact={guestContact}
          guestNote={guestNote}
          contactError={contactError}
          onGuestNameChange={setGuestName}
          onGuestContactChange={(value) => {
            setGuestContact(value);
            if (contactError) setContactError(null);
          }}
          onGuestNoteChange={setGuestNote}
        />

        <ReviewPriceSummary
          safeAdults={safeAdults}
          youths={youths}
          adultTotal={adultTotal}
          youthTotal={youthTotal}
          total={total}
          isFreeListing={isFreeListing}
        />

        <ReviewCancellationNotice isNonRefundable={isNonRefundable} />

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-[13px] font-medium text-destructive"
          >
            <AlertCircle
              size={16}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <span>{submitError}</span>
          </div>
        )}
      </div>

      <ReviewFooter
        submitting={submitting}
        requiresSignIn={requiresSignIn}
        isSessionSoldOut={isSessionSoldOut}
        isFreeListing={isFreeListing}
        onPrimaryAction={handlePrimaryCta}
      />
    </div>
  );
}
