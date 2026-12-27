import { formatPaymentMethodLabel } from '../utils/payment';
import type { Booking, BookingTab } from '../../shared/types';
import type { DbBookingStatus, LiveBooking } from './bookingsService';

export interface BookingStatusDisplay {
  code: DbBookingStatus | BookingTab;
  label: string;
  shortLabel: string;
  tone:
    | 'confirmed'
    | 'pending'
    | 'checked_in'
    | 'warning'
    | 'destructive'
    | 'neutral';
  isTicketIssued: boolean;
}

export function isLiveBooking(booking: Booking): booking is LiveBooking {
  return (
    'dbStatus' in booking &&
    typeof (booking as LiveBooking).dbStatus === 'string'
  );
}

// A Cancelled Session cannot be reviewed (#737)
export function isSessionCancelled(booking: Booking | LiveBooking): boolean {
  return isLiveBooking(booking) && booking.sessionStatus === 'cancelled';
}

export function getBookingStatusDisplay(
  booking: Booking | LiveBooking,
): BookingStatusDisplay {
  if (isLiveBooking(booking)) {
    switch (booking.dbStatus) {
      case 'confirmed':
        return {
          code: 'confirmed',
          label: 'Confirmed',
          shortLabel: 'Confirmed',
          tone: 'confirmed',
          isTicketIssued: true,
        };
      case 'checked_in':
        return {
          code: 'checked_in',
          label: 'Checked In',
          shortLabel: 'Checked In',
          tone: 'checked_in',
          isTicketIssued: true,
        };
      case 'pending_verification':
        return {
          code: 'pending_verification',
          label: 'Pending Host Verification',
          shortLabel: 'Pending Verification',
          tone: 'pending',
          isTicketIssued: false,
        };
      case 'rejected':
        return {
          code: 'rejected',
          label: 'Payment Rejected',
          shortLabel: 'Rejected',
          tone: 'destructive',
          isTicketIssued: false,
        };
      case 'cancelled_refund_pending':
        return {
          code: 'cancelled_refund_pending',
          label: 'Cancelled · Refund Pending',
          shortLabel: 'Refund pending',
          tone: 'warning',
          isTicketIssued: false,
        };
      case 'refunded':
        return {
          code: 'refunded',
          label: 'Refunded',
          shortLabel: 'Refunded',
          tone: 'confirmed',
          isTicketIssued: false,
        };
      case 'cancelled':
        return {
          code: 'cancelled',
          label: 'Cancelled',
          shortLabel: 'Cancelled',
          tone: 'destructive',
          isTicketIssued: false,
        };
    }
  }

  switch (booking.status) {
    case 'completed':
      return {
        code: 'completed',
        label: 'Checked In',
        shortLabel: 'Checked In',
        tone: 'checked_in',
        isTicketIssued: true,
      };
    case 'cancelled':
      return {
        code: 'cancelled',
        label: 'Cancelled',
        shortLabel: 'Cancelled',
        tone: 'destructive',
        isTicketIssued: false,
      };
    default:
      return {
        code: 'upcoming',
        label: 'Confirmed · Upcoming',
        shortLabel: 'Confirmed',
        tone: 'confirmed',
        isTicketIssued: true,
      };
  }
}

export function formatBookingPaymentLabel(
  booking: Booking | LiveBooking,
): string {
  if (isLiveBooking(booking)) {
    switch (booking.dbPaymentMethod) {
      case 'free':
        return 'Free booking';
      case 'walk_in':
        return 'Walk-in Guest';
      case 'promptpay':
        return 'PromptPay';
    }
  }
  if (booking.totalPrice <= 0) {
    return 'Free booking';
  }
  return formatPaymentMethodLabel(booking.paymentMethod, booking.cardLast4);
}
