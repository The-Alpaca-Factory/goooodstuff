import { useCallback, useState } from 'react';
import { track } from '../../services/analytics';
import { invalidateListingCache } from '../../services/listingPrefetch';
import { hostCancelSession } from '../../services/cancellationService';
import { GUEST_EMAIL_FAILED_MESSAGE } from './useHostAction';
import { useAppStore } from '../../store/appStore';
import type { Session } from '../../types';

export function useSessionCancel(
  onCancelled: () => void | Promise<void>,
  listingSlug?: string,
) {
  const { showToast, refreshLoadedListings } = useAppStore();
  const [session, setSession] = useState<Session | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const request = (sess: Session) => {
    setSession(sess);
    setReason('');
    setError(null);
  };

  const close = () => {
    setSession(null);
    setError(null);
  };

  const reset = useCallback(() => {
    setSession(null);
    setReason('');
    setError(null);
  }, []);

  const pickPreset = (preset: string) => {
    setReason(preset);
    setError(null);
  };

  const changeReason = (value: string) => {
    setReason(value);
    if (error) setError(null);
  };

  const confirm = async () => {
    if (!session) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setError('Please enter a cancellation reason.');
      return;
    }

    setCancelling(true);
    setError(null);
    const res = await hostCancelSession(session.id, trimmed);
    setCancelling(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    const affected = res.bookings.length;
    track('session_cancelled', { guests_affected: affected });
    invalidateListingCache(listingSlug);
    void refreshLoadedListings();
    reset();
    showToast(
      res.notificationErrors.length > 0
        ? GUEST_EMAIL_FAILED_MESSAGE
        : affected > 0
          ? `Session cancelled · ${affected} ${affected === 1 ? 'guest' : 'guests'} notified`
          : 'Session cancelled',
    );
    await onCancelled();
  };

  return {
    session,
    reason,
    error,
    cancelling,
    request,
    close,
    reset,
    pickPreset,
    changeReason,
    confirm,
  };
}
