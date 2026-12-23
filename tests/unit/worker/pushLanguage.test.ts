import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendPush = vi.hoisted(() => vi.fn());
vi.mock('../../../worker/push', () => ({
  sendPush,
  isPushEnabled: () => true,
}));

import {
  PUSH_KINDS,
  buildBookingPushes,
  sendBookingPushes,
} from '../../../worker/bookingPush';
import type { Env, RouteContext } from '../../../worker/types';

const rows = {
  booking: { id: 'b1', guest_user_id: 'guest' },
  studio: { owner_id: 'host' },
  listing: { title: 'Muay Thai Class', slug: 'muay-thai' },
  session: { starts_at: '2026-12-20T03:00:00Z' },
};
const EN_BODY = 'Muay Thai Class · Sun 20 Dec, 10:00';
const TH_BODY = 'Muay Thai Class · อา. 20 ธ.ค., 10:00';
const allThai = new Map([
  ['guest', 'th'],
  ['host', 'th'],
] as const);

describe('push text in each language', () => {
  it.each([
    [
      'slip_uploaded',
      PUSH_KINDS.slipToReview,
      'Transfer Slip to review',
      'มีสลิปโอนเงินรอตรวจสอบ',
    ],
    [
      'free_booking_confirmed',
      PUSH_KINDS.newBookingHost,
      'New booking confirmed',
      'มีการจองใหม่ที่ยืนยันแล้ว',
    ],
    [
      'guest_cancelled',
      PUSH_KINDS.guestCancelledHost,
      'A Guest cancelled',
      'ผู้เข้าร่วมยกเลิกการจอง',
    ],
    [
      'booking_approved',
      PUSH_KINDS.bookingConfirmed,
      'Booking confirmed',
      'ยืนยันการจองแล้ว',
    ],
    [
      'booking_rejected',
      PUSH_KINDS.slipRejected,
      'Transfer Slip rejected',
      'สลิปโอนเงินไม่ผ่านการตรวจสอบ',
    ],
    [
      'session_cancelled',
      PUSH_KINDS.sessionCancelled,
      'Session cancelled',
      'รอบนี้ถูกยกเลิก',
    ],
    ['booking_refunded', PUSH_KINDS.refundSent, 'Refund sent', 'คืนเงินแล้ว'],
  ] as const)('%s (%s)', (event, kind, english, thai) => {
    const [en] = buildBookingPushes(event, rows);
    const [th] = buildBookingPushes(event, rows, 'route', allThai);
    expect(en.message).toMatchObject({ kind, title: english, body: EN_BODY });
    expect(th.message).toEqual({ ...en.message, title: thai, body: TH_BODY });
  });

  it('sends a Thai Guest and an English Host their own language', () => {
    const [guest, host] = buildBookingPushes(
      'booking_approved',
      rows,
      'slip_check',
      new Map([['guest', 'th']]),
    );
    expect(guest.message).toMatchObject({
      title: 'ยืนยันการจองแล้ว',
      body: TH_BODY,
    });
    expect(host.message).toMatchObject({
      title: 'New booking confirmed',
      body: EN_BODY,
    });
  });

  it('takes the Thai day from Bangkok, not from UTC', () => {
    const [push] = buildBookingPushes(
      'booking_approved',
      { ...rows, session: { starts_at: '2026-12-31T18:30:00Z' } },
      'route',
      allThai,
    );
    expect(push.message.body).toBe('Muay Thai Class · ศ. 1 ม.ค., 01:30');
  });

  it('names a missing Listing in Thai', () => {
    const [push] = buildBookingPushes(
      'guest_cancelled',
      { ...rows, listing: null, session: null },
      'route',
      allThai,
    );
    expect(push.message.body).toBe('กิจกรรมของคุณ');
  });

  it('keeps private details out of the Thai text', () => {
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
    const text = JSON.stringify(
      buildBookingPushes('booking_rejected', full, 'route', allThai),
    );
    expect(text).not.toMatch(/Somchai|0899999999|1234|Blurry/);
  });
});

type ReadResult = {
  data: Array<{ id: string; language: string | null }> | null;
  error: { code: string } | null;
};

function context(
  read: () => Promise<ReadResult>,
  flags = 'thai-language=true',
) {
  const pending: Promise<unknown>[] = [];
  const inIds = vi.fn(read);
  const ctx = {
    env: { FLAG_OVERRIDES: flags } as Env,
    fetch,
    createServiceClient: () =>
      ({
        from: () => ({ select: () => ({ in: inIds }) }),
      }) as unknown as SupabaseClient,
    waitUntil: (promise: Promise<unknown>) => {
      pending.push(promise);
    },
  } as unknown as RouteContext;
  return { ctx, inIds, done: () => Promise.all(pending) };
}

const saved = (guest: string | null, host: string | null) => async () => ({
  data: [
    { id: 'guest', language: guest },
    { id: 'host', language: host },
  ],
  error: null,
});

const titles = () => sendPush.mock.calls.map(([, id, m]) => [id, m.title]);
const ENGLISH = [
  ['guest', 'Booking confirmed'],
  ['host', 'New booking confirmed'],
];

describe('reading the saved language', () => {
  beforeEach(() => {
    sendPush.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const send = (ctx: RouteContext) =>
    sendBookingPushes(ctx, 'booking_approved', rows, 'slip_check');

  it('reads all recipients with one query', async () => {
    const { ctx, inIds, done } = context(saved('th', 'en'));
    send(ctx);
    await done();
    expect(inIds).toHaveBeenCalledTimes(1);
    expect(inIds).toHaveBeenCalledWith('id', ['guest', 'host']);
    expect(titles()).toEqual([
      ['guest', 'ยืนยันการจองแล้ว'],
      ['host', 'New booking confirmed'],
    ]);
  });

  it('sends English to a User with no saved language', async () => {
    const { ctx, done } = context(saved(null, null));
    send(ctx);
    await done();
    expect(titles()).toEqual(ENGLISH);
  });

  it('sends English and reads no profile while the flag is off', async () => {
    const { ctx, inIds, done } = context(saved('th', 'th'), '');
    send(ctx);
    await done();
    expect(inIds).not.toHaveBeenCalled();
    expect(titles()).toEqual(ENGLISH);
  });

  it.each([
    [
      'returns an error',
      async () => ({ data: null, error: { code: '42703' } }),
    ],
    [
      'throws',
      async (): Promise<ReadResult> => {
        throw new Error('down');
      },
    ],
  ])('sends English when the read %s', async (_, read) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { ctx, done } = context(read);
    send(ctx);
    await done();
    expect(titles()).toEqual(ENGLISH);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain('push language read failed');
    expect(logged).not.toMatch(/guest|host/);
  });

  it('sends English when the read is too slow', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { ctx, done } = context(() => new Promise<never>(() => {}));
    send(ctx);
    await vi.advanceTimersByTimeAsync(1_000);
    await done();
    expect(titles()).toEqual(ENGLISH);
    expect(warn).toHaveBeenCalled();
  });

  it('returns before the read ends, so nothing waits for it', () => {
    const { ctx } = context(() => new Promise<never>(() => {}));
    vi.useFakeTimers();
    expect(send(ctx)).toBeUndefined();
    expect(sendPush).not.toHaveBeenCalled();
  });
});
