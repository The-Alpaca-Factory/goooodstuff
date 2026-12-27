import { useLanguage } from '../../i18n/useLanguage';
import { useState } from 'react';
import { useOnline } from '../../hooks/useConnectivity';
import { OfflineReason } from '../OfflineReason';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Hourglass,
  Loader2,
  Mail,
  MessageSquareText,
  Phone,
  RefreshCw,
  Ticket,
  Users,
  XCircle,
} from 'lucide-react';
import type { Booking } from '../../../shared/types';
import {
  formatClockTime,
  formatDateShort,
  formatPartySummary,
  formatPrice,
} from '../../../shared/utils/format';
import { isLiveBooking } from '../../services/bookingDisplay';
import { checkInOpensAt } from '../../utils/checkInWindow';
import { useRenderAt } from '../booking/useRenderAt';
import { extractBangkokDateAndTime } from '../../../shared/data/listings';
import type { HostGuestBooking } from '../../services/hostGuestsService';
import { guestDisplayName } from '../../utils/guestName';
import { deriveGuestStatus } from '../../utils/guestStatus';
import { SlipCheckBadge } from './SlipCheckBadge';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';
import { hostErrorText } from '../../i18n/hostText';

interface GuestRowCardProps {
  booking: Booking | HostGuestBooking;
  isBusy?: boolean;
  onCheckIn: (booking: Booking | HostGuestBooking) => void;
  onApprove?: (booking: HostGuestBooking) => void;
  onReject?: (
    booking: HostGuestBooking,
    reason: string,
  ) => Promise<boolean> | void;
  onMarkRefunded?: (booking: HostGuestBooking) => void;
  onViewSlip?: (booking: HostGuestBooking) => void;
}

const QUICK_REJECT_REASONS = [
  'reason.amount',
  'reason.unclear',
  'reason.notReceived',
] as const;

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'G';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function isHostGuestBooking(
  booking: Booking | HostGuestBooking,
): booking is HostGuestBooking {
  return isLiveBooking(booking);
}

export function GuestRowCard({
  booking,
  isBusy = false,
  onCheckIn,
  onApprove,
  onReject,
  onMarkRefunded,
  onViewSlip,
}: GuestRowCardProps) {
  const language = useLanguage();
  const { t } = useHostGuestsTranslation();
  const offline = !useOnline();
  const [rejectFormOpen, setRejectFormOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectValidationError, setRejectValidationError] = useState<
    string | null
  >(null);

  const liveBooking = isHostGuestBooking(booking) ? booking : null;
  const guestName = guestDisplayName(booking, t('guestFallback'));
  const initials = getInitials(guestName);
  const contact =
    booking.guestContact?.trim() ||
    booking.guestPhone?.trim() ||
    booking.guestEmail?.trim() ||
    '';
  const secondaryEmail =
    liveBooking?.guestProfileEmail &&
    liveBooking.guestProfileEmail.toLowerCase() !== contact.toLowerCase()
      ? liveBooking.guestProfileEmail
      : null;
  const note = booking.guestNote?.trim() || booking.notes?.trim() || '';
  const isContactEmail = contact.includes('@');
  const checkedInTime = formatClockTime(booking.checkedInAt);
  const selectedOptions = booking.selectedOptions?.filter(
    (o) => o.quantity > 0,
  );
  const totalPackageSeats = selectedOptions?.reduce(
    (sum, opt) => sum + opt.quantity * opt.seatsPerUnit,
    0,
  );
  const partySummary = formatPartySummary(booking, language);

  const { status, isOverdueSlip, overdueWindow, slipBadge } =
    deriveGuestStatus(booking);
  const isPendingVerification = status === 'pending_verification';
  const isConfirmed = status === 'confirmed';
  const isCheckedIn = status === 'checked_in';
  const isRejected = status === 'rejected';
  const isRefundPending = status === 'cancelled_refund_pending';
  const isRefunded = status === 'refunded';
  const isPlainCancelled = status === 'cancelled';
  const opensAt =
    isConfirmed && liveBooking ? checkInOpensAt(liveBooking.startsAt) : null;
  useRenderAt(opensAt ?? undefined);
  const isInactive = isRejected || isPlainCancelled || isRefunded;
  const refundedTime = formatClockTime(liveBooking?.refundedAt ?? undefined);

  const handleConfirmReject = async () => {
    if (!liveBooking || !onReject) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectValidationError(
        'Please enter a reason for rejecting this slip.',
      );
      return;
    }
    setRejectValidationError(null);
    const result = await onReject(liveBooking, trimmed);
    if (result !== false) {
      setRejectFormOpen(false);
      setRejectReason('');
    }
  };

  return (
    <article
      className={`rounded-3xl border bg-card p-4 transition ${
        isRefundPending
          ? 'border-amber-400/90 shadow-2xs ring-1 ring-amber-300/50'
          : isInactive
            ? 'border-border/70 bg-secondary/35 opacity-85'
            : isOverdueSlip
              ? 'border-amber-400/90 shadow-2xs ring-1 ring-amber-300/60'
              : 'border-border shadow-2xs'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            aria-hidden="true"
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[13px] font-bold tracking-tight ${
              isCheckedIn
                ? 'bg-brand/25 text-brand-foreground'
                : isPendingVerification || isRefundPending
                  ? 'bg-amber-100 text-amber-900'
                  : isRefunded
                    ? 'bg-emerald-100 text-emerald-800'
                    : isInactive
                      ? 'bg-secondary text-muted-foreground'
                      : 'bg-ink text-ink-foreground'
            }`}
          >
            {initials}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3
                className={`truncate text-[15px] font-bold leading-snug ${
                  isInactive
                    ? 'text-muted-foreground line-through'
                    : 'text-foreground'
                }`}
              >
                {guestName}
              </h3>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  booking.isWalkIn
                    ? 'bg-ink/8 text-foreground'
                    : 'bg-secondary text-muted-foreground'
                }`}
              >
                {booking.isWalkIn ? t('row.walkIn') : t('row.online')}
              </span>
            </div>

            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Ticket size={11} className="shrink-0" aria-hidden="true" />
              <span className="font-mono font-semibold text-foreground/80">
                {booking.ticketCode}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1">
          {isPendingVerification && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
              <Hourglass size={11} aria-hidden="true" />
              {t('row.pendingSlip')}
            </span>
          )}
          {isOverdueSlip && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-orange-300 bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-900">
              <AlertTriangle size={10} aria-hidden="true" />
              {t('row.overdue', { window: overdueWindow })}
            </span>
          )}
          {isConfirmed && (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-200/90 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              <span
                className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                aria-hidden="true"
              />
              {t('row.confirmed')}
            </span>
          )}
          {isCheckedIn && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand/25 px-2.5 py-1 text-[11px] font-bold text-brand-foreground">
              <CheckCircle2 size={12} aria-hidden="true" />
              {t('row.checkedIn')}
            </span>
          )}
          {isRejected && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] font-bold text-destructive">
              <XCircle size={12} aria-hidden="true" />
              {t('row.rejected')}
            </span>
          )}
          {isRefundPending && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900">
              <RefreshCw size={11} aria-hidden="true" />
              {t('row.refundPending')}
            </span>
          )}
          {isRefunded && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200/90 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              <CheckCircle2 size={12} aria-hidden="true" />
              {t('row.refunded')}
            </span>
          )}
          {isPlainCancelled && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] font-bold text-destructive">
              <XCircle size={12} aria-hidden="true" />
              {t('row.cancelled')}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2.5 rounded-2xl bg-secondary/75 px-3.5 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] font-medium text-foreground/85">
          <span className="inline-flex items-center gap-1 font-semibold text-foreground">
            <Calendar
              size={12}
              className="shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            {formatDateShort(booking.date, language)}
          </span>
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock
              size={12}
              className="shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            {booking.time}
          </span>
          <span className="text-muted-foreground" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1">
            <Users
              size={12}
              className="shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            {partySummary}
            {totalPackageSeats && totalPackageSeats > 0
              ? ` ${t('row.seats', { count: totalPackageSeats })}`
              : ''}
          </span>
        </div>

        <span
          className={`shrink-0 text-[13px] font-bold tabular-nums ${
            isInactive
              ? 'text-muted-foreground line-through'
              : 'text-foreground'
          }`}
        >
          {formatPrice(booking.totalPrice, language)}
        </span>
      </div>

      {(contact || secondaryEmail) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[12px] text-muted-foreground">
          {contact && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {isContactEmail ? (
                <Mail
                  size={12}
                  className="shrink-0 text-foreground/60"
                  aria-hidden="true"
                />
              ) : (
                <Phone
                  size={12}
                  className="shrink-0 text-foreground/60"
                  aria-hidden="true"
                />
              )}
              <span className="truncate font-medium text-foreground/80">
                {contact}
              </span>
            </span>
          )}
          {secondaryEmail && (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Mail
                size={12}
                className="shrink-0 text-foreground/60"
                aria-hidden="true"
              />
              <span className="truncate font-medium text-foreground/75">
                {secondaryEmail}
              </span>
            </span>
          )}
        </div>
      )}

      {note && (
        <div className="mt-2.5 flex items-start gap-2 rounded-2xl border border-border/60 bg-secondary/50 px-3 py-2 text-[12px] leading-relaxed text-foreground/80">
          <MessageSquareText
            size={13}
            className="mt-0.5 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <p className="min-w-0 break-words">{note}</p>
        </div>
      )}

      {slipBadge && <SlipCheckBadge badge={slipBadge} />}

      {isRejected && liveBooking?.rejectionReason && (
        <div className="mt-2.5 flex items-start gap-2 rounded-2xl border border-destructive/20 bg-destructive/6 px-3 py-2 text-[12px] leading-relaxed text-destructive">
          <XCircle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 break-words font-medium">
            {t('row.rejectedReason', {
              // The system writes one reason itself; a Host's own words show as written
              reason:
                liveBooking.rejectionReason ===
                'This Transfer Slip was already used for another booking'
                  ? hostErrorText(liveBooking.rejectionReason)
                  : liveBooking.rejectionReason,
            })}
          </p>
        </div>
      )}

      {isRefundPending && (
        <div className="mt-2.5 rounded-2xl border border-amber-300/80 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-950">
          <p className="font-bold">
            {t('row.refundTo', {
              price: formatPrice(booking.totalPrice, language),
            })}
          </p>
          <p className="mt-1 font-mono text-[13px] font-bold text-foreground">
            {contact || t('row.checkDetails')}
          </p>
          {secondaryEmail && (
            <p className="mt-0.5 text-[11px] text-amber-900/80">
              {secondaryEmail}
            </p>
          )}
        </div>
      )}

      <div className="mt-3.5">
        {offline &&
          (isPendingVerification || isConfirmed || isRefundPending) && (
            <OfflineReason
              action="check in, approve or reject"
              className="mb-2"
            />
          )}
        {isPendingVerification && liveBooking && (
          <div className="space-y-2.5">
            {liveBooking.transferSlipPath && onViewSlip && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onViewSlip(liveBooking)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
              >
                <Eye size={15} aria-hidden="true" />
                {t('row.viewSlip')}
              </button>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy || offline}
                onClick={() => onApprove?.(liveBooking)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-brand px-3.5 py-2.5 text-[13px] font-bold text-brand-foreground shadow-2xs transition hover:brightness-[0.97] active:scale-[0.98] disabled:opacity-50"
              >
                {isBusy ? (
                  <Loader2
                    size={15}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Check size={15} strokeWidth={2.75} aria-hidden="true" />
                )}
                {t('row.approve')}
              </button>

              <button
                type="button"
                disabled={isBusy || offline}
                onClick={() => {
                  setRejectFormOpen((prev) => !prev);
                  setRejectValidationError(null);
                }}
                aria-expanded={rejectFormOpen}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-border bg-background px-4 py-2.5 text-[13px] font-bold text-foreground transition hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive active:scale-[0.98] disabled:opacity-50"
              >
                <XCircle size={14} aria-hidden="true" />
                {t('row.reject')}
              </button>
            </div>

            {rejectFormOpen && (
              <div className="rounded-2xl border border-destructive/25 bg-destructive/5 p-3">
                <label
                  htmlFor={`reject-reason-${booking.id}`}
                  className="block text-[12px] font-bold text-foreground"
                >
                  {t('reason.label')}{' '}
                  <span className="text-destructive">*</span>
                </label>

                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {QUICK_REJECT_REASONS.map((key) => t(key)).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={isBusy || offline}
                      onClick={() => {
                        setRejectReason(preset);
                        setRejectValidationError(null);
                      }}
                      className="rounded-full border border-border bg-white px-2.5 py-1 text-[11px] font-semibold text-foreground transition hover:border-[var(--ink)]/50"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <textarea
                  id={`reject-reason-${booking.id}`}
                  rows={2}
                  value={rejectReason}
                  disabled={isBusy || offline}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    if (rejectValidationError) setRejectValidationError(null);
                  }}
                  placeholder={t('reason.placeholder')}
                  className="mt-2 w-full resize-none rounded-xl border border-border bg-white px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10 disabled:cursor-not-allowed disabled:bg-secondary"
                />

                {rejectValidationError && (
                  <p className="mt-1 text-[11px] font-semibold text-destructive">
                    {hostErrorText(rejectValidationError)}
                  </p>
                )}

                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy || offline}
                    onClick={() => void handleConfirmReject()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-destructive px-3.5 py-2 text-[12px] font-bold text-white transition hover:brightness-95 active:scale-[0.98] disabled:opacity-50"
                  >
                    {isBusy && (
                      <Loader2
                        size={13}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    {t('reason.confirm')}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || offline}
                    onClick={() => {
                      setRejectFormOpen(false);
                      setRejectValidationError(null);
                    }}
                    className="inline-flex items-center justify-center rounded-xl border border-border bg-white px-3 py-2 text-[12px] font-semibold text-foreground transition hover:bg-secondary"
                  >
                    {t('host:cancel')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {opensAt && liveBooking && (
          <p
            id={`check-in-opens-${booking.id}`}
            className="flex items-start gap-1.5 text-[12px] font-semibold text-muted-foreground"
          >
            <Clock size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
            {t('row.checkInOpens', {
              date: formatDateShort(
                extractBangkokDateAndTime(opensAt).dateIso,
                language,
              ),
              time: formatClockTime(opensAt) ?? '',
            })}
          </p>
        )}

        {isConfirmed && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy || offline || Boolean(opensAt)}
              aria-describedby={
                opensAt ? `check-in-opens-${booking.id}` : undefined
              }
              onClick={() => onCheckIn(booking)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-brand px-3.5 py-2.5 text-[13px] font-bold text-brand-foreground shadow-2xs transition hover:brightness-[0.97] active:scale-[0.98] disabled:opacity-50"
            >
              {isBusy ? (
                <Loader2
                  size={15}
                  className="animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2 size={15} aria-hidden="true" />
              )}
              {t('row.checkIn')}
            </button>
          </div>
        )}

        {isCheckedIn && (
          <div className="inline-flex w-full items-center justify-between rounded-2xl bg-brand/15 px-3.5 py-2 text-[12px] font-bold text-brand-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={14} aria-hidden="true" />
              {t('row.checkedIn')}
            </span>
            {checkedInTime && (
              <span className="font-mono text-[11px] font-semibold opacity-80">
                {checkedInTime}
              </span>
            )}
          </div>
        )}

        {isRejected && (
          <div className="inline-flex w-full items-center gap-1.5 rounded-2xl bg-secondary px-3.5 py-2 text-[12px] font-semibold text-muted-foreground">
            <XCircle size={14} aria-hidden="true" />
            {t('row.rejectedReleased')}
          </div>
        )}

        {isRefundPending && liveBooking && (
          <button
            type="button"
            disabled={isBusy || offline}
            onClick={() => onMarkRefunded?.(liveBooking)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-brand px-4 py-2.5 text-[13px] font-extrabold text-brand-foreground shadow-2xs transition hover:brightness-[0.97] active:scale-[0.98] disabled:opacity-50"
          >
            {isBusy ? (
              <Loader2 size={15} className="animate-spin" aria-hidden="true" />
            ) : (
              <CheckCircle2 size={15} strokeWidth={2.5} aria-hidden="true" />
            )}
            {t('row.markRefunded')}
          </button>
        )}

        {isRefunded && (
          <div className="inline-flex w-full items-center justify-between rounded-2xl bg-emerald-50 px-3.5 py-2 text-[12px] font-bold text-emerald-800">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={14} aria-hidden="true" />
              {t('row.refundedNotified')}
            </span>
            {refundedTime && (
              <span className="font-mono text-[11px] font-semibold opacity-80">
                {refundedTime}
              </span>
            )}
          </div>
        )}

        {isPlainCancelled && (
          <div className="inline-flex w-full items-center gap-1.5 rounded-2xl bg-secondary px-3.5 py-2 text-[12px] font-semibold text-muted-foreground">
            <XCircle size={14} aria-hidden="true" />
            {t('row.cancelledReleased')}
          </div>
        )}
      </div>
    </article>
  );
}
