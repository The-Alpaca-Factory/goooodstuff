import { useLanguage } from '../i18n/useLanguage';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { connectivity } from '../lib/connectivity';
import { requestSlipCheck } from '../services/slipCheckService';
import {
  LOST_CONNECTION_MESSAGE,
  recoverPaidBooking,
  runBookingAttempt,
  type AttemptState,
} from '../utils/bookingAttempt';
import { LoadingScreen } from '../components/LoadingScreen';
import { track } from '../services/analytics';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuthSession, useAccount } from '../store/auth';
import { ownProfileContact, ownProfileName } from '../utils/ownProfileName';
import { useCheckoutDetails } from '../components/booking/useCheckoutDetails';
import { invalidateListingCache } from '../services/listingPrefetch';
import {
  CheckoutListingNotFound,
  CheckoutOwnListing,
} from '../components/booking/CheckoutListingStates';
import { useOwnDbStudio } from '../store/useMyStudio';
import { FreeListingNotice } from '../components/booking/FreeListingNotice';
import { PayAlert } from '../components/booking/PayAlert';
import { PayCancellationNotice } from '../components/booking/PayCancellationNotice';
import { PayContactField } from '../components/booking/PayContactField';
import { PayFooter } from '../components/booking/PayFooter';
import { PaySummaryBar } from '../components/booking/PaySummaryBar';
import { PromptPayQrCard } from '../components/booking/PromptPayQrCard';
import { SignInQrCard } from '../components/booking/SignInQrCard';
import { useQrImageLink } from '../hooks/useQrImageLink';
import { QrChangedNotice } from '../components/booking/QrChangedNotice';
import { useShownPromptPayQr } from '../components/booking/useShownPromptPayQr';
import { TransferSlipUpload } from '../components/booking/TransferSlipUpload';
import { PayPriceNotice } from '../components/booking/PayPriceNotice';
import {
  orderProblem as findOrderProblem,
  useHeldOrder,
} from '../components/booking/useHeldOrder';
import {
  findHeldSession,
  useHeldSession,
} from '../components/booking/useHeldSession';
import { UnavailableNotice } from '../components/booking/UnavailableNotice';
import { useQrActions } from '../components/booking/useQrActions';
import { useRenderAt } from '../components/booking/useRenderAt';
import { ListingReadFailed } from '../components/listing/ListingReadFailed';
import { useLiveListing } from '../components/booking/useLiveListing';
import { requiresUserSignIn } from '../utils/authStatus';
import { computeBookingTotal } from '../utils/bookingTotal';
import {
  encodeSelectedOptionsParam,
  optionQuantitiesToInputs,
  resolveSelectedBookingOptions,
} from '../utils/bookingOptions';
import { formatPartySummary } from '../../shared/utils/format';
import { isSafeQrImageUrl } from '../../shared/utils/url';
import {
  createListingNavState,
  getListingOrigin,
  withOriginParam,
} from '../../shared/utils/navigation';
import {
  pickCheckoutDate,
  pickCheckoutTime,
} from '../utils/bookingSessionSelection';
import { resolveInitialContact } from '../utils/bookingContact';
import { cutGuestName, guestContactError } from '../utils/guestDetails';
import {
  CHECK_BEFORE_PAY_MS,
  findUnavailableReason,
  refusalReason,
  resolveWithin,
  type UnavailableReason,
} from '../utils/checkoutAvailability';
import {
  beginSignIn,
  beginSignInWithHandoff,
  resumeCheckout,
  saveCheckoutInHistory,
  updateCheckout,
} from '../checkout/checkout';
import type { Listing } from '../../shared/types';
import type { PreparedSlip } from '../utils/transferSlip';
import { compressSlipImage } from '../utils/transferSlipImage';
import {
  isSlipCheckEnabled,
  readSlipRef,
  runSlipGate,
  SLIP_GATE_MAX_TRIES,
} from '../services/slipCheckService';
import { useBookingTranslation } from '../i18n/useBookingTranslation';
import {
  bookingErrorText,
  knownBookingError,
  filledText,
} from '../components/booking/bookingText';
import { usePageTitle } from '../hooks/usePageTitle';
const SUBMIT_FAILED =
  'Unable to submit your Transfer Slip right now. Please try again.';

function safeQr(listing: Listing | null) {
  return isSafeQrImageUrl(listing?.promptPayQr?.qrImageUrl)
    ? listing?.promptPayQr
    : undefined;
}

export default function BookingPayPage() {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const origin = getListingOrigin(location.state, location.search);
  const {
    guest: guestFromState,
    waiting: detailsWaiting,
    resetCount,
    stamp,
    keep,
  } = useCheckoutDetails(location);
  const { bookingActions, profile, updateProfile, showToast } = useAppStore();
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
    listingGone,
    refreshListing,
    recheckListing,
    cancelListingRead,
    readListing,
    readAt,
    fetchingListing,
    readFailed,
    paymentError,
  } = useLiveListing(slug, {
    withPayment: true,
    sessionId: searchParams.get('sessionId'),
  });
  const latestQr = safeQr(listing);
  const {
    shownQr: staticPromptPay,
    qrChanged,
    wouldChange,
    keepShownQr,
    showLatestQr,
  } = useShownPromptPayQr(latestQr);
  const hasStaticPromptPay = Boolean(staticPromptPay?.qrImageUrl);
  const qrImage = useQrImageLink(staticPromptPay?.qrImageUrl);

  const selectedSession = useHeldSession(
    listing && (listing.sessions ?? []),
    searchParams,
  );
  const { order, orderProblem } = useHeldOrder(listing, searchParams);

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

  const [guestContact, setGuestContact] = useState(
    () =>
      guestFromState.contact ||
      resolveInitialContact(
        dbProfile?.contact_phone_or_line,
        ownProfileContact(profile, user?.id),
      ),
  );
  const [preparedSlip, setPreparedSlip] = useState<PreparedSlip | null>(null);
  // Who the picked slip is for; null while a signed-out Guest has picked it
  const [slipOwnerId, setSlipOwnerId] = useState<string | null>(null);
  const [processingSlip, setProcessingSlip] = useState(false);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [slipGate, setSlipGate] = useState<'no_qr' | 'in_use' | null>(null);
  const [gateFailures, setGateFailures] = useState(0);
  const [slipRefHint, setSlipRefHint] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const attemptRef = useRef<AttemptState>({ current: null });
  // A Booking may exist for this order: only the next tap can tell, so nothing on screen may stop it
  const [unresolved, setUnresolved] = useState(false);
  // Stays set after a Booking is made, so no read can put a notice over it
  const submittingRef = useRef(false);

  // What the server said when it refused, until a newer read tells more
  const [refusal, setRefusal] = useState<{
    reason: UnavailableReason;
    readAt: number;
    startsAt: string;
  } | null>(null);
  const [qrNoticeFocus, setQrNoticeFocus] = useState(0);
  const wasUnavailableRef = useRef(false);

  const [contactResetCount, setContactResetCount] = useState(resetCount);
  if (contactResetCount !== resetCount) {
    setContactResetCount(resetCount);
    keep({ contact: guestContact.trim() || undefined });
    setGuestContact('');
    setErrorMsg(null);
  }

  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrCardRef = useRef<HTMLElement>(null);
  const renderAgain = useRenderAt(selectedSession?.startsAt);

  const knownContact =
    guestFromState.contact ||
    resolveInitialContact(
      dbProfile?.contact_phone_or_line,
      ownProfileContact(profile, user?.id),
    );
  useEffect(() => {
    if (!guestContact.trim() && knownContact) setGuestContact(knownContact);
  }, [knownContact, guestContact]);

  // The Guest comes back from the banking app: the QR or the Seats may have changed
  useEffect(() => {
    const recheck = () => {
      // With an attempt unresolved, a read would count the Guest's own Seats as taken
      if (
        document.visibilityState === 'visible' &&
        !submittingRef.current &&
        !attemptRef.current.current
      ) {
        recheckListing();
      }
    };
    // Safari can restore a page from the back/forward cache with no visibility change
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) recheck();
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [recheckListing]);

  const seats =
    order &&
    computeBookingTotal({
      listing: order.listing,
      session: null,
      adults: order.adults,
      youths: order.youths,
      selectedOptions: optionQuantitiesToInputs(
        order.quantities,
        order.listing.pricingOptions ?? [],
      ),
    }).seats;

  const unavailableNow = (): UnavailableReason | null => {
    // A submit must run its course first, and an unresolved one may have made the Booking
    if (!order || isSubmitting || unresolved) return null;
    const stillRefused =
      refusal &&
      (refusal.reason === 'started'
        ? refusal.startsAt === selectedSession?.startsAt
        : refusal.readAt === readAt);
    return (
      findUnavailableReason({
        session: selectedSession,
        seats: seats ?? 0,
        orderProblem,
        listingGone,
      }) ?? (stillRefused ? refusal.reason : null)
    );
  };
  // False when a fresh read says the Guest must not pay this QR now; a slow or failed check says nothing
  const checkBeforePaying = async (): Promise<boolean> => {
    const pending = () =>
      submittingRef.current || Boolean(attemptRef.current.current);
    if (pending()) return true;
    // The Session may have started since the last render, also with no connection to check
    if (unavailableNow()) {
      renderAgain();
      return false;
    }
    const fresh = await resolveWithin(readListing(), CHECK_BEFORE_PAY_MS);
    if (!fresh || pending() || !order) return true;
    const reason = findUnavailableReason({
      session:
        selectedSession &&
        findHeldSession(selectedSession, fresh.listing.sessions),
      seats: seats ?? 0,
      orderProblem: findOrderProblem(order, fresh.listing),
      listingGone: fresh.gone,
    });
    if (reason) return false;
    if (!wouldChange(safeQr(fresh.listing))) return true;
    setQrNoticeFocus((count) => count + 1);
    return false;
  };

  const {
    busy: qrBusy,
    copiedId,
    resetCopied,
    saveQr,
    copyId,
  } = useQrActions({
    qr: staticPromptPay,
    imageLink: qrImage.freshLink,
    slug: slug ?? '',
    check: checkBeforePaying,
    showToast,
  });

  const unavailable = listing ? unavailableNow() : null;
  // The message replaces the error, which must not come back with the QR
  if (unavailable && errorMsg) setErrorMsg(null);

  // Focus was on the message that has just gone
  useEffect(() => {
    if (
      wasUnavailableRef.current &&
      !unavailable &&
      document.activeElement === document.body
    ) {
      qrCardRef.current?.focus();
    }
    wasUnavailableRef.current = Boolean(unavailable);
  }, [unavailable]);

  usePageTitle(
    readFailed || (fetchingListing && !listing)
      ? null
      : t(!listing || !order ? 'listingMissing.title' : 'pay.title'),
  );

  if (fetchingListing && !listing) {
    return <LoadingScreen message={t('loading.pay')} />;
  }

  if (readFailed) {
    return <ListingReadFailed onRetry={refreshListing} />;
  }

  if (!listing || !order) {
    return <CheckoutListingNotFound />;
  }

  if (ownStudio && ownStudio.id === listing.studioId) {
    return <CheckoutOwnListing slug={listing.slug} />;
  }

  const pricingOptions = order.listing.pricingOptions ?? [];
  const isPackageOrder = Object.keys(order.quantities).length > 0;
  const selectedOptionInputs = isPackageOrder
    ? optionQuantitiesToInputs(order.quantities, pricingOptions)
    : undefined;
  const resolvedSelectedOptions = isPackageOrder
    ? resolveSelectedBookingOptions(order.quantities, pricingOptions)
    : undefined;
  const bookingTotal = computeBookingTotal({
    listing: order.listing,
    session: selectedSession,
    adults: order.adults,
    youths: order.youths,
    selectedOptions: selectedOptionInputs,
  });
  const effectiveAdults =
    isPackageOrder && bookingTotal.seats > 0
      ? bookingTotal.seats
      : order.adults;
  const effectiveYouths = isPackageOrder ? 0 : order.youths;
  const isFreeCheckout = bookingTotal.total <= 0;
  const { total: totalPrice } = bookingTotal;
  const requiresSignIn = requiresUserSignIn({
    authLoading,
    hasSupabaseUser: Boolean(user),
  });
  const currentUrl = `${location.pathname}${location.search}`;
  const loginRedirectUrl = beginSignIn(withOriginParam(currentUrl, origin)).to;

  const isNonRefundable = listing.cancellationPolicyCode === 'non_refundable';
  const encodedOptions = isPackageOrder
    ? encodeSelectedOptionsParam(order.quantities, pricingOptions)
    : null;

  // With no Session to show, the URL still says which one the Guest chose
  const urlDate = searchParams.get('date') ?? '';
  const shownDate =
    !selectedSession && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)
      ? urlDate
      : selectedDate;
  const shownTime = selectedSession
    ? selectedTime
    : (searchParams.get('time') ?? selectedTime);

  const reviewParams = new URLSearchParams({
    date: selectedDate,
    time: selectedTime,
    adults: String(effectiveAdults),
    youth: String(effectiveYouths),
  });
  if (selectedSession) {
    reviewParams.set('sessionId', selectedSession.id);
  }
  if (encodedOptions) {
    reviewParams.set('options', encodedOptions);
  }

  const guestName = cutGuestName(
    guestFromState.name ||
      dbProfile?.display_name?.trim() ||
      ownProfileName(profile, user?.id) ||
      'Guest',
  );
  const guestNote = guestFromState.note ?? '';
  const startSignIn = () => {
    const guest = stamp(updateCheckout(guestFromState, guestContact));
    const signIn = beginSignInWithHandoff(location, guest);
    const current = saveCheckoutInHistory(location, guest);
    navigate(current.to, { replace: true, state: current.state });
    navigate(signIn.to, { state: signIn.state });
  };
  // Going back to Review keeps the details the Guest entered
  const reviewNavState = () =>
    createListingNavState(
      origin,
      stamp(updateCheckout(guestFromState, guestContact)),
    );

  // No Session or time in it, so the date step opens on one that can be booked
  const chooseParams = new URLSearchParams({
    adults: String(effectiveAdults),
    youth: String(effectiveYouths),
  });
  if (encodedOptions) {
    chooseParams.set('options', encodedOptions);
  }

  const canSubmit =
    !isSubmitting &&
    !processingSlip &&
    (unresolved || !isFreeCheckout) &&
    hasStaticPromptPay &&
    !qrChanged &&
    Boolean(preparedSlip) &&
    slipGate === null &&
    (requiresSignIn || guestContact.trim().length > 0);

  const handleSlipFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file still fires onChange
    e.target.value = '';
    if (!file) return;

    setSlipError(null);
    setErrorMsg(null);
    setProcessingSlip(true);
    setSlipOwnerId(user?.id ?? null);

    try {
      const optimized = await compressSlipImage(file);
      setPreparedSlip(optimized);
      setSlipGate(null);
      setSlipRefHint(null);
      // The bank reference is sent as a hint whether or not the check is on; the gate UI shows only when it is on
      if (await isSlipCheckEnabled()) {
        const gate = await runSlipGate(file);
        setSlipRefHint(gate.transRef);
        if (!gate.ok) {
          setSlipGate(gate.reason);
          setGateFailures((count) => count + 1);
        }
      } else {
        setSlipRefHint(await readSlipRef(file));
      }
    } catch (err) {
      setSlipError(
        knownBookingError(
          err instanceof Error ? err.message : null,
          'Could not read that image. Please try another screenshot.',
        ),
      );
    } finally {
      setProcessingSlip(false);
    }
  };

  const handleRemoveSlip = () => {
    setPreparedSlip(null);
    setSlipRefHint(null);
    setSlipGate(null);
    setSlipError(null);
    setErrorMsg(null);
  };

  // A slip picked while signed out is for the first User who signs in
  if (!slipOwnerId && user && (processingSlip || preparedSlip || slipError)) {
    setSlipOwnerId(user.id);
  }
  // Checked on each render, so a result that arrives after the User changed is dropped too
  if (
    slipOwnerId &&
    slipOwnerId !== user?.id &&
    (preparedSlip || slipRefHint || slipGate || slipError)
  ) {
    handleRemoveSlip();
  }

  // The focused button goes away with the notice, so focus moves on to the QR
  const handlePaidOldQr = () => {
    keepShownQr();
    qrCardRef.current?.focus();
  };

  const handleShowNewQr = () => {
    showLatestQr();
    handleRemoveSlip();
    resetCopied();
    qrCardRef.current?.focus();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting || processingSlip || qrChanged) return;

    // Asked again here: the Session may have started since the last render
    if (unavailableNow()) {
      renderAgain();
      return;
    }

    if (requiresSignIn) {
      startSignIn();
      return;
    }

    if (isFreeCheckout && !unresolved) {
      navigate(`/listings/${listing.slug}/review?${reviewParams.toString()}`, {
        replace: true,
        state: reviewNavState(),
      });
      return;
    }

    if (!hasStaticPromptPay) {
      setErrorMsg(
        'This Host has not uploaded a Static PromptPay QR yet. Please choose another listing.',
      );
      return;
    }

    const trimmedContact = guestContact.trim();
    if (!trimmedContact) {
      setErrorMsg(
        'Please enter your Thai phone number or LINE ID so the Host can reach you.',
      );
      return;
    }

    const contactError = guestContactError(trimmedContact);
    if (contactError) {
      setErrorMsg(contactError);
      return;
    }

    if (!preparedSlip) {
      setSlipError('Please upload your bank Transfer Slip before submitting.');
      return;
    }

    setErrorMsg(null);
    setSlipError(null);
    setIsSubmitting(true);

    if (!selectedSession) {
      setIsSubmitting(false);
      setErrorMsg('Please select an upcoming session before paying.');
      return;
    }

    submittingRef.current = true;
    cancelListingRead();
    const ownerId = user?.id ?? '';

    const outcome = user
      ? await runBookingAttempt(
          attemptRef.current,
          {
            sessionId: selectedSession.id,
            adults: effectiveAdults,
            youths: effectiveYouths,
            paymentMethod: 'promptpay',
            selectedOptions: selectedOptionInputs,
          },
          user.id,
          async () => {
            // The check found no Booking, and the order on screen can no longer be sent
            if (orderProblem) {
              return {
                booking: null,
                error: orderProblem,
                failedAt: 'create' as const,
                slipCheckQueued: false,
              };
            }
            return bookingActions.createPaid({
              ownerId,
              slip: {
                blob: preparedSlip.blob,
                filename: preparedSlip.filename,
              },
              sessionId: selectedSession.id,
              adults: effectiveAdults,
              youths: effectiveYouths,
              guestName,
              guestContact: trimmedContact,
              transferSlipRefHint: slipRefHint,
              guestNote: guestNote || null,
              ...(staticPromptPay?.id
                ? { promptPayQrId: staticPromptPay.id }
                : {}),
              ...(selectedOptionInputs && selectedOptionInputs.length > 0
                ? { selectedOptions: selectedOptionInputs }
                : {}),
            });
          },
          {
            findExisting: (userId, attempt) =>
              bookingActions.findExisting(userId, attempt),
            networkFailureCount: connectivity.getFailureCount,
          },
        )
      : null;
    // A found Booking leads to the ticket, so the page stays as it is until then
    if (outcome?.kind !== 'existing') {
      setUnresolved(attemptRef.current.current !== null);
    }

    // With no Booking made, a changed User gets no message about the earlier one
    const droppedForNewUser =
      outcome !== null &&
      outcome.kind !== 'existing' &&
      !(outcome.kind === 'created' && outcome.result.booking) &&
      getUserId() !== ownerId;
    if (!outcome || droppedForNewUser) {
      setIsSubmitting(false);
      submittingRef.current = false;
      return;
    }
    if (outcome.kind === 'check_failed') {
      setIsSubmitting(false);
      submittingRef.current = false;
      setErrorMsg(knownBookingError(outcome.error, SUBMIT_FAILED));
      return;
    }
    const result =
      outcome.kind === 'existing'
        ? await recoverPaidBooking(outcome.booking, requestSlipCheck)
        : outcome.result;

    if (result.failedAt === 'upload') {
      setIsSubmitting(false);
      submittingRef.current = false;
      setErrorMsg(
        outcome.kind === 'created' && outcome.lostConnection
          ? LOST_CONNECTION_MESSAGE
          : knownBookingError(
              result.error,
              'Failed to upload Transfer Slip. Please try again.',
            ),
      );
      return;
    }

    if (slug) invalidateListingCache(slug);

    if (result.error || !result.booking) {
      submittingRef.current = false;
      const lost = outcome.kind === 'created' && outcome.lostConnection;
      const reason = lost ? null : refusalReason(result.error);
      if (reason) {
        setRefusal({ reason, readAt, startsAt: selectedSession.startsAt });
      }
      // Still submitting, so the raw error never shows ahead of what the read says
      if (slug) await resolveWithin(refreshListing(), CHECK_BEFORE_PAY_MS);
      setErrorMsg(
        lost
          ? LOST_CONNECTION_MESSAGE
          : knownBookingError(result.error, SUBMIT_FAILED),
      );
      setIsSubmitting(false);
      return;
    }

    track('slip_uploaded', slug ? { listing_slug: slug } : undefined);
    updateProfile({
      name: guestName,
      contact: trimmedContact,
    });
    void refreshProfileAndStudio();
    showToast(
      result.slipCheckQueued ? t('pay.checkingToast') : t('pay.heldToast'),
    );
    navigate(`/booking/${result.booking.id}/ticket`, {
      replace: true,
      state: {
        justBooked: true,
        ...(result.slipCheckQueued ? { slipChecking: true } : {}),
      },
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-h-0 flex-1 flex-col bg-background"
      noValidate
    >
      <header className="relative flex shrink-0 items-center justify-center px-5 pb-2.5 pt-4">
        <button
          type="button"
          onClick={() =>
            navigate(
              `/listings/${listing.slug}/review?${reviewParams.toString()}`,
              {
                replace: true,
                state: reviewNavState(),
              },
            )
          }
          aria-label={t('pay.back')}
          className="absolute left-5 flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="gs-title text-[26px] text-foreground">
          {t('pay.title')}
        </h1>
      </header>

      <div className="relative flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-1.5">
        {unavailable && (
          <UnavailableNotice
            reason={unavailable}
            party={formatPartySummary(
              {
                adults: effectiveAdults,
                youths: effectiveYouths,
                selectedOptions: resolvedSelectedOptions,
              },
              language,
            )}
            orderProblem={orderProblem}
            paid={order.firstTotal > 0}
            paidTo={
              order.firstTotal > 0 && staticPromptPay?.qrImageUrl
                ? {
                    name:
                      staticPromptPay.accountName ||
                      filledText(t, 'hostName', listing.hostName),
                    promptPayId: staticPromptPay.promptPayId,
                    firstAmount: order.firstTotal,
                    amount: totalPrice,
                  }
                : undefined
            }
            onChoose={() => {
              if (unavailable === 'removed') {
                navigate('/discover', { replace: true });
                return;
              }
              // A changed order keeps its Session, or the date step would pick another day
              const params =
                unavailable === 'order' ? reviewParams : chooseParams;
              navigate(`/listings/${listing.slug}/book?${params.toString()}`, {
                replace: true,
                state: reviewNavState(),
              });
            }}
          />
        )}

        <PaySummaryBar
          title={listing.title}
          date={shownDate}
          time={shownTime}
          adults={effectiveAdults}
          youths={effectiveYouths}
          selectedOptions={resolvedSelectedOptions}
          totalPrice={totalPrice}
        />

        {!unavailable && (
          <>
            {isFreeCheckout && (
              <FreeListingNotice
                reviewUrl={`/listings/${listing.slug}/review?${reviewParams.toString()}`}
                getNavState={reviewNavState}
              />
            )}

            {!isFreeCheckout && totalPrice !== order.firstTotal && (
              <PayPriceNotice from={order.firstTotal} to={totalPrice} />
            )}

            {qrChanged && !requiresSignIn && (
              <QrChangedNotice
                hasNewQr={Boolean(latestQr)}
                disabled={isSubmitting || processingSlip}
                focusKey={qrNoticeFocus}
                onPaidOldQr={handlePaidOldQr}
                onShowNewQr={handleShowNewQr}
              />
            )}

            {/* Single PromptPay-only payment header (ADR 0001) */}
            {requiresSignIn && !isFreeCheckout ? (
              <SignInQrCard totalPrice={totalPrice} onSignIn={startSignIn} />
            ) : (
              <PromptPayQrCard
                ref={qrCardRef}
                hostName={listing.hostName}
                staticPromptPay={staticPromptPay}
                hasStaticPromptPay={hasStaticPromptPay}
                imageSrc={qrImage.src}
                imageFailed={qrImage.failed}
                onImageError={qrImage.reload}
                onImageRetry={qrImage.retry}
                paymentError={paymentError}
                onRetry={() => void refreshListing()}
                totalPrice={totalPrice}
                copiedId={copiedId}
                busy={qrBusy}
                onSaveQr={saveQr}
                onCopyId={copyId}
              />
            )}

            <PayCancellationNotice
              isNonRefundable={isNonRefundable}
              cancellationPolicyCode={listing.cancellationPolicyCode}
            />

            {!detailsWaiting && !guestFromState.contact && (
              <PayContactField
                value={guestContact}
                onChange={(value) => {
                  setGuestContact(value);
                  setErrorMsg(null);
                }}
              />
            )}

            <TransferSlipUpload
              adults={effectiveAdults}
              youths={effectiveYouths}
              selectedOptions={resolvedSelectedOptions}
              hostName={listing.hostName}
              preparedSlip={preparedSlip}
              processingSlip={processingSlip}
              slipError={slipError}
              isSubmitting={isSubmitting}
              fileInputRef={fileInputRef}
              onFileChange={(e) => void handleSlipFileChange(e)}
              onRemove={handleRemoveSlip}
              gateNotice={
                slipGate
                  ? {
                      reason: slipGate,
                      canTryAnother: gateFailures < SLIP_GATE_MAX_TRIES,
                      onTryAnother: () => fileInputRef.current?.click(),
                      onSendAnyway: () => setSlipGate(null),
                    }
                  : null
              }
            />

            {errorMsg && errorMsg !== orderProblem && (
              <PayAlert>{bookingErrorText(t, errorMsg)}</PayAlert>
            )}
          </>
        )}
      </div>

      {!unavailable && (
        <PayFooter
          totalPrice={totalPrice}
          requiresSignIn={requiresSignIn}
          loginRedirectUrl={loginRedirectUrl}
          onSignIn={startSignIn}
          canSubmit={canSubmit}
          isSubmitting={isSubmitting}
        />
      )}
    </form>
  );
}
