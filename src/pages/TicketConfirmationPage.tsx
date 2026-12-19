import { useEffect, useRef, useState } from 'react';
import { LoadingScreen } from '../components/LoadingScreen';
import { OfflineScreen } from '../components/OfflineScreen';
import { useOnline } from '../hooks/useConnectivity';
import { useOfflineCopy } from '../hooks/useOfflineCopy';
import { isNetworkFailureMessage } from '../utils/offlineCopy';
import { OfflineTicketInfo } from '../components/booking/OfflineBookings';
import { fromOfflineBooking } from '../services/offlineBookingsSync';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Lock,
  MapPin,
  MessageCircle,
  RefreshCw,
  Star,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuthSession } from '../store/auth';
import type { LiveBooking } from '../services/bookingsService';
import {
  useBookingHostContactQuery,
  useBookingQuery,
  useInvalidateBookings,
} from '../hooks/useGuestBookings';
import { copyTextToClipboard } from '../utils/browserActions';
import { getSafeGoogleMapsUrl } from '../utils/studioProfile';
import {
  SLIP_POLL_TIMEOUT_MS,
  isSlipCheckSettled,
  slipPollDelay,
} from '../utils/slipPolling';
import { isLiveBooking } from '../services/bookingDisplay';
import { getGuestCancellationEligibility } from '../services/cancellationService';
import { TicketCard } from '../components/booking/TicketCard';
import { useGuestCancel } from '../components/booking/useGuestCancel';
import { CancelBookingModal } from '../components/booking/CancelBookingModal';
import { InstallCard } from '../components/install/InstallCard';
import { PushCard } from '../components/push/PushCard';
import { SlipCheckPanel } from '../components/booking/SlipCheckPanel';
import {
  createListingNavState,
  getNotificationsReturn,
} from '../utils/navigation';
import type { Booking } from '../types';

function resolveHeaderTitle(booking: Booking | LiveBooking): string {
  if (isLiveBooking(booking)) {
    switch (booking.dbStatus) {
      case 'confirmed':
        return "You're going!";
      case 'checked_in':
        return 'Checked-In Ticket';
      case 'pending_verification':
        return 'Pending Host Verification';
      case 'rejected':
        return 'Booking Rejected';
      case 'cancelled_refund_pending':
        return 'Refund Pending';
      case 'refunded':
        return 'Refunded Booking';
      case 'cancelled':
        return 'Cancelled Ticket';
    }
  }
  if (booking.status === 'cancelled') return 'Cancelled Ticket';
  if (booking.status === 'completed') return 'Checked-In Ticket';
  return "You're going!";
}

export default function TicketConfirmationPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const notificationsReturn = getNotificationsReturn(location.state);
  const { showToast } = useAppStore();
  const { authLoading, user, offlineUserId } = useAuthSession();

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [copiedContact, setCopiedContact] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const [justBooked] = useState(() =>
    Boolean((location.state as { justBooked?: boolean } | null)?.justBooked),
  );

  // Set by checkout (or a replacement) when the Worker queued a Slip Check; polling ends at the result or after a timeout
  const [checkingSlip, setCheckingSlip] = useState<boolean>(
    Boolean(
      (location.state as { slipChecking?: boolean } | null)?.slipChecking,
    ),
  );
  const [slipQueued, setSlipQueued] = useState(checkingSlip);
  // A Booking cached from before this visit must not end the check: only a read after mount can
  const mountedAt = useRef(Date.now());

  const online = useOnline();
  const query = useBookingQuery(id, {
    refetchInterval: ({ booking, failed, dataUpdatedAt }) =>
      slipPollDelay({
        checking: checkingSlip,
        booking: failed && dataUpdatedAt < mountedAt.current ? null : booking,
      }),
  });
  const invalidateBookings = useInvalidateBookings();
  const fetchError = query.isError ? query.error.message : null;
  // A cached Booking that no read has confirmed since mount must not hide a failed read; while a read runs, show loading
  const unconfirmed = query.isError && query.dataUpdatedAt < mountedAt.current;
  const loadingLive =
    Boolean(user) && (query.isPending || (unconfirmed && query.isFetching));
  const liveBooking = unconfirmed ? null : (query.data ?? null);

  useEffect(() => {
    if (!checkingSlip || !liveBooking) return;
    if (
      query.dataUpdatedAt >= mountedAt.current &&
      isSlipCheckSettled(liveBooking)
    ) {
      setCheckingSlip(false);
    }
  }, [checkingSlip, liveBooking, query.dataUpdatedAt]);

  useEffect(() => {
    if (unconfirmed && !query.isFetching) setCheckingSlip(false);
  }, [unconfirmed, query.isFetching]);

  useEffect(() => {
    if (!checkingSlip) return;
    const timer = window.setTimeout(
      () => setCheckingSlip(false),
      SLIP_POLL_TIMEOUT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [checkingSlip]);

  const { cancelling, cancelError, setCancelError, confirmCancel } =
    useGuestCancel(async () => {
      setCancelModalOpen(false);
    }, liveBooking?.activitySlug);

  // With no connection, the saved copy of this Ticket stands in for a read that cannot run (#447)
  const copyOwnerId = user?.id ?? offlineUserId;
  const wantCopy =
    copyOwnerId !== null &&
    liveBooking === null &&
    (user
      ? query.isError &&
        (!online || isNetworkFailureMessage(query.error.message))
      : true);
  const offlineCopy = useOfflineCopy(copyOwnerId, wantCopy);
  const savedBooking = wantCopy
    ? (offlineCopy.copy?.bookings.find((b) => b.id === id) ?? null)
    : null;
  const fromCopy = savedBooking !== null;

  const isSupabaseBooking =
    !fromCopy &&
    liveBooking !== null &&
    isLiveBooking(liveBooking) &&
    liveBooking.source === 'supabase';
  const canShowHostContact = Boolean(
    isSupabaseBooking && liveBooking && liveBooking.dbStatus !== 'rejected',
  );
  const hostContactQuery = useBookingHostContactQuery(
    liveBooking?.id,
    canShowHostContact,
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const booking: Booking | LiveBooking | undefined =
    liveBooking ??
    (savedBooking ? fromOfflineBooking(savedBooking) : undefined);

  if (
    (authLoading || loadingLive || (wantCopy && offlineCopy.loading)) &&
    !booking
  ) {
    return <LoadingScreen message="Loading your Ticket…" />;
  }

  if (!authLoading && !user && !booking && !offlineUserId) {
    const returnUrl = `${location.pathname}${location.search}`;
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
          <Lock size={24} />
        </div>
        <h1 className="gs-title mt-5 text-3xl text-foreground">
          Sign in to view Ticket
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Tickets are private to your account. Sign in to access your booking
          code and check-in QR.
        </p>
        <div className="mt-6 flex w-full max-w-[260px] flex-col gap-2.5">
          <Link
            to={`/login?redirect=${encodeURIComponent(returnUrl)}`}
            state={{ from: returnUrl }}
            className="gs-btn w-full bg-brand px-6 text-brand-foreground"
          >
            SIGN IN
          </Link>
          <Link
            to="/discover"
            className="gs-btn w-full border border-border bg-background px-6 text-foreground"
          >
            BACK TO DISCOVER
          </Link>
        </div>
      </div>
    );
  }

  // Online with a saved session that waits for its refresh: the Ticket is not in the copy, so wait for the session, not a dead Retry
  if (!booking && !user && offlineUserId && online) {
    return <LoadingScreen message="Loading your Ticket…" />;
  }

  if (!booking && ((!user && offlineUserId) || (!online && fetchError))) {
    return (
      <OfflineScreen onRetry={() => void query.refetch()} what="your Ticket" />
    );
  }

  if (!booking) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
          <Ticket size={26} />
        </div>
        <h1 className="gs-title mt-5 text-3xl text-foreground">
          Ticket not found
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {fetchError
            ? fetchError
            : "We couldn't locate this Ticket on your account. Check your bookings or discover something new."}
        </p>
        <div className="mt-6 flex w-full max-w-[260px] flex-col gap-2.5">
          <Link
            to="/bookings"
            className="gs-btn w-full bg-ink px-6 text-ink-foreground"
          >
            VIEW MY BOOKINGS
          </Link>
          <Link
            to="/discover"
            className="gs-btn w-full border border-border bg-background px-6 text-foreground"
          >
            BACK TO DISCOVER
          </Link>
        </div>
      </div>
    );
  }

  const live = !fromCopy && isLiveBooking(booking) ? booking : null;
  const cancelEligibility =
    isSupabaseBooking && live ? getGuestCancellationEligibility(live) : null;
  const hostContact = canShowHostContact
    ? (hostContactQuery.data ?? null)
    : null;
  const safeMapUrl = !fromCopy
    ? getSafeGoogleMapsUrl(live?.mapUrl ?? (booking as LiveBooking).mapUrl)
    : null;

  const handleCopyHostContact = async () => {
    if (!hostContact) return;
    const ok = await copyTextToClipboard(hostContact);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (!ok) {
      setCopiedContact(false);
      showToast('Could not copy Host Contact');
      return;
    }
    setCopiedContact(true);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedContact(false);
    }, 1800);
    showToast('Host contact copied');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-secondary/40">
      <header className="relative flex shrink-0 items-center justify-center px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={() =>
            notificationsReturn
              ? navigate('/notifications', {
                  replace: true,
                  state: notificationsReturn,
                })
              : navigate('/bookings', { replace: true })
          }
          aria-label={
            notificationsReturn ? 'Back to Notifications' : 'Go to My Bookings'
          }
          className="absolute left-5 flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="text-center">
          <h1 className="gs-title text-[26px] text-foreground">
            {resolveHeaderTitle(booking)}
          </h1>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-5 pb-8 pt-2">
        <TicketCard booking={booking} offline={fromCopy} />

        {savedBooking && <OfflineTicketInfo booking={savedBooking} />}

        {(hostContact || safeMapUrl) && (
          <section
            aria-label="Venue and Host Contact"
            className="mt-4 space-y-3 rounded-2xl border border-border bg-card p-4 shadow-2xs"
          >
            {hostContact && (
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground">
                    <MessageCircle size={15} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Contact Host
                    </p>
                    <p
                      data-testid="ticket-host-contact"
                      className="mt-0.5 break-all text-[14px] font-semibold text-foreground"
                    >
                      {hostContact}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyHostContact()}
                  aria-label="Copy Host Contact"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1.5 text-[12px] font-bold text-foreground transition hover:bg-border/60 active:scale-95"
                >
                  {copiedContact ? (
                    <>
                      <Check size={13} aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {safeMapUrl && (
              <a
                href={safeMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-border/60 active:scale-[0.99] ${
                  hostContact ? 'mt-1' : ''
                }`}
              >
                <MapPin size={14} aria-hidden="true" />
                <span>Open in Google Maps</span>
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            )}
          </section>
        )}

        {isSupabaseBooking && live?.dbStatus === 'pending_verification' && (
          <SlipCheckPanel
            booking={live}
            checking={checkingSlip}
            queued={slipQueued}
            // Reload first: polling must see the new replaced-at, or the old failed result would end it at once
            onReplaced={async () => {
              await invalidateBookings();
              setCheckingSlip(true);
              setSlipQueued(true);
            }}
          />
        )}

        {isSupabaseBooking && live?.dbStatus === 'cancelled_refund_pending' && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50 px-4 py-3 text-[13px] text-amber-950"
          >
            <RefreshCw
              size={15}
              className="mt-0.5 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold">Cancelled — Refund Pending</p>
              <p className="mt-0.5 text-[12px] text-amber-900/85">
                Host notified to transfer your PromptPay refund
              </p>
            </div>
          </div>
        )}

        {isSupabaseBooking && live?.dbStatus === 'refunded' && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-success/30 bg-success/10 px-4 py-3 text-[13px] text-success-foreground"
          >
            <CheckCircle2
              size={15}
              className="mt-0.5 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold">Refunded</p>
              <p className="mt-0.5 text-[12px]">
                The Host confirmed your PromptPay refund transfer.
              </p>
            </div>
          </div>
        )}

        {justBooked && <InstallCard surface="ticket" flag="justBooked" />}
        {justBooked && (
          <PushCard
            surface="ticket"
            flag="justBooked"
            copy={{
              title: 'Get a message when your booking changes',
              text: 'We tell you when the Host confirms or changes your booking. Turn it off any time in your Profile.',
            }}
          />
        )}

        <div className="mt-6 space-y-2.5">
          {isSupabaseBooking &&
            live?.dbStatus === 'checked_in' &&
            booking.activitySlug && (
              <Link
                to={`/listings/${booking.activitySlug}`}
                state={createListingNavState('/bookings')}
                className="gs-btn w-full gap-1.5 bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.97]"
              >
                <Star size={15} aria-hidden="true" />
                LEAVE A REVIEW
              </Link>
            )}
          {isSupabaseBooking &&
            isLiveBooking(booking) &&
            booking.dbStatus === 'rejected' &&
            booking.activitySlug && (
              <Link
                to={`/listings/${booking.activitySlug}/book`}
                state={createListingNavState('/bookings')}
                className="gs-btn w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.97]"
              >
                BOOK AGAIN
              </Link>
            )}
          <Link
            to="/bookings"
            className="gs-btn w-full bg-ink px-6 text-ink-foreground shadow-sm hover:opacity-95"
          >
            VIEW MY BOOKINGS
          </Link>
          {booking.activitySlug && !fromCopy && (
            <Link
              to={`/listings/${booking.activitySlug}`}
              state={createListingNavState('/bookings')}
              className="gs-btn w-full border border-border bg-card px-6 text-foreground hover:bg-secondary"
            >
              <span>VIEW LISTING DETAILS</span>
              <ExternalLink size={15} aria-hidden="true" />
            </Link>
          )}
          <Link
            to="/discover"
            className="gs-btn w-full border border-border bg-background px-6 text-foreground hover:bg-secondary"
          >
            BACK TO DISCOVER
          </Link>
        </div>

        {isSupabaseBooking &&
          live &&
          (live.dbStatus === 'confirmed' ||
            live.dbStatus === 'pending_verification') && (
            <div className="mt-5 flex flex-col items-center justify-center gap-2 border-t border-border/80 pt-5 text-center">
              {cancelEligibility?.canCancel ? (
                <button
                  type="button"
                  onClick={() => {
                    setCancelError(null);
                    setCancelModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-destructive/25 bg-card px-4 py-2 text-xs font-bold text-destructive transition hover:bg-destructive/5 active:scale-95"
                >
                  <XCircle size={14} aria-hidden="true" />
                  Cancel Booking
                </button>
              ) : live.cancellationPolicySnapshot === 'reschedule_48h' ? (
                <p className="text-xs font-medium text-muted-foreground">
                  No refund · Message your host at least 48 hours before the
                  session to reschedule
                </p>
              ) : live.cancellationPolicySnapshot === 'non_refundable' ? (
                <p className="text-xs font-medium text-muted-foreground">
                  Non-refundable · contact your host directly via social media /
                  Host Contact to arrange any cancellation or reschedule
                </p>
              ) : (
                cancelEligibility?.reasonLabel && (
                  <p className="text-xs font-medium text-muted-foreground">
                    {cancelEligibility.reasonLabel}
                  </p>
                )
              )}
            </div>
          )}
      </div>

      <CancelBookingModal
        booking={cancelModalOpen ? booking : null}
        isSubmitting={cancelling}
        errorMessage={cancelError}
        onClose={() => {
          if (!cancelling) {
            setCancelModalOpen(false);
            setCancelError(null);
          }
        }}
        onConfirm={confirmCancel}
      />
    </div>
  );
}
