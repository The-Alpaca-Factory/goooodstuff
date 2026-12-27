import { useLanguage } from '../../i18n/useLanguage';
import { useMemo } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Hourglass,
  MapPin,
  RefreshCw,
  Users,
  XCircle,
} from 'lucide-react';
import type { Booking } from '../../../shared/types';
import {
  formatDateShort,
  formatPartySummary,
  formatPrice,
} from '../../../shared/utils/format';
import { type LiveBooking } from '../../services/bookingsService';
import {
  formatBookingPaymentLabel,
  getBookingStatusDisplay,
  isLiveBooking,
} from '../../services/bookingDisplay';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import {
  durationText,
  paymentText,
  SLIP_REUSED,
  filledText,
} from './bookingText';
import {
  useListingCategoryLabel,
  useNeighborhoodLabel,
} from '../../i18n/useLabels';

interface TicketCardProps {
  booking: Booking | LiveBooking;
  // The offline copy holds no guest name and no price
  offline?: boolean;
}

function buildQrMatrix(seedStr: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );

  const drawFinder = (startR: number, startC: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = startR + r;
        const cc = startC + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[rr][cc] = false;
        } else if (
          r === 0 ||
          r === 6 ||
          c === 0 ||
          c === 6 ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        ) {
          grid[rr][cc] = true;
        } else {
          grid[rr][cc] = false;
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  // Deterministic PRNG seeded by ticketCode
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const nextBit = () => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return (hash >>> 0) % 100 < 48;
  };

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c]) {
        grid[r][c] = nextBit();
      }
    }
  }

  return grid;
}

export function TicketCard({ booking, offline = false }: TicketCardProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const categoryLabel = useListingCategoryLabel();
  const neighborhoodLabel = useNeighborhoodLabel();
  const qrMatrix = useMemo(
    () => buildQrMatrix(`${booking.ticketCode}:${booking.id}`),
    [booking.ticketCode, booking.id],
  );

  const statusDisplay = getBookingStatusDisplay(booking);
  const paymentLabel = formatBookingPaymentLabel(booking);
  const live = isLiveBooking(booking) ? booking : null;
  const selectedOptions = booking.selectedOptions?.filter(
    (o) => o.quantity > 0,
  );
  const totalPackageSeats =
    selectedOptions?.reduce(
      (sum, opt) => sum + opt.quantity * opt.seatsPerUnit,
      0,
    ) ?? 0;

  // A refunded Ticket stays muted, so it does not read as a live one
  const pillTone =
    statusDisplay.code === 'refunded' ? 'neutral' : statusDisplay.tone;
  const pillConfig = (() => {
    switch (pillTone) {
      case 'checked_in':
        return {
          pillClass: 'bg-ink text-brand',
          icon: CheckCircle2,
        };
      case 'pending':
        return {
          pillClass: 'bg-amber-950 text-amber-100',
          icon: Hourglass,
        };
      case 'warning':
        return {
          pillClass: 'bg-amber-900 text-amber-100',
          icon: RefreshCw,
        };
      case 'destructive':
        return {
          pillClass: 'bg-destructive text-white',
          icon: XCircle,
        };
      case 'neutral':
        return {
          pillClass: 'bg-ink/75 text-white',
          icon: RefreshCw,
        };
      case 'confirmed':
      default:
        return {
          pillClass: 'bg-ink text-ink-foreground',
          icon: CheckCircle2,
        };
    }
  })();

  const StatusIcon = pillConfig.icon;
  const showActiveQr = statusDisplay.isTicketIssued;

  return (
    <div className="drop-shadow-[0_18px_36px_rgba(15,23,42,0.12)]">
      <div
        className="gs-ticket gs-ticket-bg overflow-hidden rounded-[28px] border border-ink/10 text-ink"
        style={{ ['--ticket-notch-y' as string]: '73%' }}
      >
        <div className="px-5 pb-6 pt-5">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold tracking-wide ${pillConfig.pillClass}`}
            >
              <StatusIcon size={13} aria-hidden="true" />
              {t(`status.${statusDisplay.code}`)}
            </span>

            <span
              className="select-none text-[18px] font-bold leading-none text-ink/85"
              style={{ fontFamily: 'var(--font-logo)' }}
            >
              Goooodstuff
            </span>
          </div>

          <div className="mt-4 flex items-center gap-3.5">
            <img
              src={booking.activityImage}
              alt={filledText(t, 'listingTitle', booking.activityTitle)}
              width={64}
              height={64}
              className="h-16 w-16 shrink-0 rounded-2xl object-cover ring-2 ring-white/75"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-ink/65">
                {categoryLabel(booking)} ·{' '}
                {filledText(t, 'area', neighborhoodLabel(booking.neighborhood))}
              </p>
              <h2 className="gs-title mt-0.5 text-[25px] leading-[1.05] text-ink">
                {filledText(t, 'listingTitle', booking.activityTitle)}
              </h2>
              <p className="mt-0.5 truncate text-xs font-medium text-ink/70">
                {t('ticket.hostedBy', {
                  hostName: filledText(t, 'hostName', booking.hostName),
                })}
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5 rounded-2xl bg-white/70 p-3.5 backdrop-blur-sm">
            <div>
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-ink/55">
                <Calendar size={11} aria-hidden="true" />
                {t('ticket.date')}
              </p>
              <p className="mt-1 text-[14px] font-bold text-ink">
                {formatDateShort(booking.date, language)}
              </p>
            </div>

            <div>
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-ink/55">
                <Clock size={11} aria-hidden="true" />
                {t('ticket.time')}
              </p>
              <p className="mt-1 text-[14px] font-bold text-ink">
                {booking.time}{' '}
                <span className="text-xs font-medium text-ink/60">
                  ({durationText(t, booking.durationLabel)})
                </span>
              </p>
            </div>

            <div className="col-span-2 border-t border-ink/10 pt-2.5">
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-ink/55">
                <MapPin size={11} aria-hidden="true" />
                {t('ticket.meetAt')}
              </p>
              <p className="mt-1 text-[13px] font-semibold text-ink">
                {filledText(t, 'area', neighborhoodLabel(booking.meetingPoint))}{' '}
                ·{' '}
                {filledText(t, 'area', neighborhoodLabel(booking.neighborhood))}
              </p>
            </div>

            <div
              className={`border-t border-ink/10 pt-2.5 ${offline ? 'col-span-2' : ''}`}
            >
              <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-ink/55">
                <Users size={11} aria-hidden="true" />
                {t('common.guests')}
              </p>
              <p className="mt-1 text-[13px] font-bold text-ink">
                {formatPartySummary(booking, language)}
              </p>
              {totalPackageSeats > 0 && (
                <p className="mt-0.5 text-[11px] font-semibold text-ink/70">
                  {t('common.seats', { count: totalPackageSeats })}
                </p>
              )}
              {!offline && booking.guestName && (
                <p className="mt-0.5 truncate text-[11px] font-medium text-ink/65">
                  {filledText(t, 'guestName', booking.guestName)}
                </p>
              )}
            </div>

            {!offline && (
              <div className="border-t border-ink/10 pt-2.5 text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-ink/55">
                  {booking.totalPrice <= 0
                    ? t('ticket.price')
                    : t('ticket.totalPaid')}
                </p>
                <p className="mt-1 text-[15px] font-bold text-ink">
                  {formatPrice(booking.totalPrice, language)}
                </p>
                <p className="mt-0.5 text-[11px] font-medium text-ink/65">
                  {paymentText(t, paymentLabel)}
                </p>
              </div>
            )}
          </div>

          {live?.dbStatus === 'rejected' && live.rejectionReason && (
            <div className="mt-3 flex items-start gap-2 rounded-2xl bg-destructive/12 px-3.5 py-2.5 text-[12px] font-medium text-destructive">
              <AlertCircle
                size={15}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <span>
                {t('ticket.hostNote', {
                  note:
                    live.rejectionReason === SLIP_REUSED
                      ? t('ticket.slipReused')
                      : live.rejectionReason,
                })}
              </span>
            </div>
          )}
        </div>

        <div className="relative px-5">
          <div className="border-t-2 border-dashed border-ink/20" />
        </div>

        {showActiveQr ? (
          <div className="flex items-center gap-4 px-5 py-5">
            <div className="shrink-0 rounded-2xl border border-ink/10 bg-white p-2 shadow-xs">
              <svg
                width="76"
                height="76"
                viewBox="0 0 21 21"
                shapeRendering="crispEdges"
                role="img"
                aria-label={t('ticket.qrLabel', { code: booking.ticketCode })}
              >
                {/* QR needs pure white to scan on any theme */}
                <rect width="21" height="21" fill="#ffffff" />
                {qrMatrix.map((row, r) =>
                  row.map((filled, c) =>
                    filled ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c}
                        y={r}
                        width="1"
                        height="1"
                        className="fill-ink"
                      />
                    ) : null,
                  ),
                )}
              </svg>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
                {t('ticket.code')}
              </p>
              <p className="mt-0.5 font-mono text-[22px] font-bold tracking-wider text-ink">
                {booking.ticketCode}
              </p>
              <p className="mt-1 text-[12px] leading-snug text-ink/70">
                {statusDisplay.tone === 'checked_in'
                  ? t('ticket.checkedIn')
                  : t('ticket.show')}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3.5 px-5 py-5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/75 text-ink/70">
              <StatusIcon size={24} aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-ink/55">
                {t('ticket.reference')}
              </p>
              <p className="mt-0.5 font-mono text-[18px] font-bold tracking-wider text-ink/80">
                {booking.ticketCode}
              </p>
              <p className="mt-1 text-[12px] leading-snug text-ink/75">
                {live?.dbStatus === 'pending_verification'
                  ? t('ticket.held')
                  : live?.dbStatus === 'cancelled_refund_pending'
                    ? t('ticket.awaitingRefund')
                    : live?.dbStatus === 'refunded'
                      ? t('ticket.refundedInactive')
                      : t('ticket.inactive')}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
