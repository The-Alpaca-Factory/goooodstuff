import { describe, expect, it, vi } from 'vitest';
import type { DbClient } from '../../src/lib/supabase';
import {
  guestCancelBooking,
  hostCancelSession,
} from '../../src/services/cancellationService';
import {
  addHostWalkInGuest,
  checkInHostBooking,
  fetchListingBookingsForHost,
} from '../../src/services/hostGuestsService';
import {
  createFreeBooking,
  fetchBookingById,
  fetchMyBookings,
} from '../../src/services/bookingsService';
import { fetchListingReviewsBySlug } from '../../src/services/reviewsService';

type Outcome = { data: unknown; error: { message: string } | null };

function chain(outcome: Outcome) {
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (prop === 'then') {
        return (resolve: (v: Outcome) => unknown) => resolve(outcome);
      }
      return () => proxy;
    },
  };
  const proxy: unknown = new Proxy({}, handler);
  return proxy;
}

function fakeClient(outcome: Outcome, userId: string | null = 'u1') {
  return {
    rpc: vi.fn(() => chain(outcome)),
    from: vi.fn(() => chain(outcome)),
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: userId ? { user: { id: userId } } : null },
        error: null,
      }),
    },
  } as unknown as DbClient;
}

const ok = (data: unknown): Outcome => ({ data, error: null });
const fail = (message: string): Outcome => ({ data: null, error: { message } });

const BOOKING = {
  id: 'b1',
  ticket_code: 'T-1',
  guest_user_id: 'g1',
  guest_name: 'Nok',
  guest_contact: '0812345678',
  adults: 1,
  youths: 0,
  total: 500,
  status: 'confirmed',
  created_at: '2026-01-01T00:00:00Z',
};
const noNotifier = { notifier: null };

describe('guestCancelBooking results', () => {
  it('returns the RPC row as the booking', async () => {
    const res = await guestCancelBooking(
      'b1',
      noNotifier,
      fakeClient(ok(BOOKING)),
    );
    expect(res).toEqual({
      booking: BOOKING,
      error: null,
      notificationDispatched: false,
      notificationError: null,
    });
  });
  it('returns the RPC error message', async () => {
    const res = await guestCancelBooking(
      'b1',
      noNotifier,
      fakeClient(fail('nope')),
    );
    expect(res).toEqual({
      booking: null,
      error: 'nope',
      notificationDispatched: false,
      notificationError: null,
    });
  });
  it('returns the fallback message on empty data', async () => {
    const res = await guestCancelBooking(
      'b1',
      noNotifier,
      fakeClient(ok(null)),
    );
    expect(res.error).toBe('Unable to cancel booking. Please try again.');
    expect(res.booking).toBeNull();
  });
});

describe('hostCancelSession results', () => {
  it('keeps an array of bookings', async () => {
    const res = await hostCancelSession(
      's1',
      'rain',
      noNotifier,
      fakeClient(ok([BOOKING, BOOKING])),
    );
    expect(res.bookings).toEqual([BOOKING, BOOKING]);
    expect(res.error).toBeNull();
  });
  it('wraps a single row into a list', async () => {
    const res = await hostCancelSession(
      's1',
      'rain',
      noNotifier,
      fakeClient(ok(BOOKING)),
    );
    expect(res.bookings).toEqual([BOOKING]);
  });
  it('returns an empty list for null data', async () => {
    const res = await hostCancelSession(
      's1',
      'rain',
      noNotifier,
      fakeClient(ok(null)),
    );
    expect(res.bookings).toEqual([]);
    expect(res.error).toBeNull();
  });
  it('returns the RPC error message', async () => {
    const res = await hostCancelSession(
      's1',
      'rain',
      noNotifier,
      fakeClient(fail('boom')),
    );
    expect(res).toEqual({
      bookings: [],
      error: 'boom',
      notificationsDispatched: 0,
      notificationErrors: [],
    });
  });
});

describe('host guest RPC results', () => {
  it('checkInHostBooking returns the row, the error or the fallback', async () => {
    expect(await checkInHostBooking('b1', fakeClient(ok(BOOKING)))).toEqual({
      booking: BOOKING,
      error: null,
    });
    expect(await checkInHostBooking('b1', fakeClient(fail('x')))).toEqual({
      booking: null,
      error: 'x',
    });
    expect(await checkInHostBooking('b1', fakeClient(ok(null)))).toEqual({
      booking: null,
      error: 'Unable to check in guest.',
    });
  });
  it('addHostWalkInGuest returns the row, the error or the fallback', async () => {
    const params = { sessionId: 's1', guestName: 'A', adults: 1, youths: 0 };
    expect(await addHostWalkInGuest(params, fakeClient(ok(BOOKING)))).toEqual({
      booking: BOOKING,
      error: null,
    });
    expect(await addHostWalkInGuest(params, fakeClient(fail('x')))).toEqual({
      booking: null,
      error: 'x',
    });
    expect(await addHostWalkInGuest(params, fakeClient(ok(null)))).toEqual({
      booking: null,
      error: 'Unable to add walk-in guest.',
    });
  });
  it('fetchListingBookingsForHost maps rows and handles null, blank and errors', async () => {
    const res = await fetchListingBookingsForHost(
      'l1',
      fakeClient(ok([BOOKING])),
    );
    expect(res.error).toBeNull();
    expect(res.bookings.map((b) => b.id)).toEqual(['b1']);
    expect(
      await fetchListingBookingsForHost('l1', fakeClient(ok(null))),
    ).toEqual({ bookings: [], error: null });
    expect(await fetchListingBookingsForHost('  ', fakeClient(ok([])))).toEqual(
      {
        bookings: [],
        error: null,
      },
    );
    expect(
      await fetchListingBookingsForHost('l1', fakeClient(fail('bad'))),
    ).toEqual({ bookings: [], error: 'bad' });
  });
});

describe('booking service results', () => {
  it('createFreeBooking returns the row, the error or the fallback', async () => {
    const params = {
      sessionId: 's1',
      adults: 1,
      youths: 0,
      guestName: 'A',
      guestContact: '081',
    };
    expect(await createFreeBooking(params, fakeClient(ok(BOOKING)))).toEqual({
      booking: BOOKING,
      error: null,
    });
    expect(await createFreeBooking(params, fakeClient(fail('x')))).toEqual({
      booking: null,
      error: 'x',
    });
    expect(await createFreeBooking(params, fakeClient(ok(null)))).toEqual({
      booking: null,
      error: 'Unable to create booking. Please try again.',
    });
  });
  it('fetchBookingById maps a row, and returns null for none, blank or error', async () => {
    const res = await fetchBookingById('b1', fakeClient(ok(BOOKING)));
    expect(res.error).toBeNull();
    expect(res.booking?.id).toBe('b1');
    expect(await fetchBookingById('b1', fakeClient(ok(null)))).toEqual({
      booking: null,
      error: null,
    });
    expect(await fetchBookingById(' ', fakeClient(ok(BOOKING)))).toEqual({
      booking: null,
      error: null,
    });
    expect(await fetchBookingById('b1', fakeClient(fail('x')))).toEqual({
      booking: null,
      error: 'x',
    });
  });
  it('fetchMyBookings maps rows and handles signed-out, null and errors', async () => {
    const res = await fetchMyBookings(fakeClient(ok([BOOKING])));
    expect(res.bookings.map((b) => b.id)).toEqual(['b1']);
    expect(await fetchMyBookings(fakeClient(ok([]), null))).toEqual({
      bookings: [],
      error: null,
    });
    expect(await fetchMyBookings(fakeClient(ok(null)))).toEqual({
      bookings: [],
      error: null,
    });
    expect(await fetchMyBookings(fakeClient(fail('x')))).toEqual({
      bookings: [],
      error: 'x',
    });
  });
});

describe('fetchListingReviewsBySlug results', () => {
  it('maps rows and handles null, blank and errors', async () => {
    const row = {
      id: 'r1',
      listing_id: 'l1',
      booking_id: 'b1',
      user_id: 'u1',
      reviewer_name: 'Nok Dee',
      rating: 4,
      comment: 'Great',
      created_at: '2026-01-01T00:00:00Z',
    };
    const res = await fetchListingReviewsBySlug('a', fakeClient(ok([row])));
    expect(res.error).toBeNull();
    expect(res.reviews[0]).toMatchObject({
      id: 'r1',
      initials: 'ND',
      rating: 4,
      comment: 'Great',
    });
    expect(await fetchListingReviewsBySlug('a', fakeClient(ok(null)))).toEqual({
      reviews: [],
      error: null,
    });
    expect(await fetchListingReviewsBySlug(' ', fakeClient(ok([row])))).toEqual(
      {
        reviews: [],
        error: null,
      },
    );
    expect(await fetchListingReviewsBySlug('a', fakeClient(fail('x')))).toEqual(
      {
        reviews: [],
        error: 'x',
      },
    );
  });
});
