import { describe, expect, it } from 'vitest';
import type { Session } from '../../shared/types';
import { formatDatesTba, formatDayMonth } from '../../shared/utils/format';
import {
  countListingsByStatus,
  filterListingsByStatus,
  getCancellationChipLabel,
  getListingCardSlot,
  getListingTotalCapacity,
  getLiveGuestMetrics,
  isListingPast,
} from '../../src/utils/hostDashboardMetrics';
import { makeWorkshop } from './fixtures';

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 's1',
    listingId: 'l1',
    startsAt: '2026-08-20T11:00:00.000Z',
    endsAt: '2026-08-20T13:00:00.000Z',
    dateIso: '2026-08-20',
    startTime: '18:00',
    endTime: '20:00',
    capacity: 8,
    bookedSeats: 0,
    remainingSeats: 8,
    status: 'open',
    ...overrides,
  };
}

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
    expect(
      getCancellationChipLabel(
        makeWorkshop({ cancellationPolicyCode: 'reschedule_48h' }),
      ),
    ).toBe('Reschedule ≥48h');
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
    expect(
      filterListingsByStatus(listings, 'drafts').map((l) => l.slug),
    ).toEqual(['b']);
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

describe('getListingTotalCapacity', () => {
  it('sums capacity across non-cancelled sessions', () => {
    const listing = makeWorkshop({
      maxGroupSize: 10,
      sessions: [
        makeSession({ id: 's1', capacity: 6, status: 'open' }),
        makeSession({ id: 's2', capacity: 8, status: 'full' }),
        makeSession({ id: 's3', capacity: 12, status: 'cancelled' }),
      ],
    });
    expect(getListingTotalCapacity(listing)).toBe(14);
  });

  it('falls back to maxGroupSize when there are no active sessions', () => {
    expect(
      getListingTotalCapacity(
        makeWorkshop({ maxGroupSize: 12, sessions: undefined }),
      ),
    ).toBe(12);
    expect(
      getListingTotalCapacity(makeWorkshop({ maxGroupSize: 12, sessions: [] })),
    ).toBe(12);
    expect(
      getListingTotalCapacity(
        makeWorkshop({
          maxGroupSize: 12,
          sessions: [makeSession({ capacity: 6, status: 'cancelled' })],
        }),
      ),
    ).toBe(12);
  });

  it('clamps non-positive maxGroupSize fallback to zero', () => {
    expect(
      getListingTotalCapacity(makeWorkshop({ maxGroupSize: -4, sessions: [] })),
    ).toBe(0);
  });
});

describe('isListingPast', () => {
  const now = Date.parse('2026-08-21T00:00:00.000Z');

  it('returns false for draft listings even when all sessions are in the past', () => {
    const draft = makeWorkshop({
      status: 'paused',
      sessions: [
        makeSession({
          startsAt: '2026-08-19T10:00:00.000Z',
          endsAt: '2026-08-19T12:00:00.000Z',
        }),
      ],
    });
    expect(isListingPast(draft, now)).toBe(false);
  });

  it('returns false when there are no sessions or only cancelled sessions', () => {
    expect(isListingPast(makeWorkshop({ sessions: undefined }), now)).toBe(
      false,
    );
    expect(isListingPast(makeWorkshop({ sessions: [] }), now)).toBe(false);
    expect(
      isListingPast(
        makeWorkshop({
          sessions: [
            makeSession({
              endsAt: '2026-08-19T12:00:00.000Z',
              status: 'cancelled',
            }),
          ],
        }),
        now,
      ),
    ).toBe(false);
  });

  it('returns true when all active sessions ended before now, ignoring cancelled future ones', () => {
    const listing = makeWorkshop({
      status: 'published',
      sessions: [
        makeSession({
          id: 's1',
          endsAt: '2026-08-18T12:00:00.000Z',
          status: 'full',
        }),
        makeSession({
          id: 's2',
          endsAt: '2026-08-20T13:00:00.000Z',
          status: 'open',
        }),
        makeSession({
          id: 's3',
          startsAt: '2026-08-25T10:00:00.000Z',
          endsAt: '2026-08-25T12:00:00.000Z',
          status: 'cancelled',
        }),
      ],
    });
    expect(isListingPast(listing, now)).toBe(true);
  });

  it('returns false when at least one active session is upcoming', () => {
    const listing = makeWorkshop({
      status: 'published',
      sessions: [
        makeSession({
          id: 's1',
          endsAt: '2026-08-19T12:00:00.000Z',
        }),
        makeSession({
          id: 's2',
          startsAt: '2026-08-22T10:00:00.000Z',
          endsAt: '2026-08-22T12:00:00.000Z',
        }),
      ],
    });
    expect(isListingPast(listing, now)).toBe(false);
  });

  it('falls back to startsAt when endsAt is empty and rejects invalid dates', () => {
    expect(
      isListingPast(
        makeWorkshop({
          sessions: [
            makeSession({
              startsAt: '2026-08-19T10:00:00.000Z',
              endsAt: '',
            }),
          ],
        }),
        now,
      ),
    ).toBe(true);

    expect(
      isListingPast(
        makeWorkshop({
          sessions: [
            makeSession({
              startsAt: 'not-a-date',
              endsAt: '',
            }),
          ],
        }),
        now,
      ),
    ).toBe(false);
  });
});

describe('getListingCardSlot', () => {
  it('prefers nextSlot when present', () => {
    const listing = makeWorkshop({
      nextSlot: { dateIso: '2026-08-20', time: '18:00' },
      sessions: [
        makeSession({
          startsAt: '2026-08-22T07:00:00.000Z',
          dateIso: '2026-08-22',
          startTime: '14:00',
        }),
      ],
    });
    expect(getListingCardSlot(listing)).toEqual({
      dateIso: '2026-08-20',
      time: '18:00',
    });
  });

  it('falls back to the latest non-cancelled session when nextSlot is null', () => {
    const listing = makeWorkshop({
      nextSlot: null,
      sessions: [
        makeSession({
          id: 's1',
          startsAt: '2026-08-18T03:00:00.000Z',
          dateIso: '2026-08-18',
          startTime: '10:00',
          status: 'open',
        }),
        makeSession({
          id: 's2',
          startsAt: '2026-08-22T07:00:00.000Z',
          dateIso: '2026-08-22',
          startTime: '14:00',
          status: 'full',
        }),
        makeSession({
          id: 's3',
          startsAt: '2026-08-28T07:00:00.000Z',
          dateIso: '2026-08-28',
          startTime: '14:00',
          status: 'cancelled',
        }),
      ],
    });
    expect(getListingCardSlot(listing)).toEqual({
      dateIso: '2026-08-22',
      time: '14:00',
    });
  });

  it('returns null when nextSlot is null and there are no active sessions', () => {
    expect(
      getListingCardSlot(makeWorkshop({ nextSlot: null, sessions: [] })),
    ).toBeNull();
    expect(
      getListingCardSlot(
        makeWorkshop({
          nextSlot: null,
          sessions: [makeSession({ status: 'cancelled' })],
        }),
      ),
    ).toBeNull();
  });

  it('formats card slot dates in English and Thai locales with TBA fallback', () => {
    const slot = getListingCardSlot(
      makeWorkshop({
        nextSlot: { dateIso: '2026-08-20', time: '18:00' },
      }),
    );
    expect(slot).not.toBeNull();
    expect(formatDayMonth(slot!.dateIso, 'en')).toBe('Thu 20 Aug');
    expect(formatDayMonth(slot!.dateIso, 'th')).toBe('พฤ. 20 ส.ค.');

    const emptySlot = getListingCardSlot(
      makeWorkshop({ nextSlot: null, sessions: [] }),
    );
    expect(emptySlot).toBeNull();
    expect(formatDatesTba('en')).toBe('Dates TBA');
    expect(formatDatesTba('th')).toBe('รอกำหนดวัน');
  });
});
