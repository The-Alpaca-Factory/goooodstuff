import { describe, expect, it, vi } from 'vitest';
import {
  handleBookingLifecycle,
  parseBookingLifecyclePayload,
  type BookingLifecycleEvent,
} from '../../../worker/routes/bookingLifecycle';
import { makeContext } from './fakes';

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
  sessions: [
    { id: 'x1', starts_at: '2026-12-20T03:00:00Z', cancel_reason: 'Rain' },
  ],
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
  status = 'pending_verification',
) {
  return makeContext({
    userId,
    userTables: {
      bookings: visible
        ? [
            {
              ...booking,
              status,
              rejection_reason: 'Blurry slip',
            },
          ]
        : [],
      profiles: extra,
      ...shared,
    },
    serviceTables,
  });
}

const call = (ctx: ReturnType<typeof as>, event: BookingLifecycleEvent) =>
  handleBookingLifecycle({ event, bookingId: 'b1' }, ctx);

describe('POST /api/notify/booking-lifecycle', () => {
  it('rejects bad input', () => {
    expect(parseBookingLifecyclePayload({ event: 'x', bookingId: 'b1' })).toBe(
      'Unknown or missing event',
    );
    expect(parseBookingLifecyclePayload({ event: 'slip_uploaded' })).toBe(
      'bookingId is required',
    );
  });

  it('lets the booking guest send slip_uploaded and dry-runs to the host', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const res = await call(as('guest'), 'slip_uploaded');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, provider: 'dry-run' });
    const line = JSON.parse(String(info.mock.calls[0][0]));
    expect(line).toMatchObject({
      message: 'notification dry run',
      event: 'slip_uploaded',
    });
    expect(JSON.stringify(info.mock.calls)).not.toContain('@');
    info.mockRestore();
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
    const res = await call(
      as('host', [], true, 'confirmed'),
      'booking_approved',
    );
    expect(res.status).toBe(200);
  });

  it('lets an admin send booking_rejected', async () => {
    const ctx = as(
      'admin',
      [{ id: 'admin', is_admin: true }],
      true,
      'rejected',
    );
    expect((await call(ctx, 'booking_rejected')).status).toBe(200);
  });

  it('never lets a user send slip_overdue, even the owner', async () => {
    expect((await call(as('host'), 'slip_overdue')).status).toBe(403);
  });

  it.each([
    ['slip_uploaded', 'guest', 'confirmed'],
    ['booking_approved', 'host', 'pending_verification'],
    ['booking_rejected', 'host', 'confirmed'],
    ['guest_cancelled', 'guest', 'confirmed'],
    ['session_cancelled', 'host', 'confirmed'],
    ['booking_refunded', 'host', 'cancelled_refund_pending'],
  ])(
    'returns 409 for %s when the stored status is %s',
    async (event, user, status) => {
      expect((await call(as(user, [], true, status), event)).status).toBe(409);
    },
  );

  it.each([
    ['guest_cancelled', 'guest', 'cancelled_refund_pending'],
    ['guest_cancelled', 'guest', 'cancelled'],
    ['session_cancelled', 'host', 'cancelled'],
    ['booking_refunded', 'host', 'refunded'],
  ])('allows %s when the stored status is %s', async (event, user, status) => {
    expect((await call(as(user, [], true, status), event)).status).toBe(200);
  });

  it('ignores reasons in the request and uses the stored one', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: 'em_1' })),
    );
    const ctx = {
      ...as('host', [], true, 'rejected'),
      env: {
        SUPABASE_URL: 'u',
        SUPABASE_ANON_KEY: 'k',
        RESEND_API_KEY: 're_x',
      },
      fetch: fetchImpl as unknown as typeof fetch,
    };
    const payload = parseBookingLifecyclePayload({
      event: 'booking_rejected',
      bookingId: 'b1',
      rejectionReason: 'Spoofed text',
    });
    if (typeof payload === 'string') throw new Error(payload);
    await handleBookingLifecycle(payload, ctx);
    const sent = JSON.parse(
      (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(sent.text).toContain('Blurry slip');
    expect(sent.text).not.toContain('Spoofed text');
  });

  it('does not return the Resend error body to the client', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = (async () =>
      new Response('rejected host@example.com', {
        status: 422,
      })) as typeof fetch;
    const ctx = {
      ...as('guest'),
      env: {
        SUPABASE_URL: 'u',
        SUPABASE_ANON_KEY: 'k',
        RESEND_API_KEY: 're_x',
      },
      fetch: fetchImpl,
    };
    const res = await call(ctx, 'slip_uploaded');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      ok: false,
      error: 'Resend API error (422)',
    });
    expect(JSON.stringify(error.mock.calls)).not.toContain('@');
    error.mockRestore();
  });

  it('does not echo the recipient in the response', async () => {
    const body = await (await call(as('guest'), 'slip_uploaded')).json();
    expect(JSON.stringify(body)).not.toContain('@');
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
