import { useState } from 'react';
import { invalidateListingCache } from '../../services/listingPrefetch';
import { track } from '../../services/analytics';
import { useAppStore } from '../../store/appStore';

// One Guest cancel flow for My Bookings and the Ticket page; onCancelled runs after the toast
export function useGuestCancel(
  onCancelled: () => void | Promise<void>,
  listingSlug?: string,
) {
  const { bookingActions, showToast, refreshLoadedListings } = useAppStore();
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
    await onCancelled();
  };

  return { cancelling, cancelError, setCancelError, confirmCancel };
}
