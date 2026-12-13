import { useState } from 'react';
import { useAppStore } from '../../store/appStore';

interface HostActionResult<B> {
  booking?: B | null;
  error?: string | null;
}

// One Host Booking command: busy flag, the call, the failure toast, then onSuccess
export function useHostAction() {
  const { showToast } = useAppStore();
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);

  const runHostAction = async <B>(
    bookingId: string,
    call: () => Promise<HostActionResult<B>>,
    failMessage: string,
    onSuccess: (updated: B) => void | Promise<void>,
  ): Promise<boolean> => {
    setBusyBookingId(bookingId);
    const res = await call();
    setBusyBookingId(null);

    if (res.error || !res.booking) {
      showToast(res.error || failMessage);
      return false;
    }
    await onSuccess(res.booking);
    return true;
  };

  return { busyBookingId, runHostAction };
}
