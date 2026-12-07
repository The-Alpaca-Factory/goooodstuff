import { describe, expect, it } from 'vitest';
import {
  countListingsByStatus,
  filterListingsByStatus,
  getCancellationChipLabel,
  getLiveGuestMetrics,
  getLocalGuestMetrics,
} from '../../src/utils/hostDashboardMetrics';
import { makeBooking, makeWorkshop } from './fixtures';

describe('getCancellationChipLabel', () => {
  it('labels non-refundable by code or by policy text', () => {
    expect(
      getCancellationChipLabel(
        makeWorkshop({ cancellationPolicyCode: 'non_refundable' }),
      ),
    ).toBe('Non-refundable');
    expect(
      getCancellationChipLabel(
        makeWorkshop({ cancellationPolicy: 'Non-Refundable booking' }),
      ),
    ).toBe('Non-refundable');
  });

  it('defaults to 24h free cancel', () => {
    expect(getCancellationChipLabel(makeWorkshop())).toBe('24h free cancel');
  });
});

describe('listing status counts and filters', () => {
  const listings = [
    makeWorkshop({ slug: 'a', status: 'published' }),
    makeWorkshop({ slug: 'b', status: 'paused' }),
    makeWorkshop({ slug: 'c', status: undefined }),
  ];

  it('counts anything not paused as published', () => {
    expect(countListingsByStatus(listings)).toEqual({
      all: 3,
      published: 2,
      paused: 1,
    });
  });

  it('filters by status', () => {
    expect(filterListingsByStatus(listings, 'all')).toHaveLength(3);
    expect(
      filterListingsByStatus(listings, 'published').map((l) => l.slug),
    ).toEqual(['a', 'c']);
    expect(
      filterListingsByStatus(listings, 'paused').map((l) => l.slug),
    ).toEqual(['b']);
  });
});

describe('getLocalGuestMetrics', () => {
  it('skips cancelled bookings and counts checked-in and completed guests', () => {
    const metrics = getLocalGuestMetrics([
      makeBooking({ id: '1', adults: 2, youths: 1 }),
      makeBooking({ id: '2', adults: 1, youths: 0, checkedIn: true }),
      makeBooking({ id: '3', adults: 3, youths: 0, status: 'completed' }),
      makeBooking({ id: '4', adults: 5, youths: 0, status: 'cancelled' }),
    ]);
    expect(metrics).toEqual({
      bookedGuests: 7,
      checkedInGuests: 4,
      pendingSlipsCount: 0,
      overdueSlipsCount: 0,
    });
  });
});

describe('getLiveGuestMetrics', () => {
  it('prefers the live summary', () => {
    expect(
      getLiveGuestMetrics(makeWorkshop(), {
        bookedSeats: 4,
        checkedInSeats: 2,
        pendingSlipsCount: 1,
        overdueSlipsCount: 3,
      }),
    ).toEqual({
      bookedGuests: 4,
      checkedInGuests: 2,
      pendingSlipsCount: 1,
      overdueSlipsCount: 3,
    });
  });

  it('falls back to booked seats from sessions', () => {
    const listing = makeWorkshop({
      sessions: [{ bookedSeats: 2 }, { bookedSeats: 3 }, {}] as never,
    });
    expect(getLiveGuestMetrics(listing, undefined)).toEqual({
      bookedGuests: 5,
      checkedInGuests: 0,
      pendingSlipsCount: 0,
      overdueSlipsCount: 0,
    });
  });
});
