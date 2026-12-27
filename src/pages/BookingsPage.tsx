import { useMemo, useState } from 'react';
import { NotificationBell } from '../components/notifications/NotificationBell';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Menu } from 'lucide-react';
import { useAuthSession } from '../store/auth';
import { NavDrawer } from '../components/NavDrawer';
import { ConnectionFailed } from '../components/ConnectionFailed';
import { CancelBookingModal } from '../components/booking/CancelBookingModal';
import { BookingListCard } from '../components/booking/BookingListCard';
import {
  BookingsEmptyTab,
  BookingsLoadError,
  BookingsLoading,
  BookingsSignInPrompt,
} from '../components/booking/BookingsEmptyStates';
import type { LiveBooking } from '../services/bookingsService';
import { useMyBookingsQuery } from '../hooks/useGuestBookings';
import { useOnline } from '../hooks/useConnectivity';
import { useOfflineCopy } from '../hooks/useOfflineCopy';
import { isNetworkFailureMessage } from '../utils/offlineCopy';
import {
  OfflineBookingCard,
  OfflineCopyNotice,
} from '../components/booking/OfflineBookings';
import { useGuestCancel } from '../components/booking/useGuestCancel';
import { requiresUserSignIn } from '../utils/authStatus';
import { useUserChangeKey } from '../hooks/useUserChangeKey';
import { countBookingsByTab, filterBookingsByTab } from '../utils/bookingsList';
import type { Booking, BookingTab } from '../../shared/types';
import { useBookingTranslation } from '../i18n/useBookingTranslation';
import { usePageTitle } from '../hooks/usePageTitle';

const TABS: BookingTab[] = ['upcoming', 'completed', 'cancelled'];

const EMPTY_BOOKINGS: LiveBooking[] = [];

export default function BookingsPage() {
  const userKey = useUserChangeKey();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <UserBookings key={userKey} onOpenMenu={() => setDrawerOpen(true)} />
      {/* Outside the key: a visitor's feedback text must survive a sign-in */}
      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}

function UserBookings({ onOpenMenu }: { onOpenMenu: () => void }) {
  const navigate = useNavigate();
  const { t } = useBookingTranslation();
  usePageTitle(t('bookings.title'));
  const { authLoading, user, offlineUserId, connectionFailed } =
    useAuthSession();

  const [activeTab, setActiveTab] = useState<BookingTab>('upcoming');
  const [bookingToCancel, setBookingToCancel] = useState<
    Booking | LiveBooking | null
  >(null);

  const query = useMyBookingsQuery();
  const bookings = query.data ?? EMPTY_BOOKINGS;
  // Retry and a remount after a failure show the loading screen again, as before; a background refresh does not
  const loadingLive =
    Boolean(user) && (query.isPending || (query.isError && query.isFetching));

  // With no connection and nothing in memory, the saved copy of upcoming Bookings stands in (#447)
  const online = useOnline();
  const copyOwnerId = user?.id ?? offlineUserId;
  const wantCopy =
    copyOwnerId !== null &&
    query.data === undefined &&
    (user
      ? query.isError &&
        (!online || isNetworkFailureMessage(query.error.message))
      : true);
  const offlineCopy = useOfflineCopy(copyOwnerId, wantCopy);
  const showCopy = wantCopy && offlineCopy.copy !== null;
  const copyBookings = [...(offlineCopy.copy?.bookings ?? [])].sort((a, b) =>
    a.startsAt.localeCompare(b.startsAt),
  );
  const copySavedAt = copyBookings.length
    ? Math.min(...copyBookings.map((b) => b.savedAt))
    : (offlineCopy.copy?.savedAt ?? 0);

  const counts = useMemo(() => countBookingsByTab(bookings), [bookings]);

  const filteredBookings = useMemo(
    () => filterBookingsByTab(bookings, activeTab),
    [bookings, activeTab],
  );

  const { cancelling, cancelError, setCancelError, confirmCancel } =
    useGuestCancel(async () => {
      setBookingToCancel(null);
      setActiveTab('cancelled');
    }, bookingToCancel?.activitySlug);

  const requiresSignIn =
    requiresUserSignIn({
      authLoading,
      hasSupabaseUser: Boolean(user),
    }) &&
    !offlineUserId &&
    !connectionFailed;

  return (
    <>
      <header className="relative flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={() => navigate('/discover')}
          aria-label={t('common.backToDiscover')}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </button>

        <h1 className="gs-title text-[26px] text-foreground">
          {t('bookings.title')}
        </h1>

        <div className="flex items-center gap-2">
          <NotificationBell from="/bookings" />
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label={t('common:openMenu')}
            className="flex h-10 w-10 items-center justify-center rounded-full text-foreground transition hover:bg-secondary active:scale-95"
          >
            <Menu size={21} />
          </button>
        </div>
      </header>

      {!requiresSignIn && !showCopy && !connectionFailed && (
        <div className="shrink-0 px-5 pb-3 pt-1">
          <div
            className="grid grid-cols-3 rounded-full border border-border bg-card p-1"
            role="tablist"
            aria-label={t('bookings.tabsLabel')}
          >
            {TABS.map((id) => {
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
                  <span>{t(`bookings.${id}`)}</span>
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
        ) : authLoading ||
          (loadingLive && !showCopy) ||
          (wantCopy && offlineCopy.loading) ? (
          <BookingsLoading />
        ) : showCopy ? (
          <div>
            <OfflineCopyNotice savedAt={copySavedAt} />
            {copyBookings.length === 0 ? (
              <BookingsEmptyTab activeTab="upcoming" />
            ) : (
              <div className="space-y-4">
                {copyBookings.map((booking) => (
                  <OfflineBookingCard key={booking.id} booking={booking} />
                ))}
              </div>
            )}
          </div>
        ) : connectionFailed ? (
          <ConnectionFailed />
        ) : query.isError ? (
          <BookingsLoadError onRetry={() => void query.refetch()} />
        ) : filteredBookings.length === 0 ? (
          <BookingsEmptyTab activeTab={activeTab} />
        ) : (
          <div className="space-y-4">
            {filteredBookings.map((booking) => (
              <BookingListCard
                key={booking.id}
                booking={booking}
                onRequestCancel={(b) => {
                  setCancelError(null);
                  setBookingToCancel(b);
                }}
              />
            ))}
          </div>
        )}
      </div>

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
        onConfirm={confirmCancel}
      />
    </>
  );
}
