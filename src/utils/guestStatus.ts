import type { Booking } from '../../shared/types';
import { type DbBookingStatus } from '../services/bookingsService';
import { isLiveBooking } from '../services/bookingDisplay';
import type { HostGuestBooking } from '../services/hostGuestsService';
import { hostSlipBadge, type SlipBadge } from '../../shared/utils/slipCheck';

export type GuestStatusCode = DbBookingStatus | null;

export interface GuestStatus {
  status: GuestStatusCode;
  isOverdueSlip: boolean;
  overdueWindow: '1h' | '12h';
  slipCheckReason: string | null;
  slipBadge: SlipBadge | null;
}

// A Walk-in or local Booking has no db status; its tab status maps to the same codes
function statusOf(booking: Booking | HostGuestBooking): GuestStatusCode {
  if (isLiveBooking(booking)) return booking.dbStatus;
  if (booking.status === 'upcoming') return 'confirmed';
  if (booking.status === 'completed') return 'checked_in';
  if (booking.status === 'cancelled') return 'cancelled';
  return null;
}

export function deriveGuestStatus(
  booking: Booking | HostGuestBooking,
): GuestStatus {
  const live = isLiveBooking(booking) ? (booking as HostGuestBooking) : null;
  const status = statusOf(booking);
  return {
    status,
    isOverdueSlip: Boolean(live?.isOverdueSlip),
    overdueWindow: live?.slipCheck?.status === 'fraud' ? '1h' : '12h',
    slipCheckReason: live?.slipCheck?.reason ?? null,
    slipBadge: live
      ? hostSlipBadge(live.slipCheck, {
          confirmed: status === 'confirmed' || status === 'checked_in',
          replaced: Boolean(live.slipReplaced),
          previousQr:
            status === 'pending_verification' && Boolean(live.paidToPreviousQr),
        })
      : null,
  };
}
