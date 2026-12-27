import { guestDisplayName } from './guestName';
import { isLiveBooking } from '../services/bookingDisplay';
import type { HostGuestBooking } from '../services/hostGuestsService';
import type { Booking } from '../../shared/types';

export function escapeCsvField(
  value: string | number | undefined | null,
): string {
  let str = value === undefined || value === null ? '' : String(value);
  // Spreadsheets evaluate a leading formula character even inside quotes (CWE-1236).
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
export function buildGuestListCsv(
  bookings: Array<Booking | HostGuestBooking>,
): string {
  const rows = [
    CSV_HEADERS.map(escapeCsvField).join(','),
    ...bookings.map((b) => {
      const contact =
        b.guestContact?.trim() ||
        b.guestPhone?.trim() ||
        b.guestEmail?.trim() ||
        '';
      const note = b.guestNote?.trim() || b.notes?.trim() || '';
      const source = b.isWalkIn ? 'Walk-in Guest' : 'Online';
      return [
        b.ticketCode,
        guestDisplayName(b),
        contact,
        b.date,
        b.time,
        b.adults,
        b.youths,
        Math.round(b.totalPrice),
        formatStatusForCsv(b),
        source,
        note,
      ]
        .map(escapeCsvField)
        .join(',');
    }),
  ];
  return rows.join('\r\n');
}
export const CSV_HEADERS = [
  'Ticket Code',
  'Guest Name',
  'Contact',
  'Date',
  'Time',
  'Adults',
  'Youth',
  'Total THB',
  'Status',
  'Source',
  'Note',
];

export function formatStatusForCsv(
  booking: Booking | HostGuestBooking,
): string {
  if (isLiveBooking(booking)) {
    switch (booking.dbStatus) {
      case 'pending_verification':
        return 'Pending Verification';
      case 'confirmed':
        return 'Confirmed';
      case 'checked_in':
        return 'Checked In';
      case 'rejected':
        return 'Rejected';
      case 'cancelled_refund_pending':
        return 'Cancelled (Refund Pending)';
      case 'refunded':
        return 'Refunded';
      case 'cancelled':
        return 'Cancelled';
    }
  }
  if (booking.status === 'completed') return 'Checked In';
  if (booking.status === 'cancelled') return 'Cancelled';
  return 'Confirmed';
}
