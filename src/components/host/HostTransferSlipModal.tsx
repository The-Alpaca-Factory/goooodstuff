import { useLanguage } from '../../i18n/useLanguage';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Loader2,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { formatPrice } from '../../../shared/utils/format';
import type { HostGuestBooking } from '../../services/hostGuestsService';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';
import { hostErrorText } from '../../i18n/hostText';
import { Trans } from 'react-i18next';

interface HostTransferSlipModalProps {
  booking: HostGuestBooking;
  busy: boolean;
  loading: boolean;
  error: string | null;
  signedUrl: string | null;
  rejectOpen: boolean;
  rejectReason: string;
  rejectError: string | null;
  onClose: () => void;
  onRetry: () => void;
  onApprove: () => void;
  onToggleReject: () => void;
  onCancelReject: () => void;
  onReasonChange: (value: string) => void;
  onConfirmReject: () => void;
}

export function HostTransferSlipModal({
  booking,
  busy,
  loading,
  error,
  signedUrl,
  rejectOpen,
  rejectReason,
  rejectError,
  onClose,
  onRetry,
  onApprove,
  onToggleReject,
  onCancelReject,
  onReasonChange,
  onConfirmReject,
}: HostTransferSlipModalProps) {
  const language = useLanguage();
  const { t } = useHostGuestsTranslation();
  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('slip.dialog')}
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center">
        <button
          type="button"
          aria-label={t('slip.closeViewer')}
          disabled={busy}
          onClick={onClose}
          className="absolute inset-0 bg-ink/60 backdrop-blur-[2px]"
        />

        <div className="relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[28px] bg-background shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="gs-title text-[24px] leading-none text-foreground">
                  {t('slip.title')}
                </h2>
                {booking.isOverdueSlip && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-900">
                    <AlertTriangle size={10} />
                    {t('slip.overdue')}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-[12px] font-semibold text-muted-foreground">
                {booking.guestName} ·{' '}
                <span className="font-mono text-foreground">
                  {booking.ticketCode}
                </span>{' '}
                · {formatPrice(booking.totalPrice, language)}
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label={t('host:close')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70"
            >
              <X size={17} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4">
            <div className="flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl border border-border bg-secondary/45 p-2">
              {loading ? (
                <div className="flex flex-col items-center gap-2 py-12 text-center">
                  <Loader2
                    size={24}
                    className="animate-spin text-muted-foreground"
                  />
                  <p className="text-[12px] font-semibold text-muted-foreground">
                    {t('slip.loading')}
                  </p>
                </div>
              ) : error ? (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <AlertCircle size={22} className="text-destructive" />
                  <p className="text-[13px] font-semibold text-foreground">
                    {t('slip.loadFailed')}
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {hostErrorText(error)}
                  </p>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground"
                  >
                    <RefreshCw size={12} />
                    {t('host:retry')}
                  </button>
                </div>
              ) : signedUrl ? (
                <img
                  src={signedUrl}
                  alt={t('slip.alt', { name: booking.guestName })}
                  decoding="async"
                  className="max-h-[52vh] w-auto rounded-xl object-contain"
                />
              ) : null}
            </div>

            <div className="mt-3 rounded-2xl bg-secondary/70 px-3.5 py-2.5 text-[12px] text-muted-foreground">
              <Trans
                t={t}
                i18nKey="slip.match"
                values={{ price: formatPrice(booking.totalPrice, language) }}
                components={{ b: <strong className="text-foreground" /> }}
              />
            </div>

            {rejectOpen && (
              <div className="mt-3 rounded-2xl border border-destructive/25 bg-destructive/5 p-3">
                <label
                  htmlFor="slip-modal-reject-reason"
                  className="block text-[12px] font-bold text-foreground"
                >
                  {t('reason.label')}{' '}
                  <span className="text-destructive">*</span>
                </label>
                <textarea
                  id="slip-modal-reject-reason"
                  rows={2}
                  value={rejectReason}
                  disabled={busy}
                  onChange={(e) => onReasonChange(e.target.value)}
                  placeholder={t('slip.reasonPlaceholder')}
                  className="mt-1.5 w-full resize-none rounded-xl border border-border bg-white px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
                />
                {rejectError && (
                  <p className="mt-1 text-[11px] font-semibold text-destructive">
                    {hostErrorText(rejectError)}
                  </p>
                )}
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onConfirmReject}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-destructive px-3.5 py-2 text-[12px] font-bold text-white hover:brightness-95 disabled:opacity-50"
                  >
                    {busy && <Loader2 size={13} className="animate-spin" />}
                    {t('reason.confirm')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onCancelReject}
                    className="rounded-xl border border-border bg-white px-3 py-2 text-[12px] font-semibold text-foreground"
                  >
                    {t('host:cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {booking.dbStatus === 'pending_verification' && (
            <div className="flex shrink-0 items-center gap-2 border-t border-border bg-background px-5 py-3.5">
              <button
                type="button"
                disabled={busy}
                onClick={onApprove}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-brand px-4 py-3 text-[13px] font-extrabold text-brand-foreground shadow-2xs transition hover:brightness-[0.97] active:scale-[0.98] disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Check size={15} strokeWidth={2.75} />
                )}
                {t('slip.approve')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onToggleReject}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-4 py-3 text-[13px] font-bold text-foreground transition hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive disabled:opacity-50"
              >
                <XCircle size={15} />
                {t('slip.reject')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
