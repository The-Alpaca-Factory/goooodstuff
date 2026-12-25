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

  it.each([
    ['slip_uploaded', 'guest', 'pending_verification'],
    ['guest_cancelled', 'guest', 'cancelled'],
    ['booking_approved', 'host', 'confirmed'],
    ['booking_rejected', 'host', 'rejected'],
    ['session_cancelled', 'host', 'cancelled'],
    ['booking_refunded', 'host', 'refunded'],
  ] as const)(
    'skips %s with a 200 when the recipient has no email',
    async (event, user, status) => {
      const info = vi.spyOn(console, 'info').mockImplementation(() => {});
      const ctx = makeContext({
        userId: user,
        userTables: { bookings: [{ ...booking, status }], ...shared },
        serviceTables: {
          profiles: [
            { id: 'host', email: null, display_name: 'Host' },
            { id: 'guest', email: null },
          ],
        },
        env: { RESEND_API_KEY: 're_x' },
      });
      const res = await call(ctx, event);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        ok: true,
        event,
        provider: 'skipped',
        id: null,
      });
      expect(info).toHaveBeenCalledTimes(1);
      expect(JSON.parse(info.mock.calls[0][0] as string)).toEqual({
        message: 'notification skipped',
        route: 'booking-lifecycle',
        event,
        reason: 'no_recipient_email',
      });
      info.mockRestore();
    },
  );

  it('skips a Walk-in Guest, who has no User and so no email', async () => {
    const ctx = makeContext({
      userId: 'host',
      userTables: {
        bookings: [{ ...booking, guest_user_id: null, status: 'confirmed' }],
        ...shared,
      },
      serviceTables,
    });
    expect(await (await call(ctx, 'booking_approved')).json()).toMatchObject({
      provider: 'skipped',
    });
  });

  it('returns 500, not a skip, when the recipient cannot be read', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ctx = makeContext({
      userId: 'guest',
      userTables: { bookings: [booking], ...shared },
      // No email column, so the read fails
      serviceTables: { profiles: [{ id: 'host', display_name: 'Host' }] },
    });
    expect((await call(ctx, 'slip_uploaded')).status).toBe(500);
    error.mockRestore();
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

describe('Resend delivery (characterization)', () => {
  const sendWith = async (
    env: Record<string, string>,
    fetchImpl: typeof fetch,
  ) => {
    const ctx = makeContext({
      userId: 'guest',
      userTables: { bookings: [booking], ...shared },
      serviceTables,
      env,
      fetchImpl,
    });
    return call(ctx, 'slip_uploaded');
  };

  it('dry-run response has the dry_run id shape and a 200', async () => {
    const res = await call(as('guest'), 'slip_uploaded');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      event: 'slip_uploaded',
      provider: 'dry-run',
      id: expect.stringMatching(/^dry_run_\d+$/),
    });
  });

  it('posts the exact Resend request with the default sender and event tag', async () => {
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ id: 'em_9' })),
    );
    const res = await sendWith(
      { RESEND_API_KEY: 're_x' },
      fetchImpl as unknown as typeof fetch,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      event: 'slip_uploaded',
      provider: 'resend',
      id: 'em_9',
    });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      Authorization: 'Bearer re_x',
      'Content-Type': 'application/json',
    });
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe('Goooodstuff <hello@goooodstuff.th>');
    expect(body.to).toEqual(['host@example.com']);
    expect(body.tags).toEqual([{ name: 'event', value: 'slip_uploaded' }]);
    expect(Object.keys(body).sort()).toEqual(
      ['from', 'html', 'subject', 'tags', 'text', 'to'].sort(),
    );
  });

  it('reads the sender from EMAIL_FROM, not RESEND_FROM_EMAIL', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({})));
    const res = await sendWith(
      {
        RESEND_API_KEY: 're_x',
        EMAIL_FROM: 'A <a@x.com>',
        RESEND_FROM_EMAIL: 'B <b@x.com>',
      },
      fetchImpl as unknown as typeof fetch,
    );
    const body = JSON.parse(
      (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(body.from).toBe('A <a@x.com>');
    expect(await res.json()).toMatchObject({
      provider: 'resend',
      id: expect.stringMatching(/^resend_\d+$/),
    });
  });

  it('does not trim the API key', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({})));
    await sendWith(
      { RESEND_API_KEY: ' re_x ' },
      fetchImpl as unknown as typeof fetch,
    );
    const init = (
      fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    )[1];
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer  re_x ',
    );
  });

  it('returns 502 with the message when Resend answers 200 with a non-JSON body', async () => {
    const res = await sendWith(
      { RESEND_API_KEY: 're_x' },
      (async () => new Response('not json')) as typeof fetch,
    );
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(typeof body.error).toBe('string');
  });

  it('returns 502 with the status message when fetch itself throws', async () => {
    const res = await sendWith({ RESEND_API_KEY: 're_x' }, (async () => {
      throw new Error('network down');
    }) as typeof fetch);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false, error: 'network down' });
  });

  it('logs the Resend error name, route and event without the body', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await sendWith(
      { RESEND_API_KEY: 're_x' },
      (async () =>
        new Response(JSON.stringify({ name: 'validation_error' }), {
          status: 422,
        })) as typeof fetch,
    );
    const logged = error.mock.calls.map((c) => JSON.parse(c[0] as string));
    expect(logged[0]).toMatchObject({
      message: 'resend error',
      route: 'booking-lifecycle',
      event: 'slip_uploaded',
      status: 422,
      resendError: 'validation_error',
    });
    expect(logged[1]).toMatchObject({
      message: 'notification send failed',
      route: 'booking-lifecycle',
      event: 'slip_uploaded',
    });
    error.mockRestore();
  });
});
