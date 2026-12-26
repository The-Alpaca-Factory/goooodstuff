import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LoadingScreen } from '../components/LoadingScreen';
import { track } from '../services/analytics';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuthSession, useAccount } from '../store/auth';
import { ownProfileContact, ownProfileName } from '../utils/ownProfileName';
import { useCheckoutDetails } from '../components/booking/useCheckoutDetails';
import { ListingReadFailed } from '../components/listing/ListingReadFailed';
import { useLiveListing } from '../components/booking/useLiveListing';
import { invalidateListingCache } from '../services/listingPrefetch';
import {
  CheckoutListingNotFound,
  CheckoutOwnListing,
} from '../components/booking/CheckoutListingStates';
import { useOwnDbStudio } from '../store/useMyStudio';
import { ReviewFooter } from '../components/booking/ReviewFooter';
import { ReviewGuestDetailsForm } from '../components/booking/ReviewGuestDetailsForm';
import { useGuestDetailsForm } from '../components/booking/useGuestDetailsForm';
import { ReviewGuestsSection } from '../components/booking/ReviewGuestsSection';
import {
  ReviewCancellationNotice,
  ReviewPriceSummary,
} from '../components/booking/ReviewPriceSummary';
import { ReviewSummaryCard } from '../components/booking/ReviewSummaryCard';
import { SignInNotice } from '../components/booking/SignInNotice';
import type { Session } from '../types';
import { requiresUserSignIn } from '../utils/authStatus';
import {
  beginSignInWithHandoff,
  saveCheckoutInHistory,
  resumeCheckout,
} from '../checkout/checkout';
import { createListingNavState, getListingOrigin } from '../utils/navigation';
import { resolveInitialContact } from '../utils/bookingContact';
import { cutGuestName, type GuestDetailsValues } from '../utils/guestDetails';
import {
  clampGuestsToSeats,
  computeBookingTotal,
  maxSeats,
} from '../utils/bookingTotal';
import {
  areOptionQuantitiesEqual,
  buildInitialOptionQuantities,
  clampOptionQuantities,
  encodeSelectedOptionsParam,
  optionQuantitiesToInputs,
  resolveSelectedBookingOptions,
  type OptionQuantities,
} from '../utils/bookingOptions';
import { clearSubmitErrors } from '../utils/tanstackForm';
import {
  LOST_CONNECTION_MESSAGE,
  runBookingAttempt,
  type AttemptState,
} from '../utils/bookingAttempt';
import { connectivity } from '../lib/connectivity';
import {
  pickCheckoutDate,
  pickCheckoutSession,
  pickCheckoutTime,
} from '../utils/bookingSessionSelection';
import { useBookingTranslation } from '../i18n/useBookingTranslation';
import {
  bookingErrorText,
  knownBookingError,
} from '../components/booking/bookingText';
import { usePageTitle } from '../hooks/usePageTitle';

const CONFIRM_FAILED =
  'Unable to confirm your booking right now. Please try again.';

const FREE_BOOKING_EXISTS = 'You already have a free booking for this session';

export default function BookingReviewPage() {
  const { slug } = useParams<{ slug: string }>();
  const { t } = useBookingTranslation();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const origin = getListingOrigin(location.state, location.search);
  const {
    guest: guestFromState,
    resetCount,
    stamp,
    keep,
  } = useCheckoutDetails(location);
  const { profile, bookingActions, updateProfile, showToast } = useAppStore();
  const { authLoading, user, getUserId } = useAuthSession();
  const ownStudio = useOwnDbStudio();
  const { dbProfile, refreshProfileAndStudio } = useAccount();

  useEffect(() => {
    // Wait for auth: the email link's tokens are in the URL hash, and Supabase must read and clear them before this replace drops the hash
    if (authLoading) return;
    // Every navigation re-runs this: Login navigates twice, and React can batch the second with our own replace into the same URL and state
    const resume = resumeCheckout(location, stamp(guestFromState));
    if (!resume) return;
    navigate(resume.to, { replace: true, state: resume.state });
  }, [authLoading, guestFromState, location, navigate, stamp]);

  const {
    liveListing: listing,
    refreshListing,
    fetchingListing,
    readFailed,
  } = useLiveListing(slug, { sessionId: searchParams.get('sessionId') });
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
    return Math.max(0, parsed);
  });

  const [youths, setYouths] = useState(() => {
    if (listing && !listing.youthAllowed) return 0;
    const raw = searchParams.get('youth') ?? searchParams.get('youths') ?? '0';
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return 0;
    return Math.max(0, parsed);
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const attemptRef = useRef<AttemptState>({ current: null });
  const scrollRef = useRef<HTMLDivElement>(null);
  // The message is last in the scroll area; scrollIntoView would move the app shell too (#718)
  useEffect(() => {
    const area = scrollRef.current;
    if (submitError && area) area.scrollTop = area.scrollHeight;
  }, [submitError]);

  // The submit handler needs values that exist only after the early returns below
  const submitRef = useRef<(values: GuestDetailsValues) => Promise<void>>(
    async () => {},
  );
  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues, setDefaultValues] = useState<GuestDetailsValues>(
    () => ({
      name: cutGuestName(
        guestFromState.name ||
          dbProfile?.display_name?.trim() ||
          ownProfileName(profile, user?.id) ||
          '',
      ),
      contact:
        guestFromState.contact ||
        resolveInitialContact(
          dbProfile?.contact_phone_or_line,
          ownProfileContact(profile, user?.id),
        ),
      note: guestFromState.note ?? '',
    }),
  );
  const form = useGuestDetailsForm({
    defaultValues,
    onSubmit: (values) => submitRef.current(values),
  });

  // New defaultValues too, or the form would go back to the earlier User's details
  const resetRef = useRef(resetCount);
  useLayoutEffect(() => {
    if (resetRef.current === resetCount) return;
    resetRef.current = resetCount;
    const { name, contact, note } = form.state.values;
    keep({
      name: name.trim() || undefined,
      contact: contact.trim() || undefined,
      note: note.trim() || undefined,
    });
    const empty = { name: '', contact: '', note: '' };
    setDefaultValues(empty);
    form.reset(empty);
    setSubmitError(null);
  }, [form, resetCount, keep]);

  const knownName = cutGuestName(
    guestFromState.name ||
      dbProfile?.display_name?.trim() ||
      ownProfileName(profile, user?.id),
  );
  const knownContact =
    guestFromState.contact ||
    resolveInitialContact(
      dbProfile?.contact_phone_or_line,
      ownProfileContact(profile, user?.id),
    );
  const knownNote = guestFromState.note ?? '';
  // Not isTouched: a submit marks every field as touched
  useEffect(() => {
    const known = {
      name: knownName,
      contact: knownContact,
      note: knownNote,
    };
    for (const field of ['name', 'contact', 'note'] as const) {
      if (
        known[field] &&
        !form.getFieldValue(field) &&
        !form.getFieldMeta(field)?.isDirty
      ) {
        form.setFieldValue(field, known[field], { dontUpdateMeta: true });
      }
    }
  }, [form, resetCount, knownName, knownContact, knownNote]);

  const reviewSlug = listing?.slug;
  useEffect(() => {
    if (reviewSlug) track('review_opened', { listing_slug: reviewSlug });
  }, [reviewSlug]);

  const maxGuests = useMemo(() => {
    if (!listing) return maxSeats(null);
    return maxSeats(selectedSession, listing);
  }, [listing, selectedSession]);

  const pricingOptions = useMemo(
    () => listing?.pricingOptions ?? [],
    [listing?.pricingOptions],
  );
  const hasPricingOptions = pricingOptions.length > 0;
  const rawOptionsParam = searchParams.get('options');
  const [optionQuantities, setOptionQuantities] = useState<OptionQuantities>(
    () =>
      buildInitialOptionQuantities(pricingOptions, maxGuests, rawOptionsParam),
  );

  useEffect(() => {
    if (!hasPricingOptions) return;
    setOptionQuantities((prev) => {
      const hasAny = Object.values(prev).some((qty) => qty > 0);
      if (!hasAny) {
        const next = buildInitialOptionQuantities(
          pricingOptions,
          maxGuests,
          rawOptionsParam,
        );
        return areOptionQuantitiesEqual(prev, next, pricingOptions)
          ? prev
          : next;
      }
      const clamped = clampOptionQuantities(prev, pricingOptions, maxGuests);
      return areOptionQuantitiesEqual(prev, clamped, pricingOptions)
        ? prev
        : clamped;
    });
  }, [hasPricingOptions, pricingOptions, maxGuests, rawOptionsParam]);

  const listingLoaded = Boolean(listing);
  useEffect(() => {
    if (hasPricingOptions) return;
    const next = clampGuestsToSeats(
      adults,
      youths,
      listingLoaded ? maxGuests : null,
    );
    if (!next) return;
    setYouths(next.youths);
    setAdults(next.adults);
  }, [hasPricingOptions, listingLoaded, maxGuests, adults, youths]);

  usePageTitle(
    readFailed || (fetchingListing && !listing)
      ? null
      : t(!listing ? 'listingMissing.title' : 'review.title'),
  );

  if (fetchingListing && !listing) {
    return <LoadingScreen message={t('loading.details')} />;
  }

  if (readFailed) {
    return <ListingReadFailed onRetry={refreshListing} />;
  }

  if (!listing) {
    return <CheckoutListingNotFound />;
  }

  if (ownStudio && ownStudio.id === listing.studioId) {
    return <CheckoutOwnListing slug={listing.slug} />;
  }

  const safeAdults = adults + youths === 0 ? 1 : adults;
  const selectedOptionInputs = hasPricingOptions
    ? optionQuantitiesToInputs(optionQuantities, pricingOptions)
    : undefined;
  const resolvedSelectedOptions = hasPricingOptions
    ? resolveSelectedBookingOptions(optionQuantities, pricingOptions)
    : undefined;
  const bookingTotal = computeBookingTotal({
    listing,
    session: selectedSession,
    adults: safeAdults,
    youths,
    selectedOptions: selectedOptionInputs,
  });
  const totalGuests = hasPricingOptions
    ? bookingTotal.seats
    : safeAdults + youths;
  const effectiveAdults = hasPricingOptions ? totalGuests : safeAdults;
  const effectiveYouths = hasPricingOptions ? 0 : youths;
  const { total } = bookingTotal;
  const isFreeCheckout = hasPricingOptions
    ? bookingTotal.total <= 0
    : bookingTotal.isFreeListing;
  const adultTotal = bookingTotal.isFreeListing
    ? 0
    : safeAdults * listing.price;
  const youthTotal = total - adultTotal;

  const noPackageSelected = hasPricingOptions && totalGuests < 1;
  const isSessionSoldOut = Boolean(
    selectedSession &&
    (selectedSession.status !== 'open' ||
      selectedSession.remainingSeats < 1 ||
      !bookingTotal.seatsFit),
  );
  const requiresSignIn = requiresUserSignIn({
    authLoading,
    hasSupabaseUser: Boolean(user),
  });
  const encodedOptions = hasPricingOptions
    ? encodeSelectedOptionsParam(optionQuantities, pricingOptions)
    : null;

  const editParams = new URLSearchParams({
    date: selectedDate,
    time: selectedTime,
    adults: String(effectiveAdults),
    youth: String(effectiveYouths),
  });
  if (selectedSession) {
    editParams.set('sessionId', selectedSession.id);
  }
  if (encodedOptions) {
    editParams.set('options', encodedOptions);
  }

  // Saves the Checkout, as Pay does; the email link opens a new tab that continues from the saved copy
  const typedDetails = (values: GuestDetailsValues) =>
    stamp({
      name: values.name.trim() || undefined,
      contact: values.contact.trim() || undefined,
      note: values.note.trim() || undefined,
    });

  const startSignIn = () => {
    const signInParams = new URLSearchParams({
      ...Object.fromEntries(searchParams),
      adults: String(effectiveAdults),
      youth: String(effectiveYouths),
      ...(selectedSession ? { sessionId: selectedSession.id } : {}),
    });
    if (encodedOptions) {
      signInParams.set('options', encodedOptions);
    }
    const checkoutLocation = {
      pathname: location.pathname,
      search: `?${signInParams.toString()}`,
      state: location.state,
    };
    const guest = typedDetails(form.state.values);
    const signIn = beginSignInWithHandoff(checkoutLocation, guest);
    const current = saveCheckoutInHistory(checkoutLocation, guest);
    navigate(current.to, { replace: true, state: current.state });
    navigate(signIn.to, { state: signIn.state });
  };

  const handleConfirmFreeBooking = async ({
    name,
    contact,
    note,
  }: GuestDetailsValues) => {
    const trimmedContact = contact.trim();
    setSubmitError(null);

    const resolvedName = cutGuestName(
      name.trim() ||
        dbProfile?.display_name?.trim() ||
        ownProfileName(profile, user?.id) ||
        'Guest',
    );
    const trimmedNote = note.trim();

    if (!user) {
      startSignIn();
      return;
    }
    if (!selectedSession) {
      setSubmitError('Please select an upcoming session before confirming.');
      return;
    }
    if (hasPricingOptions && totalGuests < 1) {
      setSubmitError('Please select at least one package option.');
      return;
    }

    setSubmitting(true);
    const ownerId = user.id;
    const outcome = await runBookingAttempt(
      attemptRef.current,
      {
        sessionId: selectedSession.id,
        adults: effectiveAdults,
        youths: effectiveYouths,
        paymentMethod: 'free',
        selectedOptions: selectedOptionInputs,
      },
      ownerId,
      () =>
        bookingActions.createFree({
          ownerId,
          sessionId: selectedSession.id,
          adults: effectiveAdults,
          youths: effectiveYouths,
          guestName: resolvedName,
          guestContact: trimmedContact,
          guestNote: trimmedNote || null,
          ...(selectedOptionInputs && selectedOptionInputs.length > 0
            ? { selectedOptions: selectedOptionInputs }
            : {}),
        }),
      {
        findExisting: (userId, attempt) =>
          bookingActions.findExisting(userId, attempt),
        networkFailureCount: connectivity.getFailureCount,
      },
    );
    setSubmitting(false);
    if (slug) invalidateListingCache(slug);

    // With no Booking made, a changed User gets no message about the earlier one
    const made =
      outcome.kind === 'existing' ||
      (outcome.kind === 'created' && Boolean(outcome.result.booking));
    if (!made && getUserId() !== ownerId) return;

    if (outcome.kind === 'check_failed') {
      setSubmitError(knownBookingError(outcome.error, CONFIRM_FAILED));
      return;
    }
    const { booking, error } =
      outcome.kind === 'existing'
        ? { booking: outcome.booking, error: null }
        : outcome.result;

    if (error || !booking) {
      setSubmitError(
        outcome.kind === 'created' && outcome.lostConnection
          ? LOST_CONNECTION_MESSAGE
          : knownBookingError(error, CONFIRM_FAILED),
      );
      // Refresh listing so seat counts stay accurate if sold out concurrently
      if (slug) await refreshListing();
      return;
    }

    updateProfile({
      name: resolvedName,
      contact: trimmedContact,
    });
    void refreshProfileAndStudio();
    showToast(t('review.confirmedToast'));
    navigate(`/booking/${booking.id}/ticket`, {
      replace: true,
      state: { justBooked: true },
    });
  };

  const handleProceedToPayment = ({
    name,
    contact,
    note,
  }: GuestDetailsValues) => {
    setSubmitError(null);
    if (hasPricingOptions && totalGuests < 1) {
      setSubmitError('Please select at least one package option.');
      return;
    }

    const payParams = new URLSearchParams({
      date: selectedDate,
      time: selectedTime,
      adults: String(effectiveAdults),
      youth: String(effectiveYouths),
    });
    if (selectedSession) {
      payParams.set('sessionId', selectedSession.id);
    }
    if (encodedOptions) {
      payParams.set('options', encodedOptions);
    }

    navigate(`/listings/${listing.slug}/pay?${payParams.toString()}`, {
      state: createListingNavState(
        origin,
        typedDetails({ name, contact, note }),
      ),
    });
  };

  submitRef.current = async (values) => {
    if (hasPricingOptions && totalGuests < 1) {
      setSubmitError('Please select at least one package option.');
      return;
    }
    if (isFreeCheckout) {
      await handleConfirmFreeBooking(values);
      return;
    }
    handleProceedToPayment(values);
  };

  const handleChangeOptionQuantity = (
    optionId: string,
    nextQuantity: number,
  ) => {
    setSubmitError(null);
    setOptionQuantities((prev) => {
      const candidate = {
        ...prev,
        [optionId]: Math.max(0, Math.floor(nextQuantity)),
      };
      return clampOptionQuantities(candidate, pricingOptions, maxGuests);
    });
  };

  const handlePrimaryCta = () => {
    if (requiresSignIn) {
      startSignIn();
      return;
    }
    clearSubmitErrors(form);
    void form.handleSubmit();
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
                state: createListingNavState(
                  origin,
                  typedDetails(form.state.values),
                ),
              },
            )
          }
          aria-label={t('review.back')}
          className="absolute left-5 flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="gs-title text-[26px] text-foreground">
          {t('review.title')}
        </h1>
      </header>

      <div
        ref={scrollRef}
        className="flex-1 space-y-5 overflow-y-auto px-5 pb-8 pt-2"
      >
        {requiresSignIn && (
          <SignInNotice
            title={t('review.signInTitle')}
            description={t('review.signInBody')}
          />
        )}

        <form.Subscribe selector={(state) => state.values}>
          {(values) => (
            <ReviewSummaryCard
              listing={listing}
              selectedDate={selectedDate}
              selectedTime={selectedTime}
              selectedSession={selectedSession}
              isSessionSoldOut={isSessionSoldOut}
              isFreeListing={isFreeCheckout}
              editUrl={`/listings/${listing.slug}/book?${editParams.toString()}`}
              navState={createListingNavState(origin, typedDetails(values))}
            />
          )}
        </form.Subscribe>

        <ReviewGuestsSection
          listing={listing}
          safeAdults={safeAdults}
          youths={youths}
          totalGuests={totalGuests}
          maxGuests={maxGuests}
          isFreeListing={isFreeCheckout}
          isSessionSoldOut={isSessionSoldOut}
          optionQuantities={optionQuantities}
          onChangeOptionQuantity={handleChangeOptionQuantity}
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

        <ReviewGuestDetailsForm hostName={listing.hostName} form={form} />

        <ReviewPriceSummary
          safeAdults={safeAdults}
          youths={youths}
          adultTotal={adultTotal}
          youthTotal={youthTotal}
          total={total}
          isFreeListing={isFreeCheckout}
          selectedOptions={resolvedSelectedOptions}
        />

        <ReviewCancellationNotice
          isNonRefundable={listing.cancellationPolicyCode === 'non_refundable'}
          cancellationPolicyCode={listing.cancellationPolicyCode}
        />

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
            <span>
              {bookingErrorText(t, submitError)}
              {submitError === FREE_BOOKING_EXISTS && (
                <Link to="/bookings" className="mt-1 block font-bold underline">
                  {t('review.viewBookings')}
                </Link>
              )}
            </span>
          </div>
        )}
      </div>

      <ReviewFooter
        submitting={submitting}
        requiresSignIn={requiresSignIn}
        isSessionSoldOut={isSessionSoldOut}
        noPackageSelected={noPackageSelected}
        isFreeListing={isFreeCheckout}
        onPrimaryAction={handlePrimaryCta}
      />
    </div>
  );
}
