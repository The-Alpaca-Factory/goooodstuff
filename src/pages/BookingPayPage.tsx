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
import { ownProfileName } from '../utils/ownProfileName';
import { invalidateListingCache } from '../services/listingPrefetch';
import { CheckoutListingNotFound } from '../components/booking/CheckoutListingStates';
import { FreeListingNotice } from '../components/booking/FreeListingNotice';
import { PayAlert } from '../components/booking/PayAlert';
import { PayCancellationNotice } from '../components/booking/PayCancellationNotice';
import { PayContactField } from '../components/booking/PayContactField';
import { PayFooter } from '../components/booking/PayFooter';
import { PaySummaryBar } from '../components/booking/PaySummaryBar';
import { PromptPayQrCard } from '../components/booking/PromptPayQrCard';
import { QrChangedNotice } from '../components/booking/QrChangedNotice';
import { useShownPromptPayQr } from '../components/booking/useShownPromptPayQr';
import { TransferSlipUpload } from '../components/booking/TransferSlipUpload';
import { PayPriceNotice } from '../components/booking/PayPriceNotice';
import { useHeldOrder } from '../components/booking/useHeldOrder';
import { useHeldSession } from '../components/booking/useHeldSession';
import { useLiveListing } from '../components/booking/useLiveListing';
import { requiresUserSignIn } from '../utils/authStatus';
import { computeBookingTotal } from '../utils/bookingTotal';
import {
  encodeSelectedOptionsParam,
  optionQuantitiesToInputs,
  resolveSelectedBookingOptions,
} from '../utils/bookingOptions';
import { formatPartySummary } from '../utils/format';
import { isSafeQrImageUrl } from '../utils/url';
import { createListingNavState, getListingOrigin } from '../utils/navigation';
import {
  pickCheckoutDate,
  pickCheckoutTime,
} from '../utils/bookingSessionSelection';
import { resolveInitialContact } from '../utils/bookingContact';
import { copyTextToClipboard } from '../utils/browserActions';
import {
  beginSignIn,
  beginSignInWithHandoff,
  readCheckout,
  resumeCheckout,
  saveCheckoutInHistory,
  updateCheckout,
} from '../checkout/checkout';
import { savePromptPayQr } from '../utils/promptpayQrDownload';
import type { PreparedSlip } from '../utils/transferSlip';
import { compressSlipImage } from '../utils/transferSlipImage';
import {
  isSlipCheckEnabled,
  readSlipRef,
  runSlipGate,
  SLIP_GATE_MAX_TRIES,
} from '../services/slipCheckService';
export default function BookingPayPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const origin = getListingOrigin(location.state);
  const [guestFromState] = useState(() => readCheckout(location));
  const { bookingActions, profile, updateProfile, showToast } = useAppStore();
  const { authLoading, user } = useAuthSession();
  const { dbProfile, refreshProfileAndStudio } = useAccount();
  useEffect(() => {
    // Wait for auth: the email link's tokens are in the URL hash, and Supabase must read and clear them before this replace drops the hash
    if (authLoading) return;
    // No once-guard: Login can navigate here a second time and bring the handoff code back
    const resume = resumeCheckout(
      {
        pathname: location.pathname,
        search: location.search,
        state: location.state,
      },
      guestFromState,
    );
    if (!resume) return;
    navigate(resume.to, { replace: true, state: resume.state });
  }, [
    authLoading,
    guestFromState,
    location.pathname,
    location.search,
    location.state,
    navigate,
  ]);

  const {
    liveListing: listing,
    refreshListing,
    recheckListing,
    cancelListingRead,
    fetchingListing,
  } = useLiveListing(slug);
  const latestQr = isSafeQrImageUrl(listing?.promptPayQr?.qrImageUrl)
    ? listing?.promptPayQr
    : undefined;
  const {
    shownQr: staticPromptPay,
    qrChanged,
    keepShownQr,
    showLatestQr,
  } = useShownPromptPayQr(latestQr);
  const hasStaticPromptPay = Boolean(staticPromptPay?.qrImageUrl);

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
      resolveInitialContact(dbProfile?.contact_phone_or_line, profile.contact),
  );
  const [copiedId, setCopiedId] = useState(false);
  const [preparedSlip, setPreparedSlip] = useState<PreparedSlip | null>(null);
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

  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyIdTimerRef = useRef<number | null>(null);
  const qrCardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (guestContact.trim()) return;
    const nextContact = resolveInitialContact(
      dbProfile?.contact_phone_or_line,
      profile.contact,
    );
    if (nextContact) setGuestContact(nextContact);
  }, [dbProfile?.contact_phone_or_line, profile.contact, guestContact]);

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

  useEffect(() => {
    return () => {
      if (copyIdTimerRef.current !== null) {
        window.clearTimeout(copyIdTimerRef.current);
      }
    };
  }, []);

  if (fetchingListing && !listing) {
    return <LoadingScreen message="Loading PromptPay checkout…" />;
  }

  if (!listing || !order) {
    return <CheckoutListingNotFound onRetry={() => void refreshListing()} />;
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
  const isSessionSoldOut = Boolean(selectedSession && !bookingTotal.seatsFit);
  const requiresSignIn = requiresUserSignIn({
    authLoading,
    hasSupabaseUser: Boolean(user),
  });
  const currentUrl = `${location.pathname}${location.search}`;
  const loginRedirectUrl = beginSignIn(currentUrl).to;

  const isNonRefundable = listing.cancellationPolicyCode === 'non_refundable';
  const encodedOptions = isPackageOrder
    ? encodeSelectedOptionsParam(order.quantities, pricingOptions)
    : null;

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

  const guestName =
    guestFromState.name ||
    dbProfile?.display_name?.trim() ||
    ownProfileName(profile, user?.id) ||
    'Guest';
  const guestNote = guestFromState.note ?? '';
  const startSignIn = () => {
    const guest = updateCheckout(guestFromState, guestContact);
    const signIn = beginSignInWithHandoff(location, guest);
    const current = saveCheckoutInHistory(location, guest);
    navigate(current.to, { replace: true, state: current.state });
    navigate(signIn.to, { state: signIn.state });
  };
  // Going back to Review keeps the details the Guest entered
  const reviewNavState = createListingNavState(
    origin,
    updateCheckout(guestFromState, guestContact),
  );

  const canSubmit =
    !isSubmitting &&
    !processingSlip &&
    (unresolved || (!isFreeCheckout && !isSessionSoldOut && !orderProblem)) &&
    hasStaticPromptPay &&
    !qrChanged &&
    Boolean(preparedSlip) &&
    slipGate === null &&
    (requiresSignIn || guestContact.trim().length > 0);

  const handleSaveQr = async () => {
    if (!staticPromptPay?.qrImageUrl) return;
    const saved = await savePromptPayQr(
      staticPromptPay.qrImageUrl,
      listing.slug,
    );
    showToast(
      saved
        ? 'PromptPay QR saved'
        : 'Could not save the PromptPay QR. Take a screenshot instead.',
    );
  };

  const handleCopyPromptPayId = async () => {
    if (!staticPromptPay?.promptPayId) return;
    const copied = await copyTextToClipboard(staticPromptPay.promptPayId);
    if (copyIdTimerRef.current !== null) {
      window.clearTimeout(copyIdTimerRef.current);
      copyIdTimerRef.current = null;
    }
    if (!copied) {
      setCopiedId(false);
      showToast('Could not copy the PromptPay ID');
      return;
    }
    setCopiedId(true);
    copyIdTimerRef.current = window.setTimeout(() => {
      setCopiedId(false);
    }, 1800);
    showToast('PromptPay ID copied');
  };

  const handleSlipFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file still fires onChange
    e.target.value = '';
    if (!file) return;

    setSlipError(null);
    setErrorMsg(null);
    setProcessingSlip(true);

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
        err instanceof Error
          ? err.message
          : 'Could not read that image. Please try another screenshot.',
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

  // The focused button goes away with the notice, so focus moves on to the QR
  const handlePaidOldQr = () => {
    keepShownQr();
    qrCardRef.current?.focus();
  };

  const handleShowNewQr = () => {
    showLatestQr();
    handleRemoveSlip();
    setCopiedId(false);
    qrCardRef.current?.focus();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting || processingSlip || qrChanged) return;

    if (requiresSignIn) {
      startSignIn();
      return;
    }

    if (orderProblem && !unresolved) return;

    if (isFreeCheckout && !unresolved) {
      navigate(`/listings/${listing.slug}/review?${reviewParams.toString()}`, {
        replace: true,
        state: reviewNavState,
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

    const outcome = user
      ? await runBookingAttempt(
          attemptRef.current,
          {
            sessionId: selectedSession.id,
            adults: effectiveAdults,
            youths: effectiveYouths,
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
    setIsSubmitting(false);
    // A found Booking leads to the ticket, so the page stays as it is until then
    if (outcome?.kind !== 'existing') {
      setUnresolved(attemptRef.current.current !== null);
    }

    if (!outcome) {
      submittingRef.current = false;
      return;
    }
    if (outcome.kind === 'check_failed') {
      submittingRef.current = false;
      setErrorMsg(outcome.error);
      return;
    }
    const result =
      outcome.kind === 'existing'
        ? await recoverPaidBooking(outcome.booking, requestSlipCheck)
        : outcome.result;

    if (result.failedAt === 'upload') {
      submittingRef.current = false;
      setErrorMsg(
        outcome.kind === 'created' && outcome.lostConnection
          ? LOST_CONNECTION_MESSAGE
          : (result.error ??
              'Failed to upload Transfer Slip. Please try again.'),
      );
      return;
    }

    if (slug) invalidateListingCache(slug);

    if (result.error || !result.booking) {
      submittingRef.current = false;
      setErrorMsg(
        outcome.kind === 'created' && outcome.lostConnection
          ? LOST_CONNECTION_MESSAGE
          : (result.error ??
              'Unable to submit your Transfer Slip right now. Please try again.'),
      );
      if (slug) await refreshListing();
      return;
    }

    track('slip_uploaded', slug ? { listing_slug: slug } : undefined);
    updateProfile({
      name: guestName,
      contact: trimmedContact,
    });
    void refreshProfileAndStudio();
    showToast(
      result.slipCheckQueued
        ? 'Transfer Slip submitted! Checking your slip now.'
        : 'Transfer Slip submitted! Your seats are held while the Host verifies payment.',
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
                state: reviewNavState,
              },
            )
          }
          aria-label="Back to review"
          className="absolute left-5 flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="gs-title text-[26px] text-foreground">PromptPay</h1>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-5 pt-1.5">
        <PaySummaryBar
          title={listing.title}
          date={selectedDate}
          time={selectedTime}
          adults={effectiveAdults}
          youths={effectiveYouths}
          selectedOptions={resolvedSelectedOptions}
          totalPrice={totalPrice}
        />

        {isFreeCheckout && (
          <FreeListingNotice
            reviewUrl={`/listings/${listing.slug}/review?${reviewParams.toString()}`}
            navState={reviewNavState}
          />
        )}

        {!isFreeCheckout && totalPrice !== order.firstTotal && (
          <PayPriceNotice from={order.firstTotal} to={totalPrice} />
        )}

        {qrChanged && (
          <QrChangedNotice
            hasNewQr={Boolean(latestQr)}
            disabled={isSubmitting || processingSlip}
            onPaidOldQr={handlePaidOldQr}
            onShowNewQr={handleShowNewQr}
          />
        )}

        {/* Single PromptPay-only payment header (ADR 0001) */}
        <PromptPayQrCard
          ref={qrCardRef}
          hostName={listing.hostName}
          staticPromptPay={staticPromptPay}
          hasStaticPromptPay={hasStaticPromptPay}
          totalPrice={totalPrice}
          copiedId={copiedId}
          onSaveQr={() => void handleSaveQr()}
          onCopyId={() => void handleCopyPromptPayId()}
        />

        <PayCancellationNotice
          isNonRefundable={isNonRefundable}
          cancellationPolicyCode={listing.cancellationPolicyCode}
        />

        {!guestFromState.contact && (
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

        {orderProblem && !unresolved && <PayAlert>{orderProblem}</PayAlert>}

        {isSessionSoldOut && !unresolved && (
          <PayAlert>
            This session is no longer available for{' '}
            {formatPartySummary({
              adults: effectiveAdults,
              youths: effectiveYouths,
              selectedOptions: resolvedSelectedOptions,
            })}
            . Go back to choose another session.
          </PayAlert>
        )}

        {errorMsg && errorMsg !== orderProblem && (
          <PayAlert>{errorMsg}</PayAlert>
        )}
      </div>

      <PayFooter
        totalPrice={totalPrice}
        requiresSignIn={requiresSignIn}
        loginRedirectUrl={loginRedirectUrl}
        onSignIn={startSignIn}
        canSubmit={canSubmit}
        isSubmitting={isSubmitting}
      />
    </form>
  );
}
