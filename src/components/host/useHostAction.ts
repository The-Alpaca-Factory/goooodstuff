import { useState } from 'react';
import { useAppStore } from '../../store/appStore';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';
import { hostErrorText } from '../../i18n/hostText';

interface HostActionResult<B> {
  booking?: B | null;
  error?: string | null;
  notification?: Promise<{ dispatched: boolean }> | null;
  notificationError?: string | null;
}

export function useHostAction() {
  const { showToast } = useAppStore();
  const { t } = useHostGuestsTranslation();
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
      showToast(
        res.error ? hostErrorText(res.error, failMessage) : failMessage,
      );
      return false;
    }
    await onSuccess(res.booking);
    if (res.notificationError) showToast(t('emailFailed'));
    // Approve and reject send the email in the background, so the action is already saved when it fails
    void res.notification?.then((outcome) => {
      if (!outcome.dispatched) showToast(t('emailFailed'));
    });
    return true;
  };

  return { busyBookingId, runHostAction };
}
