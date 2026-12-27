import { useLanguage } from '../../i18n/useLanguage';
import { useEffect } from 'react';
import { AlertCircle, AlertTriangle, Loader2, X } from 'lucide-react';
import type { Booking } from '../../../shared/types';
import type { LiveBooking } from '../../services/bookingsService';
import { formatDateShort, formatPrice } from '../../../shared/utils/format';
import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { Trans } from 'react-i18next';
import { bookingErrorText, filledText } from './bookingText';

interface CancelBookingModalProps {
  booking: Booking | LiveBooking | null;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onConfirm: (bookingId: string) => void | Promise<void>;
}

export function CancelBookingModal({
  booking,
  isSubmitting = false,
  errorMessage = null,
  onClose,
  onConfirm,
}: CancelBookingModalProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const offline = !useOnline();
  useEffect(() => {
    if (!booking) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [booking, isSubmitting, onClose]);

  if (!booking) return null;

  const isPaidBooking = booking.totalPrice > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('cancel.dialogLabel')}
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] sm:items-center">
        <button
          type="button"
          aria-label={t('cancel.closeModal')}
          disabled={isSubmitting}
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />

        <div className="relative z-10 w-full rounded-[28px] bg-background p-6 shadow-2xl">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label={t('cancel.close')}
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-50"
          >
            <X size={17} />
          </button>

          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertTriangle size={22} />
          </div>

          <h2 className="gs-title mt-4 text-[28px] text-foreground">
            {t('cancel.title')}
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
            <Trans
              t={t}
              i18nKey="cancel.body"
              values={{
                date: formatDateShort(booking.date, language),
                time: booking.time,
              }}
              components={{
                code: (
                  <span className="font-mono font-semibold text-foreground">
                    {booking.ticketCode}
                  </span>
                ),
                listing: (
                  <span className="font-semibold text-foreground">
                    {filledText(t, 'listingTitle', booking.activityTitle)}
                  </span>
                ),
              }}
            />
          </p>

          <div className="mt-4 rounded-2xl bg-secondary px-4 py-3 text-[13px] leading-relaxed text-foreground/85">
            {isPaidBooking ? (
              <Trans
                t={t}
                i18nKey="cancel.paid"
                values={{
                  amount: formatPrice(booking.totalPrice, language),
                }}
                components={{ amount: <span className="font-bold" /> }}
              />
            ) : (
              t('cancel.free')
            )}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/6 px-3.5 py-2.5 text-[12px] font-semibold text-destructive"
            >
              <AlertCircle
                size={14}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <span>{bookingErrorText(t, errorMessage)}</span>
            </div>
          )}

          {offline && <OfflineReason action="cancel" className="mt-4" />}
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={isSubmitting || offline}
              onClick={() => void onConfirm(booking.id)}
              className="gs-btn w-full gap-2 bg-destructive text-white hover:brightness-95 disabled:opacity-60"
            >
              {isSubmitting && (
                <Loader2
                  size={15}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              {isSubmitting ? t('cancel.cancelling') : t('cancel.confirm')}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="gs-btn w-full border border-border bg-background text-foreground hover:bg-secondary disabled:opacity-60"
            >
              {t('cancel.keep')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
