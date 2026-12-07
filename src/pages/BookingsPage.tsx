import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck,
  CalendarX2,
  CheckCircle2,
  Hourglass,
  Loader2,
  Lock,
  MapPin,
  Menu,
  RefreshCw,
  RotateCcw,
  Star,
  Ticket,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';
import { formatDateShort, formatPrice } from '../data/listings';
import { NavDrawer } from '../components/NavDrawer';
import { CategoryIcon } from '../components/CategoryIcon';
import { getListingCategoryLabel } from '../utils/category';
import { CancelBookingModal } from '../components/booking/CancelBookingModal';
import {
  fetchMyBookings,
  formatBookingPaymentLabel,
  getBookingStatusDisplay,
  isLiveBooking,
  type LiveBooking,
} from '../services/bookingsService';
import {
  getGuestCancellationEligibility,
  guestCancelBooking,
} from '../services/cancellationService';
import type { Booking, BookingTab } from '../types';
import { createListingNavState } from '../utils/navigation';

const TABS: Array<{ id: BookingTab; label: string }> = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
];

function StatusPill({ booking }: { booking: Booking | LiveBooking }) {
  const status = getBookingStatusDisplay(booking);
  const live = isLiveBooking(booking) ? booking : null;

  if (live?.dbStatus === 'cancelled_refund_pending') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
        <RefreshCw size={11} aria-hidden="true" />
        Cancelled — Refund Pending
      </span>
    );
  }

  if (live?.dbStatus === 'refunded') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-[11px] font-bold text-success-foreground">
        <CheckCircle2 size={11} aria-hidden="true" />
        Refunded
      </span>
    );
  }

  const toneClass = (() => {
    switch (status.tone) {
      case 'confirmed':
        return 'bg-success/12 text-success-foreground';
      case 'checked_in':
        return 'bg-ink text-brand';
      case 'pending':
        return 'bg-amber-500/15 text-amber-900';
      case 'warning':
        return 'bg-amber-500/15 text-amber-900';
      case 'destructive':
        return 'bg-destructive/10 text-destructive';
      case 'neutral':
      default:
        return 'bg-secondary text-foreground';
    }
  })();

  const Icon = (() => {
    switch (status.tone) {
      case 'confirmed':
      case 'checked_in':
        return CheckCircle2;
      case 'pending':
        return Hourglass;
      case 'warning':
      case 'neutral':
        return RefreshCw;
      case 'destructive':
      default:
        return XCircle;
    }
  })();

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${toneClass}`}
    >
      <Icon size={11} aria-hidden="true" />
      {status.shortLabel}
    </span>
  );
}

export default function BookingsPage() {
  const navigate = useNavigate();
  const {
    bookings: localBookings,
    checkInBooking,
    cancelBooking,
    showToast,
  } = useAppStore();
  const { isSupabaseConfigured, authLoading, user } = useAuth();

  const [liveBookings, setLiveBookings] = useState<LiveBooking[]>([]);
  const [loadingLive, setLoadingLive] = useState<boolean>(isSupabaseConfigured);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<BookingTab>('upcoming');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bookingToCancel, setBookingToCancel] = useState<
    Booking | LiveBooking | null
  >(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    if (!isSupabaseConfigured || !user) {
      setLiveBookings([]);
      setLoadingLive(false);
      setLoadError(null);
      return;
    }

    setLoadingLive(true);
    setLoadError(null);
    const { bookings: rows, error } = await fetchMyBookings();
    if (error) {
      setLoadError(error);
    } else {
      setLiveBookings(rows);
    }
    setLoadingLive(false);
  }, [isSupabaseConfigured, user]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoadingLive(false);
      return;
    }
    if (authLoading) return;
    void loadBookings();
  }, [isSupabaseConfigured, authLoading, loadBookings]);

  const bookings: Array<Booking | LiveBooking> = isSupabaseConfigured
    ? liveBookings
    : localBookings;

  const counts = useMemo(() => {
    return {
      upcoming: bookings.filter((b) => b.status === 'upcoming').length,
      completed: bookings.filter((b) => b.status === 'completed').length,
      cancelled: bookings.filter((b) => b.status === 'cancelled').length,
    };
  }, [bookings]);

  const filteredBookings = useMemo(
    () => bookings.filter((b) => b.status === activeTab),
    [bookings, activeTab]
  );

  const handleCheckIn = (booking: Booking) => {
    checkInBooking(booking.id);
    showToast(`Checked in to ${booking.activityTitle}`);
  };

  const handleConfirmCancel = async (bookingId: string) => {
    if (
      isSupabaseConfigured &&
      bookingToCancel &&
      isLiveBooking(bookingToCancel) &&
      bookingToCancel.source === 'supabase'
    ) {
      setCancelling(true);
      setCancelError(null);
      const res = await guestCancelBooking(bookingId);
      setCancelling(false);

      if (res.error || !res.booking) {
        setCancelError(res.error || 'Could not cancel this booking.');
        return;
      }

      setBookingToCancel(null);
      setCancelError(null);
      showToast(
        res.booking.status === 'cancelled_refund_pending'
          ? 'Booking cancelled · Host notified to transfer your PromptPay refund'
          : 'Booking cancelled · Seats released'
      );
      setActiveTab('cancelled');
      await loadBookings();
      return;
    }

    cancelBooking(bookingId);
    setBookingToCancel(null);
    setCancelError(null);
    showToast('Booking cancelled');
  };

  const requiresSignIn = isSupabaseConfigured && !authLoading && !user;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="relative flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={() => navigate('/discover')}
          aria-label="Back to Discover"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </button>

        <h1 className="gs-title text-[26px] text-foreground">My Bookings</h1>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          className="flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
        >
          <Menu size={21} />
        </button>
      </header>

      {!requiresSignIn && (
        <div className="shrink-0 px-5 pb-3 pt-1">
          <div
            className="grid grid-cols-3 rounded-full border border-border bg-card p-1"
            role="tablist"
            aria-label="Booking status filter"
          >
            {TABS.map(({ id, label }) => {
              const active = activeTab === id;
              const count = counts[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(id)}
                  className={`flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[13px] font-bold transition ${
                    active
                      ? 'bg-ink text-ink-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span>{label}</span>
                  {count > 0 && (
                    <span
                      className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                        active
                          ? 'bg-brand text-brand-foreground'
                          : 'bg-secondary text-foreground'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-5 pb-8 pt-2">
        {requiresSignIn ? (
          <div className="flex h-full min-h-[420px] flex-col items-center justify-center px-4 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
              <Lock size={24} />
            </div>
            <h2 className="gs-title mt-5 text-[28px] text-foreground">
              Sign in for your Tickets
            </h2>
            <p className="mt-2 max-w-[270px] text-[14px] leading-relaxed text-muted-foreground">
              View your confirmed Bookings, check-in QR Tickets, and past
              sessions across devices.
            </p>
            <Link
              to="/login?redirect=%2Fbookings"
              state={{ from: '/bookings' }}
              className="gs-btn mt-7 w-full max-w-[300px] bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              SIGN IN
            </Link>
          </div>
        ) : isSupabaseConfigured && (authLoading || loadingLive) ? (
          <div className="flex h-full min-h-[360px] flex-col items-center justify-center gap-3 text-center">
            <Loader2 size={24} className="animate-spin text-muted-foreground" />
            <p className="text-sm font-medium text-muted-foreground">
              Loading your bookings…
            </p>
          </div>
        ) : loadError ? (
          <div className="mt-6 rounded-3xl border border-destructive/25 bg-destructive/6 p-5 text-center">
            <AlertCircle
              size={22}
              className="mx-auto text-destructive"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-bold text-foreground">
              Couldn&apos;t load your bookings
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{loadError}</p>
            <button
              type="button"
              onClick={() => void loadBookings()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-ink-foreground"
            >
              <RefreshCw size={13} aria-hidden="true" />
              Try again
            </button>
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="flex h-full min-h-[400px] flex-col items-center justify-center px-4 text-center">
            {activeTab === 'upcoming' ? (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
                  <CalendarCheck size={24} />
                </div>
                <h2 className="gs-title mt-5 text-[28px] text-foreground">
                  No bookings yet
                </h2>
                <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
                  Once you book a listing it will show up here with the date,
                  time, meeting point, and your Ticket.
                </p>
                <Link
                  to="/discover"
                  className="gs-btn mt-7 w-full max-w-[300px] bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
                >
                  EXPLORE LISTINGS
                </Link>
              </>
            ) : activeTab === 'completed' ? (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
                  <CheckCircle2 size={24} />
                </div>
                <h2 className="gs-title mt-5 text-[28px] text-foreground">
                  Nothing completed yet
                </h2>
                <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
                  Sessions you&apos;ve checked into will appear here.
                </p>
              </>
            ) : (
              <>
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-foreground">
                  <CalendarX2 size={24} />
                </div>
                <h2 className="gs-title mt-5 text-[28px] text-foreground">
                  No cancellations
                </h2>
                <p className="mt-2 max-w-[260px] text-[14px] leading-relaxed text-muted-foreground">
                  Cancelled or refunded bookings will appear here.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredBookings.map((booking) => {
              const totalPeople = booking.adults + booking.youths;
              const live = isLiveBooking(booking) ? booking : null;
              const isSupabaseBooking = Boolean(live && live.source === 'supabase');
              const statusDisplay = getBookingStatusDisplay(booking);
              const cancelEligibility =
                isSupabaseBooking && live
                  ? getGuestCancellationEligibility(live)
                  : null;
              const listingHref = booking.activitySlug
                ? `/listings/${booking.activitySlug}`
                : '/discover';

              return (
                <article
                  key={booking.id}
                  className="rounded-3xl border border-border bg-card p-4 shadow-2xs"
                >
                  <div className="flex items-start gap-3.5">
                    <Link
                      to={listingHref}
                      state={createListingNavState('/bookings')}
                      className="shrink-0"
                    >
                      <img
                        src={booking.activityImage}
                        alt={booking.activityTitle}
                        className="h-16 w-16 rounded-2xl object-cover"
                      />
                    </Link>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                          <CategoryIcon category={booking.category} size={11} />
                          {getListingCategoryLabel(booking)}
                        </span>
                        <span className="rounded-full bg-secondary px-2.5 py-0.5 font-mono text-[11px] font-bold text-foreground">
                          {booking.ticketCode}
                        </span>
                      </div>

                      <Link
                        to={listingHref}
                        state={createListingNavState('/bookings')}
                        className="mt-1.5 block transition hover:opacity-80"
                      >
                        <h2 className="gs-title text-[22px] leading-[1.08] text-foreground">
                          {booking.activityTitle}
                        </h2>
                      </Link>

                      <p className="mt-1 text-[13px] font-semibold text-foreground/85">
                        {formatDateShort(booking.date)} · {booking.time} ·{' '}
                        {totalPeople} {totalPeople === 1 ? 'person' : 'people'}
                      </p>

                      {isSupabaseBooking && (
                        <div className="mt-1.5">
                          <StatusPill booking={booking} />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl bg-secondary/75 px-3.5 py-2.5 text-[12px]">
                    <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                      <MapPin
                        size={13}
                        className="shrink-0 text-foreground/70"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        Meet at{' '}
                        <strong className="font-semibold text-foreground">
                          {booking.meetingPoint}
                        </strong>
                      </span>
                    </span>
                    <div className="shrink-0 text-right">
                      <span className="block text-[13px] font-bold tabular-nums text-foreground">
                        {formatPrice(booking.totalPrice)}
                      </span>
                      <span className="block text-[10px] font-semibold text-muted-foreground">
                        {formatBookingPaymentLabel(booking)}
                      </span>
                    </div>
                  </div>

                  {live?.dbStatus === 'rejected' && live.rejectionReason && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/20 bg-destructive/6 px-3.5 py-2.5 text-[12px] leading-relaxed text-destructive"
                    >
                      <AlertCircle
                        size={14}
                        className="mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-bold">Host note: </span>
                        <span className="font-medium text-foreground/85">
                          {live.rejectionReason}
                        </span>
                      </div>
                    </div>
                  )}

                  {live?.dbStatus === 'cancelled_refund_pending' && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-300/70 bg-amber-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-amber-950"
                    >
                      <RefreshCw
                        size={14}
                        className="mt-0.5 shrink-0 text-amber-700"
                        aria-hidden="true"
                      />
                      <span>
                        Host notified to transfer your PromptPay refund
                      </span>
                    </div>
                  )}

                  {live?.dbStatus === 'refunded' && (
                    <div
                      role="status"
                      className="mt-3 flex items-start gap-2 rounded-2xl border border-success/25 bg-success/8 px-3.5 py-2.5 text-[12px] font-medium leading-relaxed text-success-foreground"
                    >
                      <CheckCircle2
                        size={14}
                        className="mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>PromptPay refund confirmed by the Host</span>
                    </div>
                  )}

                  {booking.status === 'upcoming' && (
                    <div className="mt-3.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/booking/${booking.id}/ticket`}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-ink px-3.5 py-2.5 text-[13px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-[0.98]"
                        >
                          <Ticket size={14} aria-hidden="true" />
                          {statusDisplay.isTicketIssued
                            ? 'View Ticket'
                            : 'View Status'}
                        </Link>

                        {isSupabaseBooking && cancelEligibility?.canCancel && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelError(null);
                              setBookingToCancel(booking);
                            }}
                            aria-label={`Cancel ${booking.activityTitle}`}
                            className="inline-flex items-center justify-center rounded-2xl border border-border px-3.5 py-2.5 text-[13px] font-semibold text-muted-foreground transition hover:border-destructive/30 hover:bg-destructive/5 hover:text-destructive active:scale-[0.98]"
                          >
                            Cancel
                          </button>
                        )}

                        {!isSupabaseBooking && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCheckIn(booking)}
                              className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-brand/25 px-3.5 py-2.5 text-[13px] font-bold text-brand-foreground transition hover:bg-brand/35 active:scale-[0.98]"
                            >
                              <CheckCircle2 size={14} aria-hidden="true" />
                              Check In
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCancelError(null);
                                setBookingToCancel(booking);
                              }}
                              aria-label={`Cancel ${booking.activityTitle}`}
                              className="inline-flex items-center justify-center rounded-2xl border border-border px-3 py-2.5 text-[13px] font-semibold text-muted-foreground transition hover:border-destructive/30 hover:bg-destructive/5 hover:text-destructive active:scale-[0.98]"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                      </div>

                      {isSupabaseBooking &&
                        cancelEligibility &&
                        !cancelEligibility.canCancel &&
                        cancelEligibility.reasonLabel && (
                          <p className="px-1 text-[11px] font-medium text-muted-foreground">
                            {cancelEligibility.reasonLabel}
                          </p>
                        )}
                    </div>
                  )}

                  {booking.status === 'completed' && (
                    <div className="mt-3.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/booking/${booking.id}/ticket`}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
                        >
                          <Ticket size={14} aria-hidden="true" />
                          View Ticket
                        </Link>
                        {booking.activitySlug && (
                          <Link
                            to={`/listings/${booking.activitySlug}/book`}
                            state={createListingNavState('/bookings')}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-ink px-3.5 py-2.5 text-[13px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-[0.98]"
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                            Book Again
                          </Link>
                        )}
                      </div>
                      {booking.activitySlug && (
                        <Link
                          to={`/listings/${booking.activitySlug}`}
                          state={createListingNavState('/bookings')}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-brand/20 px-3.5 py-2 text-[12px] font-bold text-brand-foreground transition hover:bg-brand/30 active:scale-[0.98]"
                        >
                          <Star size={13} aria-hidden="true" />
                          Leave a Review
                        </Link>
                      )}
                    </div>
                  )}

                  {booking.status === 'cancelled' && (
                    <div className="mt-3.5 flex items-center justify-between gap-2">
                      {!isSupabaseBooking ? (
                        <StatusPill booking={booking} />
                      ) : (
                        <Link
                          to={`/booking/${booking.id}/ticket`}
                          className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98]"
                        >
                          Details
                        </Link>
                      )}
                      {booking.activitySlug && (
                        <Link
                          to={`/listings/${booking.activitySlug}/book`}
                          state={createListingNavState('/bookings')}
                          className={`inline-flex items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-[13px] font-bold transition active:scale-[0.98] ${
                            live?.dbStatus === 'rejected'
                              ? 'flex-1 bg-brand text-brand-foreground shadow-2xs hover:brightness-[0.97]'
                              : 'bg-ink text-ink-foreground hover:opacity-90'
                          }`}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          Book Again
                        </Link>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />

      <CancelBookingModal
        booking={bookingToCancel}
        isSubmitting={cancelling}
        errorMessage={cancelError}
        onClose={() => {
          if (!cancelling) {
            setBookingToCancel(null);
            setCancelError(null);
          }
        }}
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
