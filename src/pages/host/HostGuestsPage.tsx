import { useCallback, useEffect, useMemo, useState } from 'react';
import { track } from '../../services/analytics';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../../store/appStore';
import { useAuth } from '../../store/auth';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  createTransferSlipSignedUrl,
  isLiveBooking,
} from '../../services/bookingsService';
import {
  approveHostBooking,
  checkInHostBooking,
  rejectHostBooking,
  type HostGuestBooking,
} from '../../services/hostGuestsService';
import {
  hostCancelSession,
  hostMarkBookingRefunded,
} from '../../services/cancellationService';
import type { Booking, Session } from '../../types';
import { AddWalkInModal } from '../../components/host/AddWalkInModal';
import { GuestsLoadErrorBanner } from '../../components/host/GuestsLoadErrorBanner';
import { GuestsPageHeader } from '../../components/host/GuestsPageHeader';
import { GuestDateFilter } from '../../components/host/GuestDateFilter';
import { GuestListSection } from '../../components/host/GuestListSection';
import { GuestSearchFilters } from '../../components/host/GuestSearchFilters';
import { GuestSummaryPanel } from '../../components/host/GuestSummaryPanel';
import { HostCancelGuestBookingModal } from '../../components/host/HostCancelGuestBookingModal';
import { HostCancelSessionModal } from '../../components/host/HostCancelSessionModal';
import {
  GuestsListingNotFound,
  GuestsLoading,
  GuestsSignInRequired,
} from '../../components/host/HostGuestsStateScreens';
import { HostTransferSlipModal } from '../../components/host/HostTransferSlipModal';
import { useHostGuestsLiveList } from '../../components/host/useHostGuestsLiveList';
import { useHostGuestsView } from '../../components/host/useHostGuestsView';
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
  const {
    getListing,
    getBookingsForListing,
    checkInBooking: checkInLocalBooking,
    cancelBooking: cancelLocalBooking,
    showToast,
  } = useAppStore();
  const { user, authLoading } = useAuth();

  const localListing = getListing(slug);

  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);

  const [selectedDate, setSelectedDate] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<HostStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [bookingToCancel, setBookingToCancel] = useState<Booking | null>(null);

  const [sessionToCancel, setSessionToCancel] = useState<Session | null>(null);
  const [sessionCancelReason, setSessionCancelReason] = useState('');
  const [sessionCancelError, setSessionCancelError] = useState<string | null>(
    null,
  );
  const [cancellingSession, setCancellingSession] = useState(false);

  const [slipBooking, setSlipBooking] = useState<HostGuestBooking | null>(null);
  const [slipSignedUrl, setSlipSignedUrl] = useState<string | null>(null);
  const [slipLoading, setSlipLoading] = useState(false);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [slipRejectOpen, setSlipRejectOpen] = useState(false);
  const [slipRejectReason, setSlipRejectReason] = useState('');
  const [slipRejectError, setSlipRejectError] = useState<string | null>(null);

  const {
    liveListing,
    liveBookings,
    loadingLive,
    loadError,
    loadLiveGuestList,
    applyBookingUpdate,
  } = useHostGuestsLiveList({ slug, authLoading, user });

  useEffect(() => {
    setSelectedDate('all');
    setStatusFilter('all');
    setSearchQuery('');
    setWalkInOpen(false);
    setBookingToCancel(null);
    setSlipBooking(null);
    setSessionToCancel(null);
    setSessionCancelReason('');
    setSessionCancelError(null);
  }, [slug]);

  useEffect(() => {
    if (!bookingToCancel && !slipBooking && !sessionToCancel) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (sessionToCancel && !cancellingSession) {
          setSessionToCancel(null);
          setSessionCancelError(null);
        } else if (slipBooking && busyBookingId !== slipBooking.id) {
          setSlipBooking(null);
        } else if (bookingToCancel) {
          setBookingToCancel(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    bookingToCancel,
    slipBooking,
    sessionToCancel,
    cancellingSession,
    busyBookingId,
  ]);

  const listing = isSupabaseConfigured ? liveListing : localListing;

  const allBookings = useMemo<GuestBooking[]>(() => {
    if (isSupabaseConfigured) return liveBookings;
    return listing ? getBookingsForListing(listing.slug) : [];
  }, [liveBookings, listing, getBookingsForListing]);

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

  const openSlipViewer = useCallback(async (booking: HostGuestBooking) => {
    setSlipBooking(booking);
    setSlipSignedUrl(null);
    setSlipError(null);
    setSlipRejectOpen(false);
    setSlipRejectReason('');
    setSlipRejectError(null);

    if (!booking.transferSlipPath) {
      setSlipError('No Transfer Slip file is attached to this booking.');
      return;
    }

    setSlipLoading(true);
    const { signedUrl, error } = await createTransferSlipSignedUrl(
      booking.transferSlipPath,
      300,
    );
    setSlipLoading(false);

    if (error || !signedUrl) {
      setSlipError(error || 'Unable to load private Transfer Slip.');
      return;
    }
    setSlipSignedUrl(signedUrl);
  }, []);

  const handleApproveBooking = async (booking: HostGuestBooking) => {
    setBusyBookingId(booking.id);
    const res = await approveHostBooking(booking.id);
    setBusyBookingId(null);

    if (res.error || !res.booking) {
      showToast(res.error || 'Could not approve booking');
      return;
    }

    if (slipBooking?.id === booking.id) {
      setSlipBooking(null);
    }

    showToast(
      `Approved ${booking.guestName?.trim() || 'Guest'} · Ticket unlocked`,
    );
    track('booking_confirmed');
    applyBookingUpdate(res.booking);
    void loadLiveGuestList({ silent: true });
  };

  const handleRejectBooking = async (
    booking: HostGuestBooking,
    reason: string,
  ): Promise<boolean> => {
    setBusyBookingId(booking.id);
    const res = await rejectHostBooking(booking.id, reason);
    setBusyBookingId(null);

    if (res.error || !res.booking) {
      showToast(res.error || 'Could not reject booking');
      return false;
    }

    if (slipBooking?.id === booking.id) {
      setSlipBooking(null);
    }

    showToast(
      `Rejected ${booking.guestName?.trim() || 'Guest'} · Seats released`,
    );
    applyBookingUpdate(res.booking);
    void loadLiveGuestList({ silent: true });
    return true;
  };

  const handleCheckIn = async (booking: GuestBooking) => {
    if (isSupabaseConfigured && isLiveBooking(booking)) {
      setBusyBookingId(booking.id);
      const { booking: updated, error } = await checkInHostBooking(booking.id);
      setBusyBookingId(null);

      if (error || !updated) {
        showToast(error || 'Could not check in guest');
        return;
      }

      track('guest_checked_in');
      showToast(`Checked in ${booking.guestName?.trim() || 'Guest'}`);
      await loadLiveGuestList({ silent: true });
      return;
    }

    checkInLocalBooking(booking.id);
    showToast(`Checked in ${booking.guestName?.trim() || 'Guest'}`);
  };

  const handleConfirmCancel = (booking: Booking) => {
    cancelLocalBooking(booking.id);
    setBookingToCancel(null);
    showToast(`Cancelled & refunded ${booking.guestName?.trim() || 'Guest'}`);
  };

  const handleMarkRefunded = async (booking: HostGuestBooking) => {
    setBusyBookingId(booking.id);
    const res = await hostMarkBookingRefunded(booking.id);
    setBusyBookingId(null);

    if (res.error || !res.booking) {
      showToast(res.error || 'Could not mark booking refunded');
      return;
    }

    showToast(
      `Marked ${booking.guestName?.trim() || 'Guest'} refunded · Guest notified`,
    );
    await loadLiveGuestList({ silent: true });
  };

  const handleConfirmCancelSession = async () => {
    if (!sessionToCancel) return;
    const trimmed = sessionCancelReason.trim();
    if (!trimmed) {
      setSessionCancelError('Please enter a cancellation reason.');
      return;
    }

    setCancellingSession(true);
    setSessionCancelError(null);
    const res = await hostCancelSession(sessionToCancel.id, trimmed);
    setCancellingSession(false);

    if (res.error) {
      setSessionCancelError(res.error);
      return;
    }

    const affected = res.bookings.length;
    track('session_cancelled', { guests_affected: affected });
    setSessionToCancel(null);
    setSessionCancelReason('');
    setSessionCancelError(null);
    showToast(
      affected > 0
        ? `Session cancelled · ${affected} ${affected === 1 ? 'guest' : 'guests'} notified`
        : 'Session cancelled',
    );
    await loadLiveGuestList({ silent: true });
  };

  if (isSupabaseConfigured && !authLoading && !user) {
    return <GuestsSignInRequired />;
  }
  if (isSupabaseConfigured && (authLoading || loadingLive)) {
    return <GuestsLoading />;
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
    if (isSupabaseConfigured) {
      await loadLiveGuestList({ silent: true });
    }
  };

  const handleSlipModalReject = async () => {
    if (!slipBooking) return;
    const trimmed = slipRejectReason.trim();
    if (!trimmed) {
      setSlipRejectError('Please enter a reason for rejecting this slip.');
      return;
    }
    setSlipRejectError(null);
    await handleRejectBooking(slipBooking, trimmed);
  };

  const closeSessionModal = () => {
    setSessionToCancel(null);
    setSessionCancelError(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <GuestsPageHeader
        title={listing.title}
        onBack={() => navigate('/host')}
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
          onRequestCancelSession={(sess) => {
            setSessionToCancel(sess);
            setSessionCancelReason('');
            setSessionCancelError(null);
          }}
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
          onRequestCancel={setBookingToCancel}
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
          loading={slipLoading}
          error={slipError}
          signedUrl={slipSignedUrl}
          rejectOpen={slipRejectOpen}
          rejectReason={slipRejectReason}
          rejectError={slipRejectError}
          onClose={() => setSlipBooking(null)}
          onRetry={() => void openSlipViewer(slipBooking)}
          onApprove={() => void handleApproveBooking(slipBooking)}
          onToggleReject={() => setSlipRejectOpen((prev) => !prev)}
          onCancelReject={() => {
            setSlipRejectOpen(false);
            setSlipRejectError(null);
          }}
          onReasonChange={(value) => {
            setSlipRejectReason(value);
            if (slipRejectError) setSlipRejectError(null);
          }}
          onConfirmReject={() => void handleSlipModalReject()}
        />
      )}

      {sessionToCancel && (
        <HostCancelSessionModal
          session={sessionToCancel}
          affectedCount={sessionToCancelAffectedCount}
          reason={sessionCancelReason}
          error={sessionCancelError}
          cancelling={cancellingSession}
          onClose={closeSessionModal}
          onPickPreset={(preset) => {
            setSessionCancelReason(preset);
            setSessionCancelError(null);
          }}
          onReasonChange={(value) => {
            setSessionCancelReason(value);
            if (sessionCancelError) setSessionCancelError(null);
          }}
          onConfirm={() => void handleConfirmCancelSession()}
        />
      )}

      {bookingToCancel && (
        <HostCancelGuestBookingModal
          booking={bookingToCancel}
          onClose={() => setBookingToCancel(null)}
          onConfirm={() => handleConfirmCancel(bookingToCancel)}
        />
      )}
    </div>
  );
}
