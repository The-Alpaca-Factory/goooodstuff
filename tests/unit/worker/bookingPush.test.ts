import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendPush = vi.hoisted(() => vi.fn());
vi.mock('../../../worker/push', () => ({
  sendPush,
  isPushEnabled: () => true,
}));
// The pushes go out after the response, once the language is read
const settle = () => new Promise((resolve) => setTimeout(resolve));

import {
  NOTIFICATION_KINDS,
  isNotificationKind,
} from '../../../shared/pwa/notificationKinds';
import { PUSH_KINDS, buildBookingPushes } from '../../../worker/bookingPush';
import {
  BOOKING_LIFECYCLE_EVENTS,
  handleBookingLifecycle,
  type BookingLifecycleEvent,
} from '../../../worker/routes/bookingLifecycle';
import type { Env } from '../../../worker/types';
import { makeContext } from './fakes';

const booking = {
  id: 'b1',
  ticket_code: 'GS-TICKET-9',
  guest_user_id: 'guest',
  guest_name: 'Somchai Secret',
  guest_contact: '0899999999',
  adults: 2,
  youths: 0,
  total: 1234,
  studio_id: 's1',
  listing_id: 'l1',
  session_id: 'x1',
  status: 'pending_verification',
  rejection_reason: 'Blurry hidden reason',
  overdue_reminder_sent_at: null,
  created_at: new Date().toISOString(),
};
const shared = {
  studios: [{ id: 's1', name: 'Studio', owner_id: 'host' }],
  listings: [{ id: 'l1', title: 'Muay Thai Class', slug: 'muay-thai' }],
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

function as(
  userId: string,
  status: string,
  options: {
    total?: number;
    env?: Partial<Env>;
    fetchImpl?: typeof fetch;
    admin?: boolean;
    createdAt?: string;
  } = {},
) {
  return makeContext({
    userId,
    env: options.env,
    fetchImpl: options.fetchImpl,
    userTables: {
      bookings: [
        {
          ...booking,
          status,
          total: options.total ?? 1234,
          ...(options.createdAt ? { created_at: options.createdAt } : {}),
        },
      ],
      profiles: options.admin ? [{ id: userId, is_admin: true }] : [],
      ...shared,
    },
    serviceTables,
  });
}

const call = (ctx: ReturnType<typeof as>, event: BookingLifecycleEvent) =>
  handleBookingLifecycle({ event, bookingId: 'b1' }, ctx);

const rows = {
  booking: { id: 'b1', guest_user_id: 'guest' },
  studio: { owner_id: 'host' },
  listing: { title: 'Muay Thai Class', slug: 'muay-thai' },
  session: { starts_at: '2026-12-20T03:00:00Z' },
};
const WHEN = 'Sun 20 Dec, 10:00';

describe('buildBookingPushes', () => {
  it.each([
    [
      'slip_uploaded',
      'host',
      'Transfer Slip to review',
      '/host/muay-thai/guests',
    ],
    [
      'free_booking_confirmed',
      'host',
      'New booking confirmed',
      '/host/muay-thai/guests',
    ],
    ['guest_cancelled', 'host', 'A Guest cancelled', '/host/muay-thai/guests'],
    ['booking_approved', 'guest', 'Booking confirmed', '/booking/b1/ticket'],
    [
      'booking_rejected',
      'guest',
      'Transfer Slip rejected',
      '/booking/b1/ticket',
    ],
    ['session_cancelled', 'guest', 'Session cancelled', '/booking/b1/ticket'],
    ['booking_refunded', 'guest', 'Refund sent', '/booking/b1/ticket'],
  ] as const)(
    '%s goes to the %s with the right text, path and tag',
    (event, who, title, path) => {
      expect(buildBookingPushes(event, rows)).toEqual([
        {
          userId: who,
          message: {
            title,
            body: `Muay Thai Class · ${WHEN}`,
            kind: expect.any(String),
            path,
            tag: `${event}:b1`,
          },
        },
      ]);
    },
  );

  it('gives every push a stable kind with no IDs', () => {
    const kinds = BOOKING_LIFECYCLE_EVENTS.flatMap((event) =>
      buildBookingPushes(event, rows, 'slip_check').map((p) => p.message.kind),
    );
    expect(kinds.length).toBeGreaterThan(0);
    for (const kind of kinds) expect(kind).toMatch(/^[a-z][a-z_]{0,31}$/);
    expect(NOTIFICATION_KINDS).toEqual(expect.arrayContaining(kinds));
  });

  it('lists every PUSH_KINDS value in the shared kinds', () => {
    for (const kind of Object.values(PUSH_KINDS)) {
      expect(isNotificationKind(kind)).toBe(true);
    }
  });

  it('sends nothing for slip_overdue', () => {
    expect(buildBookingPushes('slip_overdue', rows)).toEqual([]);
  });

  it('tells the Host too when Slip Check confirms, with its own tag', () => {
    const pushes = buildBookingPushes('booking_approved', rows, 'slip_check');
    expect(pushes.map((p) => p.userId)).toEqual(['guest', 'host']);
    expect(pushes[1].message).toMatchObject({
      title: 'New booking confirmed',
      path: '/host/muay-thai/guests',
      tag: 'booking_confirmed_host:b1',
    });
  });

  it('skips the Guest push when the Booking has no signed-in Guest', () => {
    const walkIn = { ...rows, booking: { id: 'b1', guest_user_id: null } };
    expect(buildBookingPushes('booking_approved', walkIn)).toEqual([]);
  });

  it('falls back to the Host dashboard without a Listing slug', () => {
    const [push] = buildBookingPushes('guest_cancelled', {
      ...rows,
      listing: null,
    });
    expect(push.message.path).toBe('/host');
    expect(push.message.body).toBe('your listing · ' + WHEN);
  });

  it('never puts the Guest name, contact, amount, ticket code or reason in a text', () => {
    const full = {
      ...rows,
      booking: {
        ...rows.booking,
        guest_name: 'Somchai Secret',
        guest_contact: '0899999999',
        total: 1234,
        rejection_reason: 'Blurry hidden reason',
      },
    };
    for (const event of BOOKING_LIFECYCLE_EVENTS) {
      for (const source of ['route', 'slip_check'] as const) {
        const text = JSON.stringify(buildBookingPushes(event, full, source));
        for (const secret of [
          'Somchai',
          '0899999999',
          '1234',
          'Blurry',
          'hidden',
        ]) {
          expect(text).not.toContain(secret);
        }
      }
    }
  });
});

describe('push from the lifecycle route', () => {
  beforeEach(() => {
    sendPush.mockReset();
  });

  it.each([
    ['slip_uploaded', 'guest', 'pending_verification', 1234, 'host'],
    ['booking_approved', 'host', 'confirmed', 1234, 'guest'],
    ['booking_rejected', 'host', 'rejected', 1234, 'guest'],
    ['guest_cancelled', 'guest', 'cancelled_refund_pending', 1234, 'host'],
    ['session_cancelled', 'host', 'cancelled', 1234, 'guest'],
    ['booking_refunded', 'host', 'refunded', 1234, 'guest'],
    ['free_booking_confirmed', 'guest', 'confirmed', 0, 'host'],
  ] as const)(
    '%s pushes once to the %s recipient',
    async (event, caller, status, total, recipient) => {
      const res = await call(as(caller, status, { total }), event);
      expect(res.status).toBe(200);
      await settle();
      expect(sendPush).toHaveBeenCalledTimes(1);
      expect(sendPush.mock.calls[0][1]).toBe(recipient);
      expect(sendPush.mock.calls[0][2].tag).toBe(`${event}:b1`);
    },
  );

  it('does not tell the Host when the Host approves by hand', async () => {
    await call(as('host', 'confirmed'), 'booking_approved');
    await settle();
    expect(sendPush.mock.calls.map((c) => c[1])).toEqual(['guest']);
  });

  it('sends the free Booking push without an email', async () => {
    const fetchImpl = vi.fn();
    const ctx = as('guest', 'confirmed', {
      total: 0,
      env: { RESEND_API_KEY: 're_x' },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const res = await call(ctx, 'free_booking_confirmed');
    expect(res.status).toBe(200);
    expect(fetchImpl).not.toHaveBeenCalled();
    await settle();
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it('holds back the upload push when Slip Check is on', async () => {
    const env = {
      FLAG_OVERRIDES: 'slip-check=true',
      SLIP_CHECK_QUEUE: { send: async () => {} },
    } as unknown as Partial<Env>;
    const res = await call(
      as('guest', 'pending_verification', { env }),
      'slip_uploaded',
    );
    expect(res.status).toBe(200);
    await settle();
    expect(sendPush).not.toHaveBeenCalled();
  });

  it('still pushes other events when Slip Check is on', async () => {
    const env = {
      FLAG_OVERRIDES: 'slip-check=true',
      SLIP_CHECK_QUEUE: { send: async () => {} },
    } as unknown as Partial<Env>;
    await call(as('host', 'rejected', { env }), 'booking_rejected');
    await settle();
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  describe('the trigger and status checks guard the push', () => {
    it.each([
      ['a stranger', 'stranger', 'slip_uploaded', 'pending_verification', 403],
      ['the wrong role', 'host', 'slip_uploaded', 'pending_verification', 403],
      [
        'a Guest on a Host event',
        'guest',
        'booking_approved',
        'confirmed',
        403,
      ],
      [
        'the Host on the free event',
        'host',
        'free_booking_confirmed',
        'confirmed',
        403,
      ],
      ['the wrong status', 'guest', 'slip_uploaded', 'confirmed', 409],
      [
        'a free event on a pending Booking',
        'guest',
        'free_booking_confirmed',
        'pending_verification',
        409,
      ],
    ] as const)('%s sends no push', async (_, caller, event, status, code) => {
      const ctx = as(caller, status, { total: 0 });
      if (caller === 'stranger') {
        // RLS hides the Booking
        ctx.userClient = makeContext({
          userId: caller,
          userTables: {},
        }).userClient;
      }
      expect((await call(ctx, event)).status).toBe(code);
      await settle();
      expect(sendPush).not.toHaveBeenCalled();
    });

    it('refuses the free event for a paid Booking', async () => {
      const res = await call(
        as('guest', 'confirmed', { total: 500 }),
        'free_booking_confirmed',
      );
      expect(res.status).toBe(409);
      await settle();
      expect(sendPush).not.toHaveBeenCalled();
    });

    it('refuses the free event after 10 minutes', async () => {
      const ctx = as('guest', 'confirmed', {
        total: 0,
        createdAt: new Date(Date.now() - 11 * 60 * 1000).toISOString(),
      });
      expect((await call(ctx, 'free_booking_confirmed')).status).toBe(409);
      await settle();
      expect(sendPush).not.toHaveBeenCalled();
    });

    it('accepts the free event just inside 10 minutes', async () => {
      const ctx = as('guest', 'confirmed', {
        total: 0,
        createdAt: new Date(Date.now() - 9 * 60 * 1000).toISOString(),
      });
      expect((await call(ctx, 'free_booking_confirmed')).status).toBe(200);
      await settle();
      expect(sendPush).toHaveBeenCalledTimes(1);
    });

    it('never lets a user send slip_overdue', async () => {
      expect(
        (await call(as('host', 'pending_verification'), 'slip_overdue')).status,
      ).toBe(403);
      await settle();
      expect(sendPush).not.toHaveBeenCalled();
    });
  });

  describe('failures stay apart', () => {
    it('keeps the response and the email when the push throws', async () => {
      sendPush.mockImplementation(() => {
        throw new Error('push broke');
      });
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const fetchImpl = vi.fn(
        async () => new Response(JSON.stringify({ id: 'em_1' })),
      );
      const ctx = as('host', 'confirmed', {
        env: { RESEND_API_KEY: 're_x' },
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      const res = await call(ctx, 'booking_approved');
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ ok: true, provider: 'resend' });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      error.mockRestore();
    });

    it('still pushes when the email fails', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const fetchImpl = (async () =>
        new Response('no', { status: 422 })) as typeof fetch;
      const ctx = as('host', 'confirmed', {
        env: { RESEND_API_KEY: 're_x' },
        fetchImpl,
      });
      const res = await call(ctx, 'booking_approved');
      expect(res.status).toBe(502);
      await settle();
      expect(sendPush).toHaveBeenCalledTimes(1);
      error.mockRestore();
    });

    it('still pushes when the Host email is missing', async () => {
      const ctx = as('guest', 'pending_verification');
      ctx.createServiceClient = () =>
        makeContext({
          userId: 'x',
          userTables: {
            profiles: [{ id: 'host', email: null, display_name: 'Host' }],
          },
        }).userClient;
      const res = await call(ctx, 'slip_uploaded');
      expect(res.status).toBe(200);
      await settle();
      expect(sendPush).toHaveBeenCalledTimes(1);
    });
  });
});
