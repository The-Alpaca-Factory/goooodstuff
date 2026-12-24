import { describe, expect, it, vi } from 'vitest';
import type { DbClient } from '../../src/lib/supabase';
import { hostMarkBookingRefunded } from '../../src/services/cancellationService';
import {
  approveHostBooking,
  rejectHostBooking,
} from '../../src/services/hostGuestsService';
import {
  fetchMyListingBySlug,
  fetchMyStudioListings,
  toggleListingStatus,
} from '../../src/services/hostListingsService';
import { createPaidBooking } from '../../src/services/bookingsService';
import {
  fetchListingReviews,
  getReviewEligibility,
} from '../../src/services/reviewsService';

type Outcome = { data: unknown; error: { message: string } | null };

const ok = (data: unknown): Outcome => ({ data, error: null });
const fail = (message: string): Outcome => ({ data: null, error: { message } });

// Each from() or rpc() call takes the next outcome, in call order.
function seqClient(outcomes: Outcome[], userId: string | null = 'u1') {
  const queue = [...outcomes];
  const next = () => {
    const outcome = queue.shift() ?? ok(null);
    const proxy: unknown = new Proxy(
      {},
      {
        get(_t, prop) {
          if (prop === 'then') {
            return (resolve: (v: Outcome) => unknown) => resolve(outcome);
          }
          return () => proxy;
        },
      },
    );
    return proxy;
  };
  return {
    rpc: vi.fn(next),
    from: vi.fn(next),
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: userId ? { user: { id: userId } } : null },
        error: null,
      }),
    },
  } as unknown as DbClient;
}

const BOOKING = {
  id: 'b1',
  ticket_code: 'T-1',
  guest_user_id: 'g1',
  guest_name: 'Nok',
  guest_contact: 'nok@example.com',
  adults: 1,
  youths: 0,
  total: 500,
  status: 'confirmed',
  rejection_reason: null,
};
const noNotifier = { notifier: null };
const STUDIO = { id: 's1', owner_id: 'u1', name: 'Studio' };
const LISTING = {
  id: 'l1',
  studio_id: 's1',
  slug: 'pottery',
  title: 'Pottery',
  neighborhood: 'Ari',
};

describe('hostMarkBookingRefunded results', () => {
  it('returns the row, the error or the fallback', async () => {
    expect(
      await hostMarkBookingRefunded('b1', noNotifier, seqClient([ok(BOOKING)])),
    ).toEqual({
      booking: BOOKING,
      error: null,
      notificationDispatched: false,
      notificationError: null,
    });
    expect(
      await hostMarkBookingRefunded('b1', noNotifier, seqClient([fail('x')])),
    ).toMatchObject({ booking: null, error: 'x' });
    expect(
      await hostMarkBookingRefunded('b1', noNotifier, seqClient([ok(null)])),
    ).toMatchObject({
      booking: null,
      error: 'Unable to mark booking as refunded. Please try again.',
    });
  });
});

describe('approve and reject results', () => {
  it('approveHostBooking returns the row, the error or the fallback', async () => {
    expect(
      await approveHostBooking('b1', noNotifier, seqClient([ok(BOOKING)])),
    ).toEqual({ booking: BOOKING, error: null, notification: null });
    expect(
      await approveHostBooking('b1', noNotifier, seqClient([fail('x')])),
    ).toEqual({ booking: null, error: 'x', notification: null });
    expect(
      await approveHostBooking('b1', noNotifier, seqClient([ok(null)])),
    ).toEqual({
      booking: null,
      error: 'Unable to approve booking. Please try again.',
      notification: null,
    });
  });
  it('rejectHostBooking returns the row, the error, the fallback or the reason error', async () => {
    expect(
      await rejectHostBooking('b1', 'no', noNotifier, seqClient([ok(BOOKING)])),
    ).toEqual({ booking: BOOKING, error: null, notification: null });
    expect(
      await rejectHostBooking('b1', 'no', noNotifier, seqClient([fail('x')])),
    ).toEqual({ booking: null, error: 'x', notification: null });
    expect(
      await rejectHostBooking('b1', 'no', noNotifier, seqClient([ok(null)])),
    ).toEqual({
      booking: null,
      error: 'Unable to reject booking. Please try again.',
      notification: null,
    });
    expect(
      await rejectHostBooking('b1', ' ', noNotifier, seqClient([])),
    ).toEqual({
      booking: null,
      error: 'Please enter a rejection reason before rejecting this slip.',
      notification: null,
    });
  });
});

describe('createPaidBooking results', () => {
  const params = {
    sessionId: 's1',
    adults: 1,
    youths: 0,
    guestName: 'A',
    guestContact: '081',
    transferSlipPath: 'p',
  };
  it('returns the row, the error or the fallback', async () => {
    const opts = (c: DbClient) => ({ client: c, notifier: null });
    expect(
      await createPaidBooking(params, opts(seqClient([ok(BOOKING)]))),
    ).toEqual({
      booking: BOOKING,
      error: null,
      notificationDispatched: false,
      notificationError: null,
    });
    expect(
      await createPaidBooking(params, opts(seqClient([fail('x')]))),
    ).toMatchObject({ booking: null, error: 'x' });
    expect(
      await createPaidBooking(params, opts(seqClient([ok(null)]))),
    ).toMatchObject({
      booking: null,
      error: 'Unable to submit your booking right now. Please try again.',
    });
  });
});

describe('host listing fetch results', () => {
  it('fetchMyStudioListings maps listings for the signed-in host', async () => {
    const res = await fetchMyStudioListings({
      client: seqClient([ok(STUDIO), ok([]), ok([LISTING])]),
    });
    expect(res.error).toBeNull();
    expect(res.studio).toMatchObject({ id: 's1' });
    expect(res.listings.map((l) => l.id)).toEqual(['l1']);
  });
  it('fetchMyStudioListings handles empty, signed-out and errors', async () => {
    expect(
      await fetchMyStudioListings({
        client: seqClient([ok(STUDIO), ok([]), ok(null)]),
      }),
    ).toMatchObject({ listings: [], error: null });
    expect(
      await fetchMyStudioListings({ client: seqClient([], null) }),
    ).toEqual({ studio: null, listings: [], error: null });
    expect(
      await fetchMyStudioListings({ client: seqClient([ok(null)]) }),
    ).toEqual({ studio: null, listings: [], error: null });
    expect(
      await fetchMyStudioListings({ client: seqClient([fail('s')]) }),
    ).toEqual({ studio: null, listings: [], error: 's' });
    expect(
      await fetchMyStudioListings({
        client: seqClient([ok(STUDIO), ok([]), fail('l')]),
      }),
    ).toMatchObject({ listings: [], error: 'l' });
  });
  it('fetchMyListingBySlug maps the listing, or returns null and errors', async () => {
    const found = await fetchMyListingBySlug('pottery', {
      client: seqClient([ok(STUDIO), ok([]), ok(LISTING)]),
    });
    expect(found.error).toBeNull();
    expect(found.listing?.id).toBe('l1');
    expect(
      await fetchMyListingBySlug('pottery', {
        client: seqClient([ok(STUDIO), ok([]), ok(null)]),
      }),
    ).toMatchObject({ listing: null, error: null });
    expect(
      await fetchMyListingBySlug('pottery', {
        client: seqClient([ok(STUDIO), ok([]), fail('l')]),
      }),
    ).toMatchObject({ listing: null, error: 'l' });
    expect(await fetchMyListingBySlug(' ', { client: seqClient([]) })).toEqual({
      studio: null,
      listing: null,
      error: null,
    });
  });
  it('fetchListingById (via toggleListingStatus) maps, or reports not found and errors', async () => {
    const mapped = await toggleListingStatus('l1', 'published', {
      client: seqClient([ok({ id: 'l1' }), ok(LISTING)]),
    });
    expect(mapped.error).toBeNull();
    expect(mapped.listing?.id).toBe('l1');
    expect(
      await toggleListingStatus('l1', 'published', {
        client: seqClient([ok({ id: 'l1' }), ok(null)]),
      }),
    ).toEqual({ listing: null, error: 'Listing not found.' });
    const failed = await toggleListingStatus('l1', 'published', {
      client: seqClient([ok({ id: 'l1' }), fail('boom')]),
    });
    expect(failed.listing).toBeNull();
    expect(failed.error).toContain('boom');
  });
});

describe('review service results', () => {
  const row = {
    id: 'r1',
    listing_id: 'l1',
    booking_id: 'b1',
    user_id: 'u1',
    reviewer_name: 'Nok Dee',
    rating: 5,
    comment: 'Great',
    created_at: '2026-01-01T00:00:00Z',
  };
  it('fetchListingReviews maps rows and handles null, blank and errors', async () => {
    const res = await fetchListingReviews('l1', seqClient([ok([row])]));
    expect(res.error).toBeNull();
    expect(res.reviews[0]).toMatchObject({ id: 'r1', initials: 'ND' });
    expect(await fetchListingReviews('l1', seqClient([ok(null)]))).toEqual({
      reviews: [],
      error: null,
    });
    expect(await fetchListingReviews(' ', seqClient([]))).toEqual({
      reviews: [],
      error: null,
    });
    expect(await fetchListingReviews('l1', seqClient([fail('x')]))).toEqual({
      reviews: [],
      error: 'x',
    });
  });
  it('getReviewEligibility covers each outcome', async () => {
    const past = {
      id: 'b1',
      status: 'checked_in',
      checked_in_at: null,
      created_at: '2026-01-01T00:00:00Z',
      session: {
        starts_at: '2019-12-31T22:00:00Z',
        ends_at: '2020-01-01T00:00:00Z',
        status: 'open',
      },
    };
    const eligible = await getReviewEligibility(
      'l1',
      seqClient([ok(null), ok([past])]),
    );
    expect(eligible).toEqual({
      eligibility: expect.objectContaining({
        canSubmit: true,
        hasReviewed: false,
        eligibleBookingId: 'b1',
      }),
      error: null,
    });
    const reviewed = await getReviewEligibility(
      'l1',
      seqClient([ok({ id: 'r1' }), ok([past])]),
    );
    expect(reviewed.eligibility).toMatchObject({
      canSubmit: false,
      hasReviewed: true,
      existingReviewId: 'r1',
    });
    const none = await getReviewEligibility(
      'l1',
      seqClient([ok(null), ok(null)]),
    );
    expect(none.eligibility.canSubmit).toBe(false);
    expect(none.error).toBeNull();
    const failed = await getReviewEligibility(
      'l1',
      seqClient([ok(null), fail('bad')]),
    );
    expect(failed.error).toBe('bad');
    expect(failed.eligibility.canSubmit).toBe(false);
    const out = await getReviewEligibility('l1', seqClient([], null));
    expect(out.eligibility.reason).toBe('not_signed_in');
  });
});
