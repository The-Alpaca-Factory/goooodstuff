import type { Booking } from '../types';

export type TicketState = 'valid' | 'expired' | 'checked-in';

export const TICKET_VALID_HOURS = 24;
const TICKET_VALID_MS = TICKET_VALID_HOURS * 60 * 60 * 1000;

// Bangkok has no DST, so a fixed +07:00 offset is exact.
export function getSessionStartMs(date: string, time: string): number {
  return new Date(`${date}T${time}:00+07:00`).getTime();
}

export function getTicketState(
  booking: Pick<Booking, 'date' | 'time' | 'checkedIn' | 'checkedInAt'>,
  now: number = Date.now()
): TicketState {
  if (booking.checkedIn || booking.checkedInAt) return 'checked-in';
  const start = getSessionStartMs(booking.date, booking.time);
  if (Number.isNaN(start)) return 'valid';
  return now >= start + TICKET_VALID_MS ? 'expired' : 'valid';
}

export function canCheckIn(
  booking: Pick<Booking, 'date' | 'time' | 'checkedIn' | 'checkedInAt'>,
  isSupabaseBooking: boolean,
  now: number = Date.now()
): boolean {
  return !isSupabaseBooking && getTicketState(booking, now) === 'valid';
}
