import { describe, expect, it } from 'vitest';
import type { DbClient } from '../../src/lib/supabase';
import { getReviewEligibility } from '../../src/services/reviewsService';

const HOUR = 3_600_000;

function booking(
  id: string,
  status: 'confirmed' | 'checked_in',
  startsIn: number,
  sessionStatus = 'open',
) {
  const start = Date.now() + startsIn * HOUR;
  return {
    id,
    status,
    checked_in_at: null,
    created_at: '2026-01-01T00:00:00Z',
    session: {
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + 2 * HOUR).toISOString(),
      status: sessionStatus,
    },
  };
}

// The first read is the Guest's own Review, the second the Bookings
function client(bookings: unknown[]): DbClient {
  const results = [null, bookings];
  return {
    from: () => {
      const outcome = { data: results.shift(), error: null };
      const query: object = new Proxy(
        {},
        {
          get: (_t, prop) =>
            prop === 'then'
              ? (resolve: (v: unknown) => unknown) => resolve(outcome)
              : () => query,
        },
      );
      return query;
    },
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'u1' } } },
        error: null,
      }),
    },
  } as unknown as DbClient;
}

const eligibility = async (...bookings: unknown[]) =>
  (await getReviewEligibility('l1', client(bookings))).eligibility;

describe('getReviewEligibility matches submit_listing_review (#737)', () => {
  it('accepts a Checked In Booking of an ended Session', async () => {
    expect(await eligibility(booking('b1', 'checked_in', -5))).toMatchObject({
      canSubmit: true,
      eligibleBookingId: 'b1',
    });
  });

  it.each([
    [
      'a Confirmed Booking of an ended Session',
      'confirmed',
      -5,
      'open',
      'not_checked_in',
    ],
    [
      'a Confirmed Booking of a running Session',
      'confirmed',
      -1,
      'open',
      'not_eligible',
    ],
    [
      'a Confirmed Booking of an ended, Cancelled Session',
      'confirmed',
      -5,
      'cancelled',
      'not_eligible',
    ],
    [
      'a Checked In Booking before the start',
      'checked_in',
      1,
      'open',
      'session_not_ended',
    ],
    [
      'a Checked In Booking of a running Session',
      'checked_in',
      -1,
      'open',
      'session_not_ended',
    ],
    [
      'a Checked In Booking of a Cancelled Session',
      'checked_in',
      -5,
      'cancelled',
      'session_cancelled',
    ],
  ] as const)(
    'refuses %s',
    async (_name, status, startsIn, session, reason) => {
      expect(
        await eligibility(booking('b1', status, startsIn, session)),
      ).toMatchObject({ canSubmit: false, reason });
    },
  );

  it('names the running Session before a missed check-in', async () => {
    expect(
      await eligibility(
        booking('running', 'checked_in', -1),
        booking('missed', 'confirmed', -5),
      ),
    ).toMatchObject({ canSubmit: false, reason: 'session_not_ended' });
  });

  it('takes the Booking that meets the rule when another does not', async () => {
    expect(
      await eligibility(
        booking('missed', 'confirmed', -5),
        booking('cancelled', 'checked_in', -5, 'cancelled'),
        booking('attended', 'checked_in', -5),
      ),
    ).toMatchObject({ canSubmit: true, eligibleBookingId: 'attended' });
  });
});
