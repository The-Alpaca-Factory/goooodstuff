import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, Loader2, ScanSearch, UserCheck } from 'lucide-react';
import {
  replaceTransferSlip,
  uploadTransferSlip,
  type LiveBooking,
} from '../../services/bookingsService';
import { readSlipRef, requestSlipCheck } from '../../services/slipCheckService';
import {
  canReplaceSlip,
  guestSlipState,
} from '../../../shared/utils/slipCheck';
import { useAuthSession } from '../../store/auth';
import { setUpdateUploading } from '../../pwa/updateState';
import { compressSlipImage } from '../../utils/transferSlipImage';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import {
  bookingErrorText,
  knownBookingError,
  slipReasonText,
} from './bookingText';

interface SlipCheckPanelProps {
  booking: LiveBooking;
  checking: boolean;
  // The Worker queued a Slip Check, so an empty result means it did not finish in time
  queued: boolean;
  onReplaced: () => void | Promise<void>;
}

// What the Guest sees while a Booking waits for the Host: the Slip Check result, and one chance to replace the slip
export function SlipCheckPanel({
  booking,
  checking,
  queued,
  onReplaced,
}: SlipCheckPanelProps) {
  const offline = !useOnline();
  const { t } = useBookingTranslation();
  const { user, getUserId } = useAuthSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A reload during the upload would lose the slip, so the update message waits
  useEffect(() => {
    setUpdateUploading(busy);
    return () => setUpdateUploading(false);
  }, [busy]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { slipCheck } = booking;

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    // Taken before any wait: this slip is only for the User who picked it
    const ownerId = user?.id ?? '';
    setBusy(true);
    setError(null);
    try {
      const slip = await compressSlipImage(file);
      const upload = await uploadTransferSlip(
        ownerId,
        slip.blob,
        slip.filename,
      );
      if (upload.error || !upload.path) {
        throw new Error(
          knownBookingError(upload.error, 'Could not upload the new slip.'),
        );
      }
      const replaced = await replaceTransferSlip(
        booking.id,
        upload.path,
        await readSlipRef(file),
      );
      if (replaced.error) throw new Error(replaced.error);
      await requestSlipCheck(booking.id);
      await onReplaced();
    } catch (err) {
      // The next User must not see a message about this slip
      if (getUserId() !== ownerId) return;
      setError(
        knownBookingError(
          err instanceof Error ? err.message : null,
          'Could not replace the slip.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const state = guestSlipState(slipCheck, { checking, queued });
  if (state === 'checking') {
    return (
      <div
        role="status"
        data-testid="slip-check-checking"
        className="mt-4 flex items-start gap-2.5 rounded-2xl border border-border bg-card px-4 py-3 text-[13px] text-foreground"
      >
        <Loader2
          size={15}
          className="mt-0.5 shrink-0 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
        <div>
          <p className="font-bold">{t('slip.checking')}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {t('slip.checkingBody')}
          </p>
        </div>
      </div>
    );
  }

  if (state === 'none') return null;

  if (state === 'host_check') {
    return (
      <div
        role="status"
        data-testid="slip-check-host-check"
        className="mt-4 flex items-start gap-2.5 rounded-2xl border border-border bg-card px-4 py-3 text-[13px] text-foreground"
      >
        <UserCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">{t('slip.hostWillCheck')}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {t('slip.heldReview')}
          </p>
        </div>
      </div>
    );
  }

  if (state === 'host_confirm' || !slipCheck) {
    return (
      <div
        role="status"
        data-testid="slip-check-host-confirm"
        className="mt-4 flex items-start gap-2.5 rounded-2xl border border-border bg-card px-4 py-3 text-[13px] text-foreground"
      >
        <UserCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">{t('slip.hostConfirmSoon')}</p>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            {t('slip.heldReview')}
          </p>
        </div>
      </div>
    );
  }

  const reason =
    slipCheck.status !== 'fraud' && slipCheck.reason
      ? slipReasonText(t, slipCheck.reason)
      : null;
  const canReplace = canReplaceSlip(slipCheck, Boolean(booking.slipReplaced));
  return (
    <div
      role="status"
      data-testid="slip-check-failed"
      className="mt-4 rounded-2xl border border-amber-300/80 bg-amber-50 px-4 py-3 text-[13px] text-amber-950"
    >
      <div className="flex items-start gap-2.5">
        <ScanSearch size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">{t('slip.noMatch')}</p>
          {reason && <p className="mt-0.5 text-[12px]">{reason}</p>}
          <p className="mt-0.5 text-[12px] text-amber-900/85">
            {canReplace ? t('slip.canReplace') : t('slip.willReview')}
          </p>
        </div>
      </div>
      {canReplace && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            onChange={(e) => void handleFile(e)}
            className="sr-only"
            aria-label={t('slip.chooseDifferent')}
          />
          <button
            type="button"
            disabled={busy || offline}
            onClick={() => fileInputRef.current?.click()}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 py-2 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
          >
            {busy && (
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            )}
            {t('slip.uploadDifferent')}
          </button>
          {offline && <OfflineReason action="upload a slip" />}
        </>
      )}
      {error && (
        <p className="mt-2 flex items-center gap-1.5 text-[12px] font-semibold text-destructive">
          <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
          {bookingErrorText(t, error)}
        </p>
      )}
    </div>
  );
}
