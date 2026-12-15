import { useState } from 'react';
import { invalidateListingCache } from '../../services/listingPrefetch';
import { track } from '../../services/analytics';
import { useAppStore } from '../../store/appStore';
import { useInvalidateBookings } from '../../hooks/useGuestBookings';

// One Guest cancel flow for My Bookings and the Ticket page; the Bookings refresh, then onCancelled runs after the toast
export function useGuestCancel(
  onCancelled: () => void | Promise<void>,
  listingSlug?: string,
) {
  const { bookingActions, showToast, refreshLoadedListings } = useAppStore();
  const invalidateBookings = useInvalidateBookings();
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const confirmCancel = async (bookingId: string) => {
    setCancelling(true);
    setCancelError(null);
    const res = await bookingActions.cancel(bookingId);
    setCancelling(false);

    if (res.error || !res.booking) {
      setCancelError(res.error || 'Could not cancel this booking.');
      return;
    }

    track('booking_cancelled', { cancelled_by: 'guest' });
    invalidateListingCache(listingSlug);
    void refreshLoadedListings();
    setCancelError(null);
    showToast(
      res.booking.status === 'cancelled_refund_pending'
        ? 'Booking cancelled · Host notified to transfer your PromptPay refund'
        : 'Booking cancelled · Seats released',
    );
    // Starts the cancel of old reads now; the modal must not wait for the refresh
    const refreshed = invalidateBookings();
    await onCancelled();
    await refreshed;
  };

  return { cancelling, cancelError, setCancelError, confirmCancel };
}
