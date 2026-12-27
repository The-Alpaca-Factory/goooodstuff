import type { BookingTab } from '../../shared/types';

export function countBookingsByTab(
  bookings: Array<{ status: BookingTab }>,
): Record<BookingTab, number> {
  return {
    upcoming: bookings.filter((b) => b.status === 'upcoming').length,
    completed: bookings.filter((b) => b.status === 'completed').length,
    cancelled: bookings.filter((b) => b.status === 'cancelled').length,
  };
}

export function filterBookingsByTab<T extends { status: BookingTab }>(
  bookings: T[],
  tab: BookingTab,
): T[] {
  return bookings.filter((b) => b.status === tab);
}
