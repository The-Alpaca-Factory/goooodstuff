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
import { formatPrice } from '../../utils/format';
import type { HostGuestBooking } from '../../services/hostGuestsService';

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
  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Inspect Transfer Slip"
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center">
        <button
          type="button"
          aria-label="Close Transfer Slip viewer"
          disabled={busy}
          onClick={onClose}
          className="absolute inset-0 bg-ink/60 backdrop-blur-[2px]"
        />

        <div className="relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-[28px] bg-background shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="gs-title text-[24px] leading-none text-foreground">
                  Transfer Slip
                </h2>
                {booking.isOverdueSlip && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-900">
                    <AlertTriangle size={10} />
                    Overdue (&gt;12h)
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
              aria-label="Close"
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
                    Loading private Transfer Slip…
                  </p>
                </div>
              ) : error ? (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <AlertCircle size={22} className="text-destructive" />
                  <p className="text-[13px] font-semibold text-foreground">
                    Could not load Transfer Slip
                  </p>
                  <p className="text-[12px] text-muted-foreground">{error}</p>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground"
                  >
                    <RefreshCw size={12} />
                    Retry
                  </button>
                </div>
              ) : signedUrl ? (
                <img
                  src={signedUrl}
                  alt={`Transfer slip from ${booking.guestName}`}
                  decoding="async"
                  className="max-h-[52vh] w-auto rounded-xl object-contain"
                />
              ) : null}
            </div>

            <div className="mt-3 rounded-2xl bg-secondary/70 px-3.5 py-2.5 text-[12px] text-muted-foreground">
              Match the amount (
              <strong className="text-foreground">
                {formatPrice(booking.totalPrice, language)}
              </strong>
              ) and timestamp against your bank app before approving.
            </div>

            {rejectOpen && (
              <div className="mt-3 rounded-2xl border border-destructive/25 bg-destructive/5 p-3">
                <label
                  htmlFor="slip-modal-reject-reason"
                  className="block text-[12px] font-bold text-foreground"
                >
                  Rejection reason <span className="text-destructive">*</span>
                </label>
                <textarea
                  id="slip-modal-reject-reason"
                  rows={2}
                  value={rejectReason}
                  disabled={busy}
                  onChange={(e) => onReasonChange(e.target.value)}
                  placeholder="e.g. Transfer amount did not match booking total"
                  className="mt-1.5 w-full resize-none rounded-xl border border-border bg-white px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
                />
                {rejectError && (
                  <p className="mt-1 text-[11px] font-semibold text-destructive">
                    {rejectError}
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
                    Confirm Reject
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onCancelReject}
                    className="rounded-xl border border-border bg-white px-3 py-2 text-[12px] font-semibold text-foreground"
                  >
                    Cancel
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
                Approve Slip
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onToggleReject}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-4 py-3 text-[13px] font-bold text-foreground transition hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive disabled:opacity-50"
              >
                <XCircle size={15} />
                Reject
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
