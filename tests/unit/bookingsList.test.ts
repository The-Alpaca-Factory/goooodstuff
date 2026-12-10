import { describe, expect, it } from 'vitest';
import {
  countBookingsByTab,
  filterBookingsByTab,
  getStatusToneClass,
} from '../../src/utils/bookingsList';
import { makeBooking } from './fixtures';

const bookings = [
  makeBooking({ id: '1', status: 'upcoming' }),
  makeBooking({ id: '2', status: 'upcoming' }),
  makeBooking({ id: '3', status: 'completed' }),
  makeBooking({ id: '4', status: 'cancelled' }),
];

describe('bookings tabs', () => {
  it('counts bookings per tab', () => {
    expect(countBookingsByTab(bookings)).toEqual({
      upcoming: 2,
      completed: 1,
      cancelled: 1,
    });
    expect(countBookingsByTab([])).toEqual({
      upcoming: 0,
      completed: 0,
      cancelled: 0,
    });
  });

  it('filters bookings by tab', () => {
    expect(filterBookingsByTab(bookings, 'upcoming').map((b) => b.id)).toEqual([
      '1',
      '2',
    ]);
    expect(filterBookingsByTab(bookings, 'cancelled').map((b) => b.id)).toEqual(
      ['4'],
    );
  });
});

describe('getStatusToneClass', () => {
  it('maps each tone to its classes', () => {
    expect(getStatusToneClass('confirmed')).toBe(
      'bg-success/12 text-success-foreground',
    );
    expect(getStatusToneClass('checked_in')).toBe('bg-ink text-brand');
    expect(getStatusToneClass('pending')).toBe(
      'bg-amber-500/15 text-amber-900',
    );
    expect(getStatusToneClass('warning')).toBe(
      'bg-amber-500/15 text-amber-900',
    );
    expect(getStatusToneClass('destructive')).toBe(
      'bg-destructive/10 text-destructive',
    );
    expect(getStatusToneClass('neutral')).toBe('bg-secondary text-foreground');
  });
});
