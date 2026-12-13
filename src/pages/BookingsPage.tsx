import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Menu } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';
import { NavDrawer } from '../components/NavDrawer';
import { CancelBookingModal } from '../components/booking/CancelBookingModal';
import { BookingListCard } from '../components/booking/BookingListCard';
import {
  BookingsEmptyTab,
  BookingsLoadError,
  BookingsLoading,
  BookingsSignInPrompt,
} from '../components/booking/BookingsEmptyStates';
import {
  fetchMyBookings,
  isLiveBooking,
  type LiveBooking,
} from '../services/bookingsService';
import { guestCancelBooking } from '../services/cancellationService';
import { requiresUserSignIn } from '../utils/authStatus';
import { countBookingsByTab, filterBookingsByTab } from '../utils/bookingsList';
import type { Booking, BookingTab } from '../types';
import { track } from '../services/analytics';

const TABS: Array<{ id: BookingTab; label: string }> = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
];

export default function BookingsPage() {
  const navigate = useNavigate();
  const {
    bookings: localBookings,
    profile,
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

  const counts = useMemo(() => countBookingsByTab(bookings), [bookings]);

  const filteredBookings = useMemo(
    () => filterBookingsByTab(bookings, activeTab),
    [bookings, activeTab],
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

      track('booking_cancelled', { cancelled_by: 'guest' });
      setBookingToCancel(null);
      setCancelError(null);
      showToast(
        res.booking.status === 'cancelled_refund_pending'
          ? 'Booking cancelled · Host notified to transfer your PromptPay refund'
          : 'Booking cancelled · Seats released',
      );
      setActiveTab('cancelled');
      await loadBookings();
      return;
    }

    cancelBooking(bookingId);
    track('booking_cancelled', { cancelled_by: 'guest' });
    setBookingToCancel(null);
    setCancelError(null);
    showToast('Booking cancelled');
  };

  const requiresSignIn = requiresUserSignIn({
    isSupabaseConfigured,
    authLoading,
    hasSupabaseUser: Boolean(user),
    isLocalAuthenticated: Boolean(profile.isAuthenticated),
  });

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
          <BookingsSignInPrompt />
        ) : isSupabaseConfigured && (authLoading || loadingLive) ? (
          <BookingsLoading />
        ) : loadError ? (
          <BookingsLoadError
            message={loadError}
            onRetry={() => void loadBookings()}
          />
        ) : filteredBookings.length === 0 ? (
          <BookingsEmptyTab activeTab={activeTab} />
        ) : (
          <div className="space-y-4">
            {filteredBookings.map((booking) => (
              <BookingListCard
                key={booking.id}
                booking={booking}
                onCheckIn={handleCheckIn}
                onRequestCancel={(b) => {
                  setCancelError(null);
                  setBookingToCancel(b);
                }}
              />
            ))}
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
