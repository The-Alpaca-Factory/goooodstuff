import { useEffect, useRef, useState } from 'react';
import { track } from '../../services/analytics';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { getNotificationsReturn } from '../../utils/navigation';
import { resolveSessionDate } from '../../utils/notificationTarget';
import { useAppStore } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { isLiveBooking } from '../../services/bookingDisplay';
import {
  approveHostBooking,
  rejectHostBooking,
  type HostGuestBooking,
} from '../../services/hostGuestsService';
import { hostMarkBookingRefunded } from '../../services/cancellationService';
import { AddWalkInModal } from '../../components/host/AddWalkInModal';
import { GuestsLoadErrorBanner } from '../../components/host/GuestsLoadErrorBanner';
import { GuestsPageHeader } from '../../components/host/GuestsPageHeader';
import { GuestDateFilter } from '../../components/host/GuestDateFilter';
import { GuestListSection } from '../../components/host/GuestListSection';
import { GuestSearchFilters } from '../../components/host/GuestSearchFilters';
import { GuestSummaryPanel } from '../../components/host/GuestSummaryPanel';
import { HostCancelSessionModal } from '../../components/host/HostCancelSessionModal';
import {
  GuestsListingNotFound,
  GuestsSignInRequired,
} from '../../components/host/HostGuestsStateScreens';
import { LoadingScreen } from '../../components/LoadingScreen';
import { HostTransferSlipModal } from '../../components/host/HostTransferSlipModal';
import { useHostGuestsLiveList } from '../../components/host/useHostGuestsLiveList';
import { useRefreshSeats } from '../../components/host/useRefreshSeats';
import { useHostAction } from '../../components/host/useHostAction';
import { useHostGuestsView } from '../../components/host/useHostGuestsView';
import { useSessionCancel } from '../../components/host/useSessionCancel';
import { useSlipViewer } from '../../components/host/useSlipViewer';
import { guestDisplayName } from '../../utils/guestName';
import { buildGuestListCsv } from '../../utils/guestListCsv';
import { copyTextToClipboard } from '../../utils/browserActions';
import { downloadCsvFile } from '../../utils/guestListFileActions';
import type {
  GuestBooking,
  HostStatusFilter,
} from '../../utils/hostGuestsBuckets';

export default function HostGuestsPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const sessionParam = searchParams.get('session');
  const notificationsReturn = getNotificationsReturn(location.state);
  const preselectedFor = useRef<string | null>(null);
  const { bookingActions, showToast } = useAppStore();
  const { user, authLoading } = useAuthSession();

  const { busyBookingId, runHostAction } = useHostAction();
  const refreshSeats = useRefreshSeats(slug);

  const [selectedDate, setSelectedDate] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<HostStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [walkInOpen, setWalkInOpen] = useState(false);

  const slip = useSlipViewer();
  const {
    slipBooking,
    open: openSlipViewer,
    close: closeSlip,
    closeFor: closeSlipFor,
  } = slip;

  const {
    liveListing,
    liveBookings,
    loadingLive,
    loadError,
    loadLiveGuestList,
    applyBookingUpdate,
  } = useHostGuestsLiveList({ slug, authLoading, user });

  const sessionCancel = useSessionCancel(
    () => loadLiveGuestList({ silent: true }),
    slug,
  );
  const {
    session: sessionToCancel,
    cancelling: cancellingSession,
    reset: resetSessionCancel,
    close: closeSessionModal,
  } = sessionCancel;

  useEffect(() => {
    setSelectedDate('all');
    setStatusFilter('all');
    setSearchQuery('');
    setWalkInOpen(false);
    closeSlip();
    resetSessionCancel();
  }, [slug, closeSlip, resetSessionCancel]);

  useEffect(() => {
    if (!slipBooking && !sessionToCancel) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sessionToCancel && !cancellingSession) {
          closeSessionModal();
        } else if (slipBooking && busyBookingId !== slipBooking.id) {
          closeSlip();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    slipBooking,
    sessionToCancel,
    cancellingSession,
    busyBookingId,
    closeSlip,
    closeSessionModal,
  ]);

  const listing = liveListing;
  const allBookings: GuestBooking[] = liveBookings;

  const {
    sessionDates,
    sessionsForSelectedDate,
    sessionToCancelAffectedCount,
    bookingCountByDate,
    summaryStats,
    statusCounts,
    filteredBookings,
  } = useHostGuestsView({
    listing,
    allBookings,
    liveBookings,
    selectedDate,
    searchQuery,
    statusFilter,
    sessionToCancel,
  });

  useEffect(() => {
    if (!sessionParam || loadingLive || !listing) return;
    const key = `${slug}:${sessionParam}`;
    if (preselectedFor.current === key) return;
    preselectedFor.current = key;
    // An unknown or foreign id resolves to no date and leaves the page as it was
    const date = resolveSessionDate(
      sessionParam,
      listing.sessions ?? [],
      allBookings,
    );
    if (date && sessionDates.includes(date)) setSelectedDate(date);
  }, [sessionParam, slug, loadingLive, listing, allBookings, sessionDates]);

  const handleApproveBooking = async (booking: HostGuestBooking) => {
    await runHostAction(
      booking.id,
      () => approveHostBooking(booking.id),
      'Could not approve booking',
      async (updated) => {
        closeSlipFor(booking.id);
        showToast(`Approved ${guestDisplayName(booking)} · Ticket unlocked`);
        track('slip_approved');
        await applyBookingUpdate(updated);
        void loadLiveGuestList({ silent: true });
      },
    );
  };

  const handleRejectBooking = (booking: HostGuestBooking, reason: string) =>
    runHostAction(
      booking.id,
      () => rejectHostBooking(booking.id, reason),
      'Could not reject booking',
      async (updated) => {
        closeSlipFor(booking.id);
        showToast(`Rejected ${guestDisplayName(booking)} · Seats released`);
        refreshSeats();
        await applyBookingUpdate(updated);
        void loadLiveGuestList({ silent: true });
      },
    );

  const handleCheckIn = async (booking: GuestBooking) => {
    if (!isLiveBooking(booking)) return;
    await runHostAction(
      booking.id,
      () => bookingActions.checkIn(booking.id),
      'Could not check in guest',
      async () => {
        track('guest_checked_in');
        showToast(`Checked in ${guestDisplayName(booking)}`);
        await loadLiveGuestList({ silent: true });
      },
    );
  };

  const handleMarkRefunded = async (booking: HostGuestBooking) => {
    await runHostAction(
      booking.id,
      () => hostMarkBookingRefunded(booking.id),
      'Could not mark booking refunded',
      async () => {
        showToast(
          `Marked ${guestDisplayName(booking)} refunded · Guest notified`,
        );
        await loadLiveGuestList({ silent: true });
      },
    );
  };

  if (!authLoading && !user) {
    return <GuestsSignInRequired />;
  }
  if (authLoading || loadingLive) {
    return <LoadingScreen message="Loading Guest List…" />;
  }
  if (!listing) return <GuestsListingNotFound loadError={loadError} />;

  const hasFilteredGuests = filteredBookings.length > 0;

  const handleCopyCsv = async () => {
    if (!hasFilteredGuests) {
      showToast('No matching guests to copy');
      return;
    }
    const csv = buildGuestListCsv(filteredBookings);
    const copied = await copyTextToClipboard(csv);
    showToast(
      copied ? 'Guest list CSV copied' : 'Could not copy CSV to clipboard',
    );
  };

  const handleExportCsv = () => {
    if (!hasFilteredGuests) {
      showToast('No matching guests to export');
      return;
    }
    downloadCsvFile(
      buildGuestListCsv(filteredBookings),
      `${listing.slug}-guests.csv`,
    );
    showToast('Exported guest list CSV');
  };

  const handleResetFilters = () => {
    setSelectedDate('all');
    setStatusFilter('all');
    setSearchQuery('');
  };

  const handleWalkInAdded = async (info: {
    date: string;
    checkedIn: boolean;
  }) => {
    if (selectedDate !== 'all' && info.date !== selectedDate) {
      setSelectedDate(info.date);
    }
    const expectedBucket: HostStatusFilter = info.checkedIn
      ? 'checked_in'
      : 'confirmed';
    if (statusFilter !== 'all' && statusFilter !== expectedBucket) {
      setStatusFilter('all');
    }
    if (searchQuery.trim()) {
      setSearchQuery('');
    }
    await loadLiveGuestList({ silent: true });
  };

  const handleSlipModalReject = async () => {
    if (!slipBooking) return;
    const reason = slip.takeRejectReason();
    if (reason) await handleRejectBooking(slipBooking, reason);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <GuestsPageHeader
        title={listing.title}
        backLabel={notificationsReturn ? 'Back to Notifications' : undefined}
        onBack={() =>
          notificationsReturn
            ? navigate('/notifications', {
                replace: true,
                state: notificationsReturn,
              })
            : navigate('/host')
        }
        onAddWalkIn={() => setWalkInOpen(true)}
      />

      <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-8 pt-1">
        {loadError && (
          <GuestsLoadErrorBanner
            message={loadError}
            onRetry={() => void loadLiveGuestList()}
          />
        )}

        <GuestSummaryPanel
          listing={listing}
          summaryStats={summaryStats}
          selectedDate={selectedDate}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
        />

        <GuestDateFilter
          selectedDate={selectedDate}
          sessionDates={sessionDates}
          bookingCountByDate={bookingCountByDate}
          totalCount={allBookings.length}
          sessionsForSelectedDate={sessionsForSelectedDate}
          onSelectDate={setSelectedDate}
          onRequestCancelSession={sessionCancel.request}
        />

        <GuestSearchFilters
          searchQuery={searchQuery}
          statusFilter={statusFilter}
          statusCounts={statusCounts}
          filteredCount={filteredBookings.length}
          totalCount={allBookings.length}
          hasFilteredGuests={hasFilteredGuests}
          onSearchChange={setSearchQuery}
          onStatusFilterChange={setStatusFilter}
          onCopyCsv={handleCopyCsv}
          onExportCsv={handleExportCsv}
        />

        <GuestListSection
          listing={listing}
          totalCount={allBookings.length}
          filteredBookings={filteredBookings}
          busyBookingId={busyBookingId}
          onAddWalkIn={() => setWalkInOpen(true)}
          onResetFilters={handleResetFilters}
          onCheckIn={handleCheckIn}
          onApprove={handleApproveBooking}
          onReject={handleRejectBooking}
          onMarkRefunded={handleMarkRefunded}
          onViewSlip={openSlipViewer}
        />
      </div>

      <AddWalkInModal
        open={walkInOpen}
        listing={listing}
        defaultDate={selectedDate !== 'all' ? selectedDate : undefined}
        onClose={() => setWalkInOpen(false)}
        onAdded={(info) => void handleWalkInAdded(info)}
      />

      {slipBooking && (
        <HostTransferSlipModal
          booking={slipBooking}
          busy={busyBookingId === slipBooking.id}
          loading={slip.loading}
          error={slip.error}
          signedUrl={slip.signedUrl}
          rejectOpen={slip.rejectOpen}
          rejectReason={slip.rejectReason}
          rejectError={slip.rejectError}
          onClose={closeSlip}
          onRetry={() => void openSlipViewer(slipBooking)}
          onApprove={() => void handleApproveBooking(slipBooking)}
          onToggleReject={slip.toggleReject}
          onCancelReject={slip.cancelReject}
          onReasonChange={slip.changeReason}
          onConfirmReject={() => void handleSlipModalReject()}
        />
      )}

      {sessionToCancel && (
        <HostCancelSessionModal
          session={sessionToCancel}
          affectedCount={sessionToCancelAffectedCount}
          reason={sessionCancel.reason}
          error={sessionCancel.error}
          cancelling={cancellingSession}
          onClose={closeSessionModal}
          onPickPreset={sessionCancel.pickPreset}
          onReasonChange={sessionCancel.changeReason}
          onConfirm={() => void sessionCancel.confirm()}
        />
      )}
    </div>
  );
}
