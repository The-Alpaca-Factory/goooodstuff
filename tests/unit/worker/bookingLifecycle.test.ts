import { describe, expect, it, vi } from 'vitest';
import { handleBookingLifecycle } from '../../../worker/routes/bookingLifecycle';
import { makeContext, postJson } from './fakes';

const booking = {
  id: 'b1',
  ticket_code: 'GS-1',
  guest_user_id: 'guest',
  guest_name: 'Guest',
  adults: 1,
  youths: 0,
  total: 500,
  studio_id: 's1',
  listing_id: 'l1',
  session_id: 'x1',
  status: 'pending_verification',
  rejection_reason: null,
  overdue_reminder_sent_at: null,
};
const shared = {
  studios: [{ id: 's1', name: 'Studio', owner_id: 'host' }],
  listings: [{ id: 'l1', title: 'Class', slug: 'class' }],
  sessions: [{ id: 'x1', starts_at: '2026-12-20T03:00:00Z' }],
};
const serviceTables = {
  profiles: [
    { id: 'host', email: 'host@example.com', display_name: 'Host' },
    { id: 'guest', email: 'guest@example.com' },
  ],
};

// RLS gives each caller only the rows they may read
function as(
  userId: string,
  extra: Record<string, unknown>[] = [],
  visible = true,
) {
  return makeContext({
    userId,
    userTables: {
      bookings: visible ? [booking] : [],
      profiles: extra,
      ...shared,
    },
    serviceTables,
  });
}

const call = (ctx: ReturnType<typeof as>, event: string) =>
  handleBookingLifecycle(postJson({ event, bookingId: 'b1' }), ctx);

describe('POST /api/notify/booking-lifecycle', () => {
  it('rejects bad input with 400', async () => {
    const ctx = as('guest');
    expect(
      (
        await handleBookingLifecycle(
          postJson({ event: 'x', bookingId: 'b1' }),
          ctx,
        )
      ).status,
    ).toBe(400);
    expect(
      (await handleBookingLifecycle(postJson({ event: 'slip_uploaded' }), ctx))
        .status,
    ).toBe(400);
  });

  it('lets the booking guest send slip_uploaded and dry-runs to the host', async () => {
    const res = await call(as('guest'), 'slip_uploaded');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, provider: 'dry-run' });
  });

  it("returns 403 for another user's booking (hidden by RLS)", async () => {
    expect(
      (await call(as('stranger', [], false), 'slip_uploaded')).status,
    ).toBe(403);
  });

  it('returns 403 when a guest sends a host-triggered event', async () => {
    expect((await call(as('guest'), 'booking_approved')).status).toBe(403);
  });

  it('returns 403 when the host sends a guest-triggered event', async () => {
    expect((await call(as('host'), 'slip_uploaded')).status).toBe(403);
  });

  it('lets the studio owner send booking_approved', async () => {
    const res = await call(as('host'), 'booking_approved');
    expect(res.status).toBe(200);
  });

  it('lets an admin send booking_rejected', async () => {
    const ctx = as('admin', [{ id: 'admin', is_admin: true }]);
    expect((await call(ctx, 'booking_rejected')).status).toBe(200);
  });

  it('never lets a user send slip_overdue, even the owner', async () => {
    expect((await call(as('host'), 'slip_overdue')).status).toBe(403);
  });

  it('skips slip_uploaded when the booking is no longer pending', async () => {
    const ctx = makeContext({
      userId: 'guest',
      userTables: {
        bookings: [{ ...booking, status: 'confirmed' }],
        ...shared,
      },
      serviceTables,
    });
    expect(await (await call(ctx, 'slip_uploaded')).json()).toMatchObject({
      skipped: expect.any(String),
    });
  });

  it('returns 500 when the service role key is not configured', async () => {
    const ctx = makeContext({
      userId: 'guest',
      userTables: { bookings: [booking], ...shared },
      serviceTables: null,
    });
    expect((await call(ctx, 'slip_uploaded')).status).toBe(500);
  });

  it('sends through Resend when the key is set', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: 'em_9' })),
    ) as unknown as typeof fetch;
    const ctx = makeContext({
      userId: 'guest',
      userTables: { bookings: [booking], ...shared },
      serviceTables,
      env: { RESEND_API_KEY: 're_x' },
      fetchImpl,
    });
    expect(await (await call(ctx, 'slip_uploaded')).json()).toMatchObject({
      provider: 'resend',
      id: 'em_9',
    });
  });
});
