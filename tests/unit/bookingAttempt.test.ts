import { describe, expect, it, vi } from 'vitest';
import {
  recoverPaidBooking,
  runBookingAttempt,
  type AttemptState,
} from '../../src/utils/bookingAttempt';
import type { DbBookingRow } from '../../src/services/bookingsService';

const key = {
  sessionId: 's1',
  adults: 2,
  youths: 0,
  paymentMethod: 'free' as const,
};
const row = { id: 'b1' } as DbBookingRow;

function deps(found: DbBookingRow | null = null, failures = { n: 0 }) {
  return {
    findExisting: vi.fn(async () => ({ booking: found, error: null })),
    networkFailureCount: () => failures.n,
    failures,
  };
}

describe('runBookingAttempt', () => {
  it('creates once and clears the attempt on success', async () => {
    const state: AttemptState = { current: null };
    const d = deps();
    const create = vi.fn(async () => ({ booking: row, error: null }));
    const out = await runBookingAttempt(state, key, 'u1', create, d);
    expect(out).toMatchObject({ kind: 'created', lostConnection: false });
    expect(state.current).toBeNull();
    expect(d.findExisting).not.toHaveBeenCalled();
  });

  it('keeps the attempt when the answer is lost, then finds the Booking on retry and does not book again', async () => {
    const state: AttemptState = { current: null };
    const d = deps(row);
    const lost = vi.fn(async () => {
      d.failures.n += 1;
      return { booking: null, error: 'Failed to fetch' };
    });
    const first = await runBookingAttempt(state, key, 'u1', lost, d);
    expect(first).toMatchObject({ kind: 'created', lostConnection: true });
    expect(state.current).not.toBeNull();

    const create = vi.fn(async () => ({ booking: row, error: null }));
    const second = await runBookingAttempt(state, key, 'u1', create, d);
    expect(second).toEqual({ kind: 'existing', booking: row });
    expect(create).not.toHaveBeenCalled();
    expect(state.current).toBeNull();
  });

  it('books on retry when no Booking exists', async () => {
    const state: AttemptState = { current: null };
    const d = deps(null);
    await runBookingAttempt(
      state,
      key,
      'u1',
      async () => {
        d.failures.n += 1;
        return { booking: null, error: 'Failed to fetch' };
      },
      d,
    );
    const create = vi.fn(async () => ({ booking: row, error: null }));
    const out = await runBookingAttempt(state, key, 'u1', create, d);
    expect(create).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ kind: 'created' });
  });

  it('drops the attempt on a server error', async () => {
    const state: AttemptState = { current: null };
    const d = deps();
    await runBookingAttempt(
      state,
      key,
      'u1',
      async () => ({ booking: null, error: 'Session is full' }),
      d,
    );
    expect(state.current).toBeNull();
  });

  it('ignores an old attempt when the Seats changed', async () => {
    const state: AttemptState = { current: null };
    const d = deps(row);
    d.failures.n = 0;
    await runBookingAttempt(
      state,
      key,
      'u1',
      async () => {
        d.failures.n += 1;
        return { booking: null, error: 'Failed to fetch' };
      },
      d,
    );
    const create = vi.fn(async () => ({ booking: row, error: null }));
    await runBookingAttempt(state, { ...key, adults: 3 }, 'u1', create, d);
    expect(d.findExisting).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('reports a failed look-up instead of booking blind', async () => {
    const state: AttemptState = {
      current: { ...key, startedAt: new Date().toISOString() },
    };
    const create = vi.fn(async () => ({ booking: row, error: null }));
    const out = await runBookingAttempt(state, key, 'u1', create, {
      findExisting: async () => ({ booking: null, error: 'offline' }),
      networkFailureCount: () => 0,
    });
    expect(out).toEqual({ kind: 'check_failed', error: 'offline' });
    expect(create).not.toHaveBeenCalled();
  });

  it('does not call an error lost connection when only another request failed', async () => {
    const state: AttemptState = { current: null };
    const d = deps();
    const out = await runBookingAttempt(
      state,
      key,
      'u1',
      async () => {
        d.failures.n += 1; // an unrelated request failed meanwhile
        return { booking: null, error: 'Session is full' };
      },
      d,
    );
    expect(out).toMatchObject({ kind: 'created', lostConnection: false });
    expect(state.current).toBeNull();
  });
});

describe('recoverPaidBooking', () => {
  it('asks for the Slip Check of a recovered Booking and reports the result', async () => {
    const ask = vi.fn(async () => true);
    const out = await recoverPaidBooking(row, ask);
    expect(ask).toHaveBeenCalledWith('b1');
    expect(out).toEqual({
      booking: row,
      error: null,
      failedAt: null,
      slipCheckQueued: true,
    });
  });

  it('reports no check when none could be queued', async () => {
    const out = await recoverPaidBooking(row, async () => false);
    expect(out.slipCheckQueued).toBe(false);
  });

  it.each([
    ['another payment method', { paymentMethod: 'promptpay' as const }],
    ['other packages', { selectedOptions: [{ id: 'a', quantity: 2 }] }],
  ])('does not reuse a lost attempt for %s', async (_, change) => {
    const state: AttemptState = { current: null };
    const d = deps(row);
    const lost = async () => {
      d.failures.n += 1;
      return { booking: null, error: 'Failed to fetch' };
    };
    await runBookingAttempt(state, key, 'u1', lost, d);
    await runBookingAttempt(state, { ...key, ...change }, 'u1', lost, d);
    expect(d.findExisting).not.toHaveBeenCalled();
  });
});
