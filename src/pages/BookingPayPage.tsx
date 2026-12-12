import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { track } from '../services/analytics';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';
import { fetchPublishedListingBySlug } from '../services/listingsService';
import { invalidateListingCache } from '../services/listingPrefetch';
import {
  createPaidBooking,
  uploadTransferSlip,
} from '../services/bookingsService';
import {
  CheckoutListingNotFound,
  CheckoutLoading,
} from '../components/booking/CheckoutListingStates';
import { FreeListingNotice } from '../components/booking/FreeListingNotice';
import { PayAlert } from '../components/booking/PayAlert';
import { PayCancellationNotice } from '../components/booking/PayCancellationNotice';
import { PayContactField } from '../components/booking/PayContactField';
import { PayFooter } from '../components/booking/PayFooter';
import { PaySummaryBar } from '../components/booking/PaySummaryBar';
import { PromptPayQrCard } from '../components/booking/PromptPayQrCard';
import { TransferSlipUpload } from '../components/booking/TransferSlipUpload';
import type { Session } from '../types';
import { useLiveListing } from '../components/booking/useLiveListing';
import { buildLoginRedirectUrl, requiresUserSignIn } from '../utils/authStatus';
import { isSafeQrImageUrl } from '../utils/url';
import {
  createListingNavState,
  getGuestDetails,
  getListingOrigin,
} from '../utils/navigation';
import {
  pickCheckoutDate,
  pickCheckoutSession,
  pickCheckoutTime,
} from '../utils/bookingSessionSelection';
import { copyTextToClipboard } from '../utils/browserActions';
import {
  clearGuestHandoff,
  GUEST_HANDOFF_PARAM,
  readGuestHandoff,
  saveGuestHandoff,
} from '../utils/guestHandoff';
import { savePromptPayQr } from '../utils/promptpayQrDownload';
import type { PreparedSlip } from '../utils/transferSlip';
import { compressSlipImage } from '../utils/transferSlipImage';
import {
  isSlipCheckEnabled,
  readSlipRef,
  requestSlipCheck,
  runSlipGate,
  SLIP_GATE_MAX_TRIES,
} from '../services/slipCheckService';
export default function BookingPayPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const origin = getListingOrigin(location.state);
  const handoffNonce = searchParams.get(GUEST_HANDOFF_PARAM);
  const [guestFromState] = useState(() => {
    const fromState = getGuestDetails(location.state);
    return Object.keys(fromState).length > 0
      ? fromState
      : readGuestHandoff(location.pathname, handoffNonce);
  });
  const {
    createBooking,
    getListing,
    listingsLoading,
    profile,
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
  const handoffHandled = useRef(false);
  useEffect(() => {
    // Wait for auth: the email link's tokens are in the URL hash, and Supabase must read and clear them before this replace drops the hash
    if (!handoffNonce || authLoading || handoffHandled.current) return;
    handoffHandled.current = true;
    clearGuestHandoff();
    // Drop the used code from the URL, and keep the details in history state so a reload still has them
    const params = new URLSearchParams(location.search);
    params.delete(GUEST_HANDOFF_PARAM);
    const query = params.toString();
    navigate(`${location.pathname}${query ? `?${query}` : ''}`, {
      replace: true,
      state:
        Object.keys(guestFromState).length > 0
          ? createListingNavState(origin, guestFromState)
          : location.state,
    });
  }, [
    authLoading,
    guestFromState,
    handoffNonce,
    location.pathname,
    location.search,
    location.state,
    navigate,
    origin,
  ]);

  const storeListing = getListing(slug);
  const { liveListing, setLiveListing, fetchingListing } = useLiveListing(
    slug,
    storeListing,
    isSupabaseConfigured,
  );

  const listing =
    liveListing ?? (storeListing?.cardOnly ? undefined : storeListing);
  const staticPromptPay = isSafeQrImageUrl(listing?.promptPayQr?.qrImageUrl)
    ? listing?.promptPayQr
    : undefined;
  const hasStaticPromptPay = Boolean(staticPromptPay?.qrImageUrl);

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

  const adults = useMemo(() => {
    const parsed = Number.parseInt(searchParams.get('adults') ?? '1', 10);
    if (Number.isNaN(parsed)) return 1;
    return Math.max(0, parsed);
  }, [searchParams]);

  const youths = useMemo(() => {
    if (listing && !listing.youthAllowed) return 0;
    const raw = searchParams.get('youth') ?? searchParams.get('youths') ?? '0';
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) return 0;
    return Math.max(0, parsed);
  }, [listing, searchParams]);

  const safeAdults = adults + youths === 0 ? 1 : adults;

  const [guestContact, setGuestContact] = useState(
    () =>
      guestFromState.contact ||
      dbProfile?.contact_phone_or_line?.trim() ||
      profile.contact?.trim() ||
      '',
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

  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyIdTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (guestContact.trim()) return;
    const dbContact = dbProfile?.contact_phone_or_line?.trim();
    if (dbContact) {
      setGuestContact(dbContact);
    }
  }, [dbProfile?.contact_phone_or_line, guestContact]);

  useEffect(() => {
    return () => {
      if (copyIdTimerRef.current !== null) {
        window.clearTimeout(copyIdTimerRef.current);
      }
    };
  }, []);

  if ((fetchingListing || listingsLoading) && !listing) {
    return <CheckoutLoading message="Loading PromptPay checkout…" />;
  }

  if (!listing) {
    return <CheckoutListingNotFound />;
  }

  const totalGuests = safeAdults + youths;
  const totalPrice = safeAdults * listing.price + youths * listing.youthPrice;
  const isFreeListing = listing.price === 0 && totalPrice === 0;
  const isSessionSoldOut = Boolean(
    selectedSession &&
    (selectedSession.status !== 'open' ||
      selectedSession.remainingSeats < totalGuests),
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

  const reviewParams = new URLSearchParams({
    date: selectedDate,
    time: selectedTime,
    adults: String(safeAdults),
    youth: String(youths),
  });
  if (selectedSession) {
    reviewParams.set('sessionId', selectedSession.id);
  }

  const guestName =
    guestFromState.name ||
    dbProfile?.display_name?.trim() ||
    profile.name?.trim() ||
    'Guest';
  const guestNote = guestFromState.note ?? '';
  const startSignIn = () => {
    const nonce = saveGuestHandoff(location.pathname, {
      ...guestFromState,
      contact: guestContact.trim() || undefined,
    });
    const params = new URLSearchParams(location.search);
    if (nonce) params.set(GUEST_HANDOFF_PARAM, nonce);
    const returnUrl = `${location.pathname}?${params.toString()}`;
    navigate(buildLoginRedirectUrl(returnUrl), { state: { from: returnUrl } });
  };
  // Going back to Review keeps the details the Guest entered
  const reviewNavState = createListingNavState(origin, {
    ...guestFromState,
    contact: guestContact.trim() || undefined,
  });

  const canSubmit =
    !isSubmitting &&
    !processingSlip &&
    !isFreeListing &&
    !isSessionSoldOut &&
    hasStaticPromptPay &&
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
      if (isSupabaseConfigured) {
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting || processingSlip) return;

    if (requiresSignIn) {
      startSignIn();
      return;
    }

    if (isFreeListing) {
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

    if (isSupabaseConfigured) {
      if (!selectedSession) {
        setIsSubmitting(false);
        setErrorMsg('Please select an upcoming session before paying.');
        return;
      }

      const upload = await uploadTransferSlip(
        preparedSlip.blob,
        preparedSlip.filename,
      );
      if (upload.error || !upload.path) {
        setIsSubmitting(false);
        setErrorMsg(
          upload.error ?? 'Failed to upload Transfer Slip. Please try again.',
        );
        return;
      }

      const result = await createPaidBooking({
        sessionId: selectedSession.id,
        adults: safeAdults,
        youths,
        guestName,
        guestContact: trimmedContact,
        transferSlipPath: upload.path,
        transferSlipRefHint: slipRefHint,
        guestNote: guestNote || null,
      });

      const slipCheckQueued =
        result.booking && !result.error
          ? await requestSlipCheck(result.booking.id)
          : false;
      setIsSubmitting(false);
      if (slug) invalidateListingCache(slug);

      if (result.error || !result.booking) {
        setErrorMsg(
          result.error ??
            'Unable to submit your Transfer Slip right now. Please try again.',
        );
        if (slug) {
          const { listing: freshListing } =
            await fetchPublishedListingBySlug(slug);
          if (freshListing) setLiveListing(freshListing);
        }
        return;
      }

      track('slip_uploaded', slug ? { listing_slug: slug } : undefined);
      updateProfile({
        name: guestName,
        contact: trimmedContact,
      });
      void refreshProfileAndStudio();
      void refreshPublicListings();
      showToast(
        slipCheckQueued
          ? 'Transfer Slip submitted! Checking your slip now.'
          : 'Transfer Slip submitted! Your seats are held while the Host verifies payment.',
      );
      navigate(`/booking/${result.booking.id}/ticket`, {
        replace: true,
        ...(slipCheckQueued ? { state: { slipChecking: true } } : {}),
      });
      return;
    }

    // Local preview fallback when Supabase env vars are absent
    const booking = createBooking({
      activitySlug: listing.slug,
      activityTitle: listing.title,
      activityImage: listing.images[0]?.url ?? '',
      category: listing.category,
      customCategoryLabel:
        listing.category === 'Other'
          ? listing.customCategoryLabel?.trim() || undefined
          : undefined,
      neighborhood: listing.neighborhood,
      meetingPoint: listing.meetingPoint,
      hostName: listing.hostName,
      date: selectedDate,
      time: selectedTime,
      durationLabel: listing.durationLabel,
      adults: safeAdults,
      youths,
      unitAdultPrice: listing.price,
      unitYouthPrice: listing.youthPrice,
      totalPrice,
      guestName,
      guestContact: trimmedContact,
      guestNote: guestNote || undefined,
      notes: guestNote || undefined,
      paymentMethod: 'promptpay',
    });

    setIsSubmitting(false);
    updateProfile({ contact: trimmedContact });
    showToast('Transfer Slip submitted! Your seats are held.');
    navigate(`/booking/${booking.id}/ticket`, { replace: true });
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
          totalGuests={totalGuests}
          totalPrice={totalPrice}
        />

        {isFreeListing && (
          <FreeListingNotice
            reviewUrl={`/listings/${listing.slug}/review?${reviewParams.toString()}`}
            navState={reviewNavState}
          />
        )}

        {/* Single PromptPay-only payment header (ADR 0001) */}
        <PromptPayQrCard
          hostName={listing.hostName}
          staticPromptPay={staticPromptPay}
          hasStaticPromptPay={hasStaticPromptPay}
          totalPrice={totalPrice}
          copiedId={copiedId}
          onSaveQr={() => void handleSaveQr()}
          onCopyId={() => void handleCopyPromptPayId()}
        />

        <PayCancellationNotice isNonRefundable={isNonRefundable} />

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
          totalGuests={totalGuests}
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

        {isSessionSoldOut && (
          <PayAlert>
            This session doesn&apos;t have enough seats left for {totalGuests}{' '}
            {totalGuests === 1 ? 'guest' : 'guests'}. Go back to choose another
            session.
          </PayAlert>
        )}

        {errorMsg && <PayAlert>{errorMsg}</PayAlert>}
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
