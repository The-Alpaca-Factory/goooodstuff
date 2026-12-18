import { describe, expect, it, vi } from 'vitest';
import { QueryCache, QueryClient } from '@tanstack/react-query';
import { watchBookingStatuses } from '../../src/services/bookingStatusWatcher';
import type { FunnelEvents } from '../../src/services/funnelEvents';

function setup(userId: string | null = 'u1') {
  const cache = new QueryCache();
  const client = new QueryClient({ queryCache: cache });
  const events = {
    bookingMade: vi.fn(),
    bookingSeen: vi.fn(),
    bookingCancelled: vi.fn(),
  } satisfies FunnelEvents;
  const stop = watchBookingStatuses(cache, events, () => userId);
  const write = (key: unknown[], data: unknown) =>
    client.setQueryData(key, data);
  return { events, stop, write };
}

const row = (dbStatus: string, guestUserId: string | null = 'u1') => ({
  id: 'b1',
  dbStatus,
  guestUserId,
});

describe('watchBookingStatuses', () => {
  it('reports a pending then Confirmed Booking of the signed-in Guest once', () => {
    const { events, write } = setup();
    write(['user', 'u1', 'bookings'], [row('pending_verification')]);
    write(['user', 'u1', 'bookings', 'b1'], row('confirmed'));
    const seen = events.bookingSeen.mock.calls.map((c) => c[0]);
    expect(seen).toEqual([
      { id: 'b1', status: 'pending_verification' },
      { id: 'b1', status: 'confirmed' },
    ]);
  });

  it.each([
    ['another user key', ['user', 'u2', 'bookings'], 'u1', [row('confirmed')]],
    [
      'a host key',
      ['user', 'u1', 'host', 'bookingSummaries', 's'],
      'u1',
      [row('confirmed')],
    ],
    ['a null userId', ['user', 'u1', 'bookings'], null, [row('confirmed')]],
    [
      "another guest's row",
      ['user', 'u1', 'bookings', 'b1'],
      'u1',
      row('confirmed', 'u9'),
    ],
  ])('sends nothing for %s', (_n, key, userId, data) => {
    const { events, write } = setup(userId);
    write(key, data);
    expect(events.bookingSeen).not.toHaveBeenCalled();
  });

  it('sends nothing after unsubscribe', () => {
    const { events, stop, write } = setup();
    stop();
    write(['user', 'u1', 'bookings'], [row('confirmed')]);
    expect(events.bookingSeen).not.toHaveBeenCalled();
  });
});
