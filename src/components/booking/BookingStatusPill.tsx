import { CheckCircle2, Hourglass, RefreshCw, XCircle } from 'lucide-react';
import { type LiveBooking } from '../../services/bookingsService';
import {
  getBookingStatusDisplay,
  isLiveBooking,
} from '../../services/bookingDisplay';
import { getStatusToneClass } from '../../utils/bookingsList';
import type { Booking } from '../../types';

export function BookingStatusPill({
  booking,
}: {
  booking: Booking | LiveBooking;
}) {
  const status = getBookingStatusDisplay(booking);
  const live = isLiveBooking(booking) ? booking : null;

  if (live?.dbStatus === 'cancelled_refund_pending') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
        <RefreshCw size={11} aria-hidden="true" />
        Cancelled — Refund Pending
      </span>
    );
  }

  if (live?.dbStatus === 'refunded') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-[11px] font-bold text-success-foreground">
        <CheckCircle2 size={11} aria-hidden="true" />
        Refunded
      </span>
    );
  }

  const toneClass = getStatusToneClass(status.tone);

  const Icon = (() => {
    switch (status.tone) {
      case 'confirmed':
      case 'checked_in':
        return CheckCircle2;
      case 'pending':
        return Hourglass;
      case 'warning':
      case 'neutral':
        return RefreshCw;
      case 'destructive':
      default:
        return XCircle;
    }
  })();

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${toneClass}`}
    >
      <Icon size={11} aria-hidden="true" />
      {status.shortLabel}
    </span>
  );
}
