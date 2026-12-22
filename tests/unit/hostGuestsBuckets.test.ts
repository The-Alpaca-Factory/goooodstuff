import { describe, expect, it } from 'vitest';
import {
  classifyBookingBucket,
  collectSessionDates,
  computeGuestSummaryStats,
  countBookingsByDate,
  countSessionAffectedBookings,
  countStatusBuckets,
  filterBookingsByStatus,
  isBookingOverdue,
  searchGuestBookings,
} from '../../src/utils/hostGuestsBuckets';
import type { HostGuestBooking } from '../../src/services/hostGuestsService';
import type { Booking, Listing, Session } from '../../src/types';
import { makeWorkshop } from './fixtures';

function makeBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'b1',
    ticketCode: 'GS-1234',
    activitySlug: 'pottery-ari',
    activityTitle: 'Pottery in Ari',
    activityImage: '/img.jpg',
    category: 'Craft',
    neighborhood: 'Ari',
    meetingPoint: 'Studio',
    hostName: 'Host',
    date: '2026-12-10',
    time: '10:00',
    durationLabel: '2 hr',
    adults: 2,
    youths: 1,
    unitAdultPrice: 800,
    unitYouthPrice: 400,
    totalPrice: 2000,
    guestName: 'Somchai',
    status: 'upcoming',
    ...overrides,
  } as Booking;
}

function makeLive(
  dbStatus: string,
  overrides: Record<string, unknown> = {},
): HostGuestBooking {
  return {
    ...makeBooking(),
    dbStatus,
    ...overrides,
  } as unknown as HostGuestBooking;
}

function makeListing(overrides: Partial<Listing> = {}): Listing {
  return makeWorkshop({
    slots: { '2026-12-11': ['10:00'] },
    sessions: [],
    maxGroupSize: 8,
    ...overrides,
  });
}

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 's1',
    dateIso: '2026-12-10',
    startTime: '10:00',
    capacity: 5,
    status: 'scheduled',
    ...overrides,
  } as unknown as Session;
}

describe('classifyBookingBucket', () => {
  it('maps live database statuses', () => {
    expect(classifyBookingBucket(makeLive('pending_verification'))).toBe(
      'pending',
    );
    expect(classifyBookingBucket(makeLive('confirmed'))).toBe('confirmed');
    expect(classifyBookingBucket(makeLive('checked_in'))).toBe('checked_in');
    expect(classifyBookingBucket(makeLive('cancelled_refund_pending'))).toBe(
      'refund_pending',
    );
    for (const s of ['rejected', 'refunded', 'cancelled']) {
      expect(classifyBookingBucket(makeLive(s))).toBe('rejected_cancelled');
    }
  });

  it('maps local booking statuses', () => {
    expect(classifyBookingBucket(makeBooking({ status: 'completed' }))).toBe(
      'checked_in',
    );
    expect(classifyBookingBucket(makeBooking({ status: 'cancelled' }))).toBe(
      'rejected_cancelled',
    );
    expect(classifyBookingBucket(makeBooking({ status: 'upcoming' }))).toBe(
      'confirmed',
    );
  });
});

describe('isBookingOverdue', () => {
  it('is true only for bookings flagged as overdue slips', () => {
    expect(isBookingOverdue(makeBooking())).toBe(false);
    expect(isBookingOverdue(makeLive('pending_verification'))).toBe(false);
    expect(
      isBookingOverdue(
        makeLive('pending_verification', { isOverdueSlip: true }),
      ),
    ).toBe(true);
  });
});

describe('collectSessionDates', () => {
  it('merges slot dates, session dates and booking dates, sorted', () => {
    const listing = makeListing({
      sessions: [makeSession({ dateIso: '2026-12-09' })],
    });
    const dates = collectSessionDates(listing, [
      makeBooking({ date: '2026-12-10' }),
      makeBooking({ date: '2026-12-11' }),
    ]);
    expect(dates).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);
  });
});

describe('countBookingsByDate', () => {
  it('counts bookings per date', () => {
    const counts = countBookingsByDate([
      makeBooking({ date: '2026-12-10' }),
      makeBooking({ date: '2026-12-10' }),
      makeBooking({ date: '2026-12-11' }),
    ]);
    expect(counts).toEqual({ '2026-12-10': 2, '2026-12-11': 1 });
  });
});

describe('countSessionAffectedBookings', () => {
  it('counts confirmed and pending bookings of the session only', () => {
    const count = countSessionAffectedBookings(makeSession({ id: 's1' }), [
      makeLive('confirmed', { sessionId: 's1' }),
      makeLive('pending_verification', { sessionId: 's1' }),
      makeLive('cancelled', { sessionId: 's1' }),
      makeLive('confirmed', { sessionId: 's2' }),
    ]);
    expect(count).toBe(2);
  });
});

describe('computeGuestSummaryStats', () => {
  it('sums seats and revenue, skipping cancelled and refund pending', () => {
    const stats = computeGuestSummaryStats(
      [
        makeLive('confirmed'),
        makeLive('checked_in'),
        makeLive('pending_verification', { isOverdueSlip: true }),
        makeLive('cancelled_refund_pending'),
        makeLive('rejected'),
      ],
      makeListing(),
      'all',
    );
    expect(stats.bookedSeats).toBe(9);
    expect(stats.revenue).toBe(6000);
    expect(stats.checkedInBookings).toBe(1);
    expect(stats.pendingCount).toBe(1);
    expect(stats.overdueCount).toBe(1);
    expect(stats.refundPendingCount).toBe(1);
    expect(stats.capacityForScope).toBe(8);
  });

  it('uses session capacity of non-cancelled sessions in scope', () => {
    const listing = makeListing({
      sessions: [
        makeSession({ id: 'a', dateIso: '2026-12-10', capacity: 5 }),
        makeSession({ id: 'b', dateIso: '2026-12-11', capacity: 7 }),
        makeSession({
          id: 'c',
          dateIso: '2026-12-10',
          capacity: 9,
          status: 'cancelled',
        }),
      ],
    });
    expect(computeGuestSummaryStats([], listing, 'all').capacityForScope).toBe(
      12,
    );
    expect(
      computeGuestSummaryStats([], listing, '2026-12-10').capacityForScope,
    ).toBe(5);
    expect(
      computeGuestSummaryStats([], listing, '2026-12-20').capacityForScope,
    ).toBe(8);
  });
});

describe('searchGuestBookings', () => {
  const bookings = [
    makeBooking({ id: 'a', guestName: 'Somchai', ticketCode: 'GS-1' }),
    makeBooking({ id: 'b', guestName: 'Malee', ticketCode: 'GS-2' }),
  ];

  it('returns everything for a blank query', () => {
    expect(searchGuestBookings(bookings, '   ')).toBe(bookings);
  });

  it('matches name and ticket code case-insensitively', () => {
    expect(searchGuestBookings(bookings, 'MALEE').map((b) => b.id)).toEqual([
      'b',
    ]);
    expect(searchGuestBookings(bookings, 'gs-1').map((b) => b.id)).toEqual([
      'a',
    ]);
  });
});

describe('countStatusBuckets and filterBookingsByStatus', () => {
  const bookings = [
    makeLive('pending_verification', { id: 'p1', isOverdueSlip: true }),
    makeLive('pending_verification', { id: 'p2' }),
    makeLive('confirmed', { id: 'c1' }),
    makeLive('checked_in', { id: 'k1' }),
    makeLive('cancelled_refund_pending', { id: 'r1' }),
    makeLive('rejected', { id: 'x1' }),
  ];

  it('counts each bucket and overdue pending', () => {
    expect(countStatusBuckets(bookings)).toEqual({
      all: 6,
      pending: 2,
      overduePending: 1,
      confirmed: 1,
      checked_in: 1,
      refund_pending: 1,
      rejected_cancelled: 1,
    });
  });

  it('filters by bucket and keeps all for the all filter', () => {
    expect(filterBookingsByStatus(bookings, 'all')).toBe(bookings);
    expect(
      filterBookingsByStatus(bookings, 'pending').map((b) => b.id),
    ).toEqual(['p1', 'p2']);
  });
});
