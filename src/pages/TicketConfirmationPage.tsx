import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  Star,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';
import {
  fetchBookingById,
  isLiveBooking,
  type LiveBooking,
} from '../services/bookingsService';
import {
  getGuestCancellationEligibility,
  guestCancelBooking,
} from '../services/cancellationService';
import { TicketCard } from '../components/booking/TicketCard';
import { CancelBookingModal } from '../components/booking/CancelBookingModal';
import { SlipCheckPanel } from '../components/booking/SlipCheckPanel';
import { createListingNavState } from '../utils/navigation';
import type { Booking } from '../types';
import { track } from '../services/analytics';

const SLIP_POLL_INTERVAL_MS = 2500;
const SLIP_POLL_TIMEOUT_MS = 45_000;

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
  const { getBookingById, checkInBooking, cancelBooking, showToast } =
    useAppStore();
  const { isSupabaseConfigured, authLoading, user } = useAuth();

  const [liveBooking, setLiveBooking] = useState<LiveBooking | null>(null);
  const [loadingLive, setLoadingLive] = useState<boolean>(
    Boolean(isSupabaseConfigured && id),
  );
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Set by checkout (or a replacement) when the Worker queued a Slip Check; polling ends at the result or after a timeout
  const [checkingSlip, setCheckingSlip] = useState<boolean>(
    Boolean(
      (location.state as { slipChecking?: boolean } | null)?.slipChecking,
    ),
  );
  const [slipQueued, setSlipQueued] = useState(checkingSlip);

  const loadLiveBooking = useCallback(async () => {
    if (!isSupabaseConfigured || !id) {
      setLiveBooking(null);
      setLoadingLive(false);
      setFetchError(null);
      return;
    }

    if (authLoading) return;

    if (!user) {
      setLiveBooking(null);
      setLoadingLive(false);
      setFetchError(null);
      return;
    }

    setLoadingLive(true);
    setFetchError(null);
    const { booking: fetched, error } = await fetchBookingById(id);
    if (error) {
      setFetchError(error);
    } else {
      setLiveBooking(fetched);
    }
    setLoadingLive(false);
  }, [isSupabaseConfigured, authLoading, user, id]);

  useEffect(() => {
    void loadLiveBooking();
  }, [loadLiveBooking]);

  const pollSlip = liveBooking;
  useEffect(() => {
    if (!checkingSlip || !id || !pollSlip) return;
    const done =
      pollSlip.dbStatus !== 'pending_verification' ||
      // A passed check is followed by the confirm a moment later, so keep polling until the status changes
      (pollSlip.slipCheck &&
        pollSlip.slipCheck.status !== 'passed' &&
        (!pollSlip.slipReplacedAt ||
          pollSlip.slipCheck.checkedAt > pollSlip.slipReplacedAt));
    if (done) {
      setCheckingSlip(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      const { booking: fetched } = await fetchBookingById(id);
      if (fetched) setLiveBooking(fetched);
    }, SLIP_POLL_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [checkingSlip, id, pollSlip]);

  useEffect(() => {
    if (!checkingSlip) return;
    const timer = window.setTimeout(
      () => setCheckingSlip(false),
      SLIP_POLL_TIMEOUT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [checkingSlip]);

  const localBooking = getBookingById(id);
  const booking: Booking | LiveBooking | undefined = isSupabaseConfigured
    ? (liveBooking ?? localBooking)
    : localBooking;

  if (isSupabaseConfigured && (authLoading || loadingLive) && !booking) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
        <Loader2 size={24} className="animate-spin text-muted-foreground" />
        <p className="text-sm font-medium text-muted-foreground">
          Loading your Ticket…
        </p>
      </div>
    );
  }

  if (isSupabaseConfigured && !authLoading && !user && !booking) {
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

  const isSupabaseBooking =
    isLiveBooking(booking) && booking.source === 'supabase';
  const live = isLiveBooking(booking) ? booking : null;
  const cancelEligibility =
    isSupabaseBooking && live ? getGuestCancellationEligibility(live) : null;

  const handleCheckIn = () => {
    checkInBooking(booking.id);
    showToast('Checked in! Enjoy the experience.');
  };

  const handleConfirmCancel = async (bookingId: string) => {
    if (isSupabaseBooking) {
      setCancelling(true);
      setCancelError(null);
      const res = await guestCancelBooking(bookingId);
      setCancelling(false);

      if (res.error || !res.booking) {
        setCancelError(res.error || 'Could not cancel this booking.');
        return;
      }

      track('booking_cancelled', { cancelled_by: 'guest' });
      setCancelModalOpen(false);
      setCancelError(null);
      showToast(
        res.booking.status === 'cancelled_refund_pending'
          ? 'Booking cancelled · Host notified to transfer your PromptPay refund'
          : 'Booking cancelled · Seats released',
      );
      await loadLiveBooking();
      return;
    }

    cancelBooking(bookingId);
    track('booking_cancelled', { cancelled_by: 'guest' });
    setCancelModalOpen(false);
    setCancelError(null);
    showToast('Booking cancelled');
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-secondary/40">
      <header className="relative flex shrink-0 items-center justify-center px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={() => navigate('/bookings', { replace: true })}
          aria-label="Go to My Bookings"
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
        <TicketCard booking={booking} />

        {isSupabaseBooking && live?.dbStatus === 'pending_verification' && (
          <SlipCheckPanel
            booking={live}
            checking={checkingSlip}
            queued={slipQueued}
            // Reload first: polling must see the new replaced-at, or the old failed result would end it at once
            onReplaced={async () => {
              await loadLiveBooking();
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
          {booking.activitySlug && (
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
              ) : (
                cancelEligibility?.reasonLabel && (
                  <p className="text-xs font-medium text-muted-foreground">
                    {cancelEligibility.reasonLabel}
                  </p>
                )
              )}
            </div>
          )}

        {!isSupabaseBooking && booking.status === 'upcoming' && (
          <div className="mt-5 flex items-center justify-center gap-3 border-t border-border/80 pt-5">
            <button
              type="button"
              onClick={handleCheckIn}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-xs font-bold text-foreground transition hover:bg-secondary active:scale-95"
            >
              <CheckCircle2
                size={14}
                className="text-star"
                aria-hidden="true"
              />
              Mark Checked In
            </button>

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
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
