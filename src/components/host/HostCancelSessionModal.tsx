import { AlertTriangle, Loader2, X } from 'lucide-react';
import { formatDateShort } from '../../data/listings';
import type { Session } from '../../types';

const QUICK_SESSION_CANCEL_REASONS = [
  'Weather conditions',
  'Host unavailable / illness',
  'Venue maintenance issue',
];

interface HostCancelSessionModalProps {
  session: Session;
  affectedCount: number;
  reason: string;
  error: string | null;
  cancelling: boolean;
  onClose: () => void;
  onPickPreset: (preset: string) => void;
  onReasonChange: (value: string) => void;
  onConfirm: () => void;
}

export function HostCancelSessionModal({
  session,
  affectedCount,
  reason,
  error,
  cancelling,
  onClose,
  onPickPreset,
  onReasonChange,
  onConfirm,
}: HostCancelSessionModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Cancel session confirmation"
    >
      <div className="relative flex h-full w-full max-w-md items-end justify-center p-4 sm:items-center">
        <button
          type="button"
          aria-label="Close modal"
          disabled={cancelling}
          onClick={onClose}
          className="absolute inset-0 bg-ink/50 backdrop-blur-[2px]"
        />

        <div className="relative z-10 w-full rounded-[28px] bg-background p-6 shadow-2xl">
          <button
            type="button"
            disabled={cancelling}
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95 disabled:opacity-50"
          >
            <X size={17} />
          </button>

          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertTriangle size={22} />
          </div>

          <h2 className="gs-title mt-4 text-[28px] text-foreground">
            Cancel this session?
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">
              {formatDateShort(session.dateIso)} at{' '}
              {session.startTime}
            </span>{' '}
            will be closed to new bookings.
            {affectedCount > 0 ? (
              <>
                {' '}
                All{' '}
                <span className="font-semibold text-foreground">
                  {affectedCount} affected{' '}
                  {affectedCount === 1
                    ? 'booking'
                    : 'bookings'}
                </span>{' '}
                (including non-refundable bookings) will be cancelled and
                moved to Refund Pending for paid guests.
              </>
            ) : (
              ' No active guest bookings will be affected.'
            )}
          </p>

          <div className="mt-4">
            <label
              htmlFor="host-session-cancel-reason"
              className="block text-[12px] font-bold text-foreground"
            >
              Cancellation Reason <span className="text-destructive">*</span>
            </label>

            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {QUICK_SESSION_CANCEL_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={cancelling}
                  onClick={() => onPickPreset(preset)}
                  className="rounded-full border border-border bg-white px-2.5 py-1 text-[11px] font-semibold text-foreground transition hover:border-[var(--ink)]/50"
                >
                  {preset}
                </button>
              ))}
            </div>

            <textarea
              id="host-session-cancel-reason"
              rows={3}
              value={reason}
              disabled={cancelling}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder="Share why this session is being cancelled — guests will receive this reason by email."
              className="mt-2 w-full resize-none rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:bg-secondary"
            />

            {error && (
              <p
                role="alert"
                className="mt-1.5 text-[12px] font-semibold text-destructive"
              >
                {error}
              </p>
            )}
          </div>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={cancelling}
              onClick={() => onConfirm()}
              className="gs-btn w-full gap-2 bg-destructive text-white hover:brightness-95 disabled:opacity-60"
            >
              {cancelling && (
                <Loader2
                  size={15}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              {cancelling
                ? 'CANCELLING SESSION…'
                : 'CONFIRM CANCEL SESSION'}
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={onClose}
              className="gs-btn w-full border border-border bg-background text-foreground hover:bg-secondary disabled:opacity-60"
            >
              KEEP SESSION
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
