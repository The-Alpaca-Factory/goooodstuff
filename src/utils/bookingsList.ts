import type { BookingStatusDisplay } from '../services/bookingsService';
import type { BookingTab } from '../types';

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

export function getStatusToneClass(tone: BookingStatusDisplay['tone']): string {
  switch (tone) {
    case 'confirmed':
      return 'bg-success/12 text-success-foreground';
    case 'checked_in':
      return 'bg-ink text-brand';
    case 'pending':
      return 'bg-amber-500/15 text-amber-900';
    case 'warning':
      return 'bg-amber-500/15 text-amber-900';
    case 'destructive':
      return 'bg-destructive/10 text-destructive';
    case 'neutral':
    default:
      return 'bg-secondary text-foreground';
  }
}
