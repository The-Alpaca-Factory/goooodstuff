import { useCallback, useState } from 'react';
import { createTransferSlipSignedUrl } from '../../services/bookingsService';
import type { HostGuestBooking } from '../../services/hostGuestsService';

export function useSlipViewer() {
  const [slipBooking, setSlipBooking] = useState<HostGuestBooking | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const open = useCallback(async (booking: HostGuestBooking) => {
    setSlipBooking(booking);
    setSignedUrl(null);
    setError(null);
    setRejectOpen(false);
    setRejectReason('');
    setRejectError(null);

    if (!booking.transferSlipPath) {
      setError('No Transfer Slip file is attached to this booking.');
      return;
    }

    setLoading(true);
    const { signedUrl: url, error: urlError } =
      await createTransferSlipSignedUrl(booking.transferSlipPath, 300);
    setLoading(false);

    if (urlError || !url) {
      setError(urlError || 'Unable to load private Transfer Slip.');
      return;
    }
    setSignedUrl(url);
  }, []);

  const close = useCallback(() => setSlipBooking(null), []);

  const closeFor = (bookingId: string) => {
    if (slipBooking?.id === bookingId) setSlipBooking(null);
  };

  const cancelReject = () => {
    setRejectOpen(false);
    setRejectError(null);
  };

  const changeReason = (value: string) => {
    setRejectReason(value);
    if (rejectError) setRejectError(null);
  };

  // Returns the trimmed reason, or null after showing the validation error
  const takeRejectReason = (): string | null => {
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectError('Please enter a reason for rejecting this slip.');
      return null;
    }
    setRejectError(null);
    return trimmed;
  };

  return {
    slipBooking,
    signedUrl,
    loading,
    error,
    rejectOpen,
    rejectReason,
    rejectError,
    open,
    close,
    closeFor,
    toggleReject: () => setRejectOpen((prev) => !prev),
    cancelReject,
    changeReason,
    takeRejectReason,
  };
}
