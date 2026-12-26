import { useState } from 'react';
import { invalidateListingCache } from '../../services/listingPrefetch';
import { useAppStore } from '../../store/appStore';
import { useInvalidateBookings } from '../../hooks/useGuestBookings';
import { useAuthSession } from '../../store/auth';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { knownBookingError } from './bookingText';

// One Guest cancel flow for My Bookings and the Ticket page; the Bookings refresh, then onCancelled runs after the toast
export function useGuestCancel(
  onCancelled: () => void | Promise<void>,
  listingSlug?: string,
) {
  const { bookingActions, showToast } = useAppStore();
  const { t } = useBookingTranslation();
  const invalidateBookings = useInvalidateBookings();
  const { getUserId } = useAuthSession();
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const confirmCancel = async (bookingId: string) => {
    setCancelling(true);
    setCancelError(null);
    const startedBy = getUserId();
    const res = await bookingActions.cancel(bookingId);
    setCancelling(false);
    const userChanged = getUserId() !== startedBy;

    if (res.error || !res.booking) {
      if (userChanged) return;
      setCancelError(
        knownBookingError(res.error, 'Could not cancel this booking.'),
      );
      return;
    }

    invalidateListingCache(listingSlug);
    if (userChanged) return;
    setCancelError(null);
    showToast(
      res.booking.status === 'cancelled_refund_pending'
        ? t('cancel.refundToast')
        : t('cancel.releasedToast'),
    );
    // Starts the cancel of old reads now; the modal must not wait for the refresh
    const refreshed = invalidateBookings();
    await onCancelled();
    await refreshed;
  };

  return { cancelling, cancelError, setCancelError, confirmCancel };
}
