import { useState } from 'react';
import { useAppStore } from '../../store/appStore';

export const GUEST_EMAIL_FAILED_MESSAGE =
  'Saved, but the email to the Guest was not sent.';

interface HostActionResult<B> {
  booking?: B | null;
  error?: string | null;
  notification?: Promise<{ dispatched: boolean }> | null;
  notificationError?: string | null;
}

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
    if (res.notificationError) showToast(GUEST_EMAIL_FAILED_MESSAGE);
    // Approve and reject send the email in the background, so the action is already saved when it fails
    void res.notification?.then((outcome) => {
      if (!outcome.dispatched) showToast(GUEST_EMAIL_FAILED_MESSAGE);
    });
    return true;
  };

  return { busyBookingId, runHostAction };
}
