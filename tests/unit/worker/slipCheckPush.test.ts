import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sendPush = vi.hoisted(() => vi.fn());
vi.mock('../../../worker/push', () => ({
  sendPush,
  isPushEnabled: () => true,
}));
// The pushes go out after the response, once the language is read
const settle = () => new Promise((resolve) => setTimeout(resolve));

import type {
  PaymentVerifier,
  VerifyOutcome,
} from '../../../worker/payments/verifier';
import {
  SLIP_CHECK_MAX_ATTEMPTS,
  handleJobError,
  processSlipCheck,
  type SlipCheckDeps,
} from '../../../worker/slipCheck';
import type { Env } from '../../../worker/types';

type Row = Record<string, unknown>;

interface Db {
  tables: Record<string, Row[]>;
  rpcResults: Record<string, { data?: unknown; error?: { code: string } }>;
}

function fakeAdmin(db: Db): SupabaseClient {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const rows = () =>
        (db.tables[table] ?? []).filter((row) =>
          filters.every(([c, v]) => row[c] === v),
        );
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        insert: (row: Row) => {
          const insertBuilder = {
            select: () => insertBuilder,
            single: async () => {
              const stored = {
                id: `v${(db.tables[table] ?? []).length + 1}`,
                created_at: '2026-12-12T11:00:00Z',
                ...row,
              };
              (db.tables[table] ??= []).push(stored);
              return { data: { id: stored.id }, error: null };
            },
          };
          return insertBuilder;
        },
      };
      return builder;
    },
    rpc: async (name: string, args: Row) => {
      if (name === 'system_start_slip_check') {
        return { data: args.p_job_id === 'job1', error: null };
      }
      const result = db.rpcResults[name] ?? { data: null };
      return { data: result.data ?? null, error: result.error ?? null };
    },
  } as unknown as SupabaseClient;
}

function setup(conflict: 'active' | 'other' | 'hint' | 'none' = 'none'): Db {
  return {
    tables: {
      bookings: [
        {
          id: 'b1',
          ticket_code: 'GS-1',
          status: 'pending_verification',
          total: 500,
          created_at: '2026-12-12T10:00:00Z',
          guest_user_id: 'u1',
          guest_name: 'Somchai Secret',
          adults: 1,
          youths: 0,
          rejection_reason: null,
          overdue_reminder_sent_at: null,
          transfer_slip_path: 'u1/slip.jpg',
          slip_replaced_at: null,
          listing_id: 'l1',
          studio_id: 's1',
          session_id: 'ss1',
        },
      ],
      booking_promptpay_targets: [],
      studios: [{ id: 's1', name: 'Studio', owner_id: 'host1' }],
      listings: [{ id: 'l1', title: 'Muay Thai Class', slug: 'muay-thai' }],
      sessions: [
        { id: 'ss1', starts_at: '2026-12-20T03:00:00Z', cancel_reason: null },
      ],
      profiles: [
        { id: 'host1', email: 'host@example.com', display_name: 'Host' },
        { id: 'u1', email: 'guest@example.com' },
      ],
      payment_verifications: [],
    },
    rpcResults: { slip_ref_conflict: { data: conflict } },
  };
}

function deps(db: Db, outcome: VerifyOutcome, env: Partial<Env> = {}) {
  const verifier: PaymentVerifier = {
    provider: 'slip2go',
    verify: vi.fn(async () => outcome),
  };
  const full: SlipCheckDeps = {
    admin: fakeAdmin(db),
    verifier,
    env: env as Env,
    requeue: vi.fn(async () => {}),
    fetchImpl: (async () => Response.json({})) as never,
  };
  return full;
}

const message = (attempts = 1) => ({
  id: 'm1',
  body: { bookingId: 'b1', jobId: 'job1' },
  attempts,
  ack: vi.fn(),
  retry: vi.fn(),
});

const result = (
  status: 'passed' | 'mismatch' | 'duplicate' | 'not_found',
  rawCode: string,
  providerRef: string | null = 'REF1',
): VerifyOutcome => ({
  kind: 'result',
  result: { status, reason: 'r', providerRef, amount: 500, rawCode },
});

const pushed = () =>
  sendPush.mock.calls.map(([, userId, m]) => ({
    userId,
    title: m.title,
    tag: m.tag,
    path: m.path,
  }));

const GUEST_CONFIRMED = {
  userId: 'u1',
  title: 'Booking confirmed',
  tag: 'booking_approved:b1',
  path: '/booking/b1/ticket',
};
const HOST_CONFIRMED = {
  userId: 'host1',
  title: 'New booking confirmed',
  tag: 'booking_confirmed_host:b1',
  path: '/host/muay-thai/guests',
};
const HOST_REVIEW = {
  userId: 'host1',
  title: 'Transfer Slip to review',
  tag: 'slip_uploaded:b1',
  path: '/host/muay-thai/guests',
};

describe('Slip Check pushes', () => {
  beforeEach(() => {
    sendPush.mockReset();
  });

  it('tells the Guest and the Host on a pass, and not to review', async () => {
    const db = setup();
    await processSlipCheck(message(), deps(db, result('passed', '200000')));
    await settle();
    expect(pushed()).toEqual([GUEST_CONFIRMED, HOST_CONFIRMED]);
  });

  it('tells the Guest of a duplicate reject, and not the Host', async () => {
    const db = setup('active');
    await processSlipCheck(message(), deps(db, result('passed', '200000')));
    await settle();
    expect(pushed()).toEqual([
      {
        userId: 'u1',
        title: 'Transfer Slip rejected',
        tag: 'booking_rejected:b1',
        path: '/booking/b1/ticket',
      },
    ]);
  });

  it.each([
    ['a mismatch', result('mismatch', '200402')],
    ['a 200501 with no earlier pass', result('duplicate', '200501')],
    ['a slip not found twice', { ...result('not_found', '200404') }],
  ])('asks the Host to review after %s', async (_, outcome) => {
    const db = setup();
    const d = deps(db, outcome);
    const msg = message();
    msg.body = {
      bookingId: 'b1',
      jobId: 'job1',
      notFoundRetried: true,
    } as never;
    await processSlipCheck(msg, d);
    await settle();
    expect(pushed()).toEqual([HOST_REVIEW]);
  });

  it('asks the Host to review when the confirm is refused on a conflict', async () => {
    const db = setup();
    db.rpcResults.system_confirm_booking = { error: { code: '22023' } };
    await processSlipCheck(message(), deps(db, result('passed', '200000')));
    await settle();
    expect(pushed()).toEqual([HOST_REVIEW]);
  });

  it('sends nothing when a Host acted first and the confirm is refused', async () => {
    const db = setup();
    db.rpcResults.system_confirm_booking = { error: { code: '22023' } };
    const d = deps(db, result('passed', '200000'));
    const rpc = d.admin.rpc.bind(d.admin);
    // The Host's approval lands before the refused confirm, so the Booking is no longer pending
    (d.admin as unknown as { rpc: typeof rpc }).rpc = async (name, args) => {
      if (name === 'system_confirm_booking') {
        db.tables.bookings[0].status = 'confirmed';
      }
      return rpc(name, args);
    };
    await processSlipCheck(message(), d);
    await settle();
    expect(pushed()).toEqual([]);
  });

  it('asks the Host to review when Slip Check gives up after retries', async () => {
    const db = setup();
    const d = deps(db, { kind: 'retry', rawCode: '200502', reason: 'down' });
    await processSlipCheck(message(SLIP_CHECK_MAX_ATTEMPTS), d);
    await settle();
    expect(pushed()).toEqual([HOST_REVIEW]);
  });

  it('asks the Host to review when the job fails on its last attempt', async () => {
    const db = setup();
    const d = deps(db, result('passed', '200000'));
    await handleJobError(message(SLIP_CHECK_MAX_ATTEMPTS), d, new Error('x'));
    await settle();
    expect(pushed()).toEqual([HOST_REVIEW]);
  });

  it('sends no second push when a job is redelivered', async () => {
    const left = setup();
    await processSlipCheck(message(), deps(left, result('mismatch', '200402')));
    await settle();
    expect(pushed()).toEqual([HOST_REVIEW]);
    sendPush.mockClear();
    // Still pending, with its result already recorded
    const again = message(2);
    const d = deps(left, result('mismatch', '200402'));
    await processSlipCheck(again, d);
    await settle();
    expect(d.verifier.verify).not.toHaveBeenCalled();
    expect(again.ack).toHaveBeenCalled();
    expect(pushed()).toEqual([]);

    // Already confirmed
    const confirmed = setup();
    confirmed.tables.bookings[0].status = 'confirmed';
    const redo = message(2);
    await processSlipCheck(redo, deps(confirmed, result('passed', '200000')));
    await settle();
    expect(redo.ack).toHaveBeenCalled();
    expect(pushed()).toEqual([]);
  });

  it('sends nothing while the job will still retry', async () => {
    const db = setup();
    const d = deps(db, { kind: 'retry', rawCode: '200502', reason: 'down' });
    const msg = message(1);
    await processSlipCheck(msg, d);
    await settle();
    expect(msg.retry).toHaveBeenCalled();
    expect(pushed()).toEqual([]);
  });

  it('keeps the email and the Booking result when the push throws', async () => {
    sendPush.mockImplementation(() => {
      throw new Error('push broke');
    });
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = setup();
    const fetchImpl = vi.fn(async () => Response.json({ id: 'em_1' }));
    const d = {
      ...deps(db, result('passed', '200000'), { RESEND_API_KEY: 're_x' }),
      fetchImpl: fetchImpl as never,
    };
    const msg = message();
    await processSlipCheck(msg, d);
    await settle();
    expect(msg.ack).toHaveBeenCalled();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it('still pushes when the email fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = setup();
    const d = {
      ...deps(db, result('passed', '200000'), { RESEND_API_KEY: 're_x' }),
      fetchImpl: (async () => new Response('no', { status: 500 })) as never,
    };
    await processSlipCheck(message(), d);
    await settle();
    expect(pushed()).toEqual([GUEST_CONFIRMED, HOST_CONFIRMED]);
    warn.mockRestore();
    error.mockRestore();
  });

  it('puts none of the private details in a text', async () => {
    const db = setup();
    await processSlipCheck(message(), deps(db, result('passed', '200000')));
    await settle();
    const text = JSON.stringify(sendPush.mock.calls.map((c) => c[2]));
    for (const secret of ['Somchai', '500', 'GS-1', 'REF1']) {
      expect(text).not.toContain(secret);
    }
  });
});
