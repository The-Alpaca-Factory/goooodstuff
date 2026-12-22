import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import type {
  PaymentVerifier,
  VerifyOutcome,
} from '../../../worker/payments/verifier';
import {
  SLIP_CHECK_MAX_ATTEMPTS,
  isSafeSlipPath,
  loadSlip,
  processSlipCheck,
  useStubVerifier,
  type SlipCheckDeps,
  type SlipCheckMessage,
} from '../../../worker/slipCheck';
import { handleVerifySlip } from '../../../worker/routes/verifySlip';
import type { Env, RouteContext } from '../../../worker/types';

type Row = Record<string, unknown>;

interface Db {
  tables: Record<string, Row[]>;
  inserted: Row[];
  rpcs: Array<{ name: string; args: Row }>;
  rpcResults: Record<
    string,
    { data?: unknown; error?: { code: string; message: string } }
  >;
  insertError: { code: string; message: string } | null;
  readErrors?: Record<string, { code: string; message: string }>;
}

function fakeAdmin(db: Db): SupabaseClient {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      let order = false;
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
        order: () => {
          order = true;
          return builder;
        },
        limit: () => builder,
        maybeSingle: async () => {
          const readError = db.readErrors?.[table];
          if (readError) return { data: null, error: readError };
          const found = rows();
          const sorted = order
            ? [...found].sort((a, b) =>
                String(b.created_at).localeCompare(String(a.created_at)),
              )
            : found;
          return { data: sorted[0] ?? null, error: null };
        },
        insert: (row: Row) => {
          const insertBuilder = {
            select: () => insertBuilder,
            single: async () => {
              if (db.insertError && row.status === 'passed')
                return { data: null, error: db.insertError };
              const stored = {
                id: `v${db.inserted.length + 1}`,
                created_at: '2026-12-12T11:00:00Z',
                ...row,
              };
              db.inserted.push(stored);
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
      db.rpcs.push({ name, args });
      if (name === 'system_start_slip_check' && !db.rpcResults[name]) {
        return { data: args.p_job_id === 'job1', error: null };
      }
      const result = db.rpcResults[name] ?? { data: null };
      return { data: result.data ?? null, error: result.error ?? null };
    },
  } as unknown as SupabaseClient;
}

function setup(options: {
  bookingStatus?: string;
  verifications?: Row[];
  slipReplacedAt?: string | null;
  conflict?: 'active' | 'other' | 'hint' | 'none';
  target?: { type: string; target: string } | null;
  liveListingTarget?: { type: string; target: string };
  insertError?: Db['insertError'];
  previousQr?: boolean;
}) {
  const copy =
    'target' in options
      ? options.target
      : { type: 'phone', target: '0812345678' };
  const db: Db = {
    tables: {
      bookings: [
        {
          id: 'b1',
          status: options.bookingStatus ?? 'pending_verification',
          total: 500,
          created_at: '2026-12-12T10:00:00Z',
          guest_user_id: 'u1',
          transfer_slip_path: 'u1/slip.jpg',
          slip_replaced_at: options.slipReplacedAt ?? null,
          listing_id: 'l1',
          studio_id: 's1',
          session_id: 'ss1',
          paid_to_previous_qr: options.previousQr ?? false,
        },
      ],
      booking_promptpay_targets: copy
        ? [{ booking_id: 'b1', target_type: copy.type, target: copy.target }]
        : [],
      listings: [
        {
          id: 'l1',
          payment_destination: {
            target_type: options.liveListingTarget?.type ?? null,
            target: options.liveListingTarget?.target ?? null,
          },
        },
      ],
      payment_verifications: options.verifications ?? [],
    },
    inserted: [],
    rpcs: [],
    rpcResults: {
      slip_ref_conflict: { data: options.conflict ?? 'none' },
    },
    insertError: options.insertError ?? null,
  };
  return db;
}

function run(
  db: Db,
  outcome: VerifyOutcome,
  message: Partial<{
    id: string;
    body: SlipCheckMessage;
    attempts: number;
  }> = {},
) {
  const verifier: PaymentVerifier = {
    provider: 'slip2go',
    verify: vi.fn(async () => outcome),
  };
  const msg = {
    id: message.id ?? 'm1',
    body: message.body ?? { bookingId: 'b1', jobId: 'job1' },
    attempts: message.attempts ?? 1,
    ack: vi.fn(),
    retry: vi.fn(),
  };
  const requeue = vi.fn(async () => {});
  const deps: SlipCheckDeps = {
    admin: fakeAdmin(db),
    verifier,
    env: {} as Env,
    requeue,
    fetchImpl: (async () => Response.json({})) as never,
  };
  return { msg, requeue, verifier, done: processSlipCheck(msg, deps) };
}

const passed: VerifyOutcome = {
  kind: 'result',
  result: {
    status: 'passed',
    reason: 'Verified by bank',
    providerRef: 'REF1',
    amount: 500,
    rawCode: '200000',
  },
};

describe('processSlipCheck', () => {
  it('confirms the Booking on a clean pass', async () => {
    const db = setup({});
    const { msg, done } = run(db, passed);
    await done;
    expect(db.inserted[0]).toMatchObject({
      status: 'passed',
      provider_ref: 'REF1',
      booking_id: 'b1',
    });
    expect(db.rpcs.map((r) => r.name)).toEqual([
      'system_start_slip_check',
      'slip_ref_conflict',
      'system_confirm_booking',
    ]);
    expect(db.rpcs[2].args).toEqual({
      p_booking_id: 'b1',
      p_verification_id: 'v1',
    });
    expect(msg.ack).toHaveBeenCalled();
  });

  it('leaves a clean pass to the Host when it was paid to a previous QR', async () => {
    const db = setup({ previousQr: true });
    const { msg, done } = run(db, passed);
    await done;
    expect(db.inserted[0]).toMatchObject({
      status: 'passed',
      reason: 'Paid to your previous QR',
    });
    expect(db.rpcs.map((r) => r.name)).not.toContain('system_confirm_booking');
    expect(msg.ack).toHaveBeenCalled();
  });

  it('does not confirm a previous-QR pass when the job is redelivered', async () => {
    const db = setup({
      previousQr: true,
      verifications: [
        {
          id: 'v0',
          booking_id: 'b1',
          status: 'passed',
          reason: 'Paid to your previous QR',
          created_at: '2026-12-12T11:00:00Z',
        },
      ],
    });
    const { msg, done } = run(db, passed);
    await done;
    expect(db.rpcs).toEqual([]);
    expect(msg.ack).toHaveBeenCalled();
  });

  it('auto-rejects when the reference is on another active Booking', async () => {
    const db = setup({ conflict: 'active' });
    const { done } = run(db, passed);
    await done;
    expect(db.inserted[0]).toMatchObject({
      status: 'duplicate',
      provider_ref: 'REF1',
    });
    expect(db.rpcs.map((r) => r.name)).toContain(
      'system_reject_duplicate_slip',
    );
    expect(db.rpcs.map((r) => r.name)).not.toContain('system_confirm_booking');
  });

  it('auto-rejects when another job wins the unique passed reference', async () => {
    const db = setup({ insertError: { code: '23505', message: 'dup' } });
    const { done } = run(db, passed);
    await done;
    expect(db.inserted[0]).toMatchObject({ status: 'duplicate' });
    expect(db.rpcs.map((r) => r.name)).toContain(
      'system_reject_duplicate_slip',
    );
    expect(db.rpcs.map((r) => r.name)).not.toContain('system_confirm_booking');
  });

  it('never confirms or rejects on 200501 alone', async () => {
    const db = setup({});
    const { done } = run(db, {
      kind: 'result',
      result: {
        status: 'duplicate',
        reason: 'seen',
        providerRef: 'REF1',
        amount: 500,
        rawCode: '200501',
      },
    });
    await done;
    expect(db.inserted[0]).toMatchObject({ status: 'needs_host_review' });
    const names = db.rpcs.map((r) => r.name);
    expect(names).not.toContain('system_confirm_booking');
    expect(names).not.toContain('system_reject_duplicate_slip');
  });

  it('leaves a mismatch pending and records it', async () => {
    const db = setup({});
    const { done } = run(db, {
      kind: 'result',
      result: {
        status: 'mismatch',
        reason: 'Paid ฿400, expected ฿500',
        providerRef: 'REF2',
        amount: 400,
        rawCode: '200402',
      },
    });
    await done;
    expect(db.inserted[0]).toMatchObject({ status: 'mismatch', amount: 400 });
    expect(db.rpcs.map((r) => r.name)).toEqual([
      'system_start_slip_check',
      'slip_ref_conflict',
    ]);
  });

  it('rejects a mismatch whose reference is on another active Booking', async () => {
    const db = setup({ conflict: 'active' });
    const { done } = run(db, {
      kind: 'result',
      result: {
        status: 'mismatch',
        reason: 'x',
        providerRef: 'REF2',
        amount: 400,
        rawCode: '200402',
      },
    });
    await done;
    expect(db.rpcs.map((r) => r.name)).toContain(
      'system_reject_duplicate_slip',
    );
  });

  it('retries a transient failure with backoff, then marks unchecked when retries run out', async () => {
    const outcome: VerifyOutcome = {
      kind: 'retry',
      rawCode: '200502',
      reason: 'Slip2Go 200502',
    };
    const first = setup({});
    const a = run(first, outcome, { attempts: 1 });
    await a.done;
    expect(a.msg.retry).toHaveBeenCalledWith({ delaySeconds: 30 });
    expect(first.inserted).toHaveLength(0);

    const last = setup({});
    const b = run(last, outcome, { attempts: SLIP_CHECK_MAX_ATTEMPTS });
    await b.done;
    expect(b.msg.retry).not.toHaveBeenCalled();
    expect(last.inserted[0]).toMatchObject({
      status: 'unchecked',
      raw_code: '200502',
    });
    expect(b.msg.ack).toHaveBeenCalled();
  });

  it('looks again once after a not found result, then records not_found', async () => {
    const outcome: VerifyOutcome = { kind: 'retry_once', rawCode: '200404' };
    const db = setup({});
    const first = run(db, outcome);
    await first.done;
    expect(first.requeue).toHaveBeenCalledWith(
      { bookingId: 'b1', jobId: 'job1', notFoundRetried: true },
      120,
    );
    expect(db.inserted).toHaveLength(0);

    const second = run(db, outcome, {
      body: { bookingId: 'b1', jobId: 'job1', notFoundRetried: true },
    });
    await second.done;
    expect(second.requeue).not.toHaveBeenCalled();
    expect(db.inserted[0]).toMatchObject({
      status: 'not_found',
      raw_code: '200404',
    });
  });

  it('records an ops-alert result as unchecked without retry', async () => {
    const db = setup({});
    const { msg, done } = run(db, {
      kind: 'result',
      alert: 'Slip2Go 401005: out of tokens',
      result: {
        status: 'unchecked',
        reason: 'Not auto-checked: review the slip',
        providerRef: null,
        amount: null,
        rawCode: '401005',
      },
    });
    await done;
    expect(db.inserted[0]).toMatchObject({ status: 'unchecked' });
    expect(msg.retry).not.toHaveBeenCalled();
  });

  it('skips a Booking that is no longer pending', async () => {
    const db = setup({ bookingStatus: 'confirmed' });
    const { msg, verifier, done } = run(db, passed);
    await done;
    expect(verifier.verify).not.toHaveBeenCalled();
    expect(msg.ack).toHaveBeenCalled();
  });

  it('does not check the same slip twice, but finishes a recorded pass', async () => {
    const db = setup({
      verifications: [
        {
          id: 'v9',
          status: 'passed',
          created_at: '2026-12-12T10:30:00Z',
          booking_id: 'b1',
        },
      ],
    });
    const { verifier, done } = run(db, passed);
    await done;
    expect(verifier.verify).not.toHaveBeenCalled();
    expect(db.rpcs.map((r) => r.name)).toEqual(['system_confirm_booking']);
  });

  it('checks again after the slip was replaced', async () => {
    const db = setup({
      slipReplacedAt: '2026-12-12T10:45:00Z',
      verifications: [
        {
          id: 'v9',
          status: 'mismatch',
          created_at: '2026-12-12T10:30:00Z',
          booking_id: 'b1',
        },
      ],
    });
    const { verifier, done } = run(db, passed);
    await done;
    expect(verifier.verify).toHaveBeenCalled();
  });

  const review: VerifyOutcome = {
    kind: 'result',
    result: {
      status: 'needs_host_review',
      reason: 'x',
      providerRef: null,
      amount: null,
      rawCode: null,
    },
  };

  it('passes the stored target to the verifier', async () => {
    const db = setup({
      target: { type: 'ewallet', target: '004990000000123' },
    });
    const { verifier, done } = run(db, passed);
    await done;
    expect(vi.mocked(verifier.verify).mock.calls[0][0]).toMatchObject({
      promptpayTargetType: 'ewallet',
      promptpayTarget: '004990000000123',
    });
  });

  it('passes no target to the verifier when the QR was unreadable', async () => {
    const db = setup({ target: null });
    const { verifier, done } = run(db, review);
    await done;
    expect(vi.mocked(verifier.verify).mock.calls[0][0]).toMatchObject({
      promptpayTargetType: null,
      promptpayTarget: null,
    });
    expect(db.inserted[0]).toMatchObject({ status: 'needs_host_review' });
  });

  it('passes no target when the copy cannot be read, so the Host reviews the slip', async () => {
    const db = setup({});
    db.readErrors = {
      booking_promptpay_targets: { code: '500', message: 'read failed' },
    };
    const { verifier, done } = run(db, review);
    await done;
    expect(vi.mocked(verifier.verify).mock.calls[0][0]).toMatchObject({
      promptpayTargetType: null,
      promptpayTarget: null,
    });
    expect(db.inserted[0]).toMatchObject({ status: 'needs_host_review' });
  });

  it('uses the Target copied onto the Booking, not the QR the Listing has now', async () => {
    const db = setup({
      target: { type: 'national_id', target: '1234567890123' },
      liveListingTarget: { type: 'phone', target: '0899999999' },
    });
    const { verifier, done } = run(db, passed);
    await done;
    expect(vi.mocked(verifier.verify).mock.calls[0][0]).toMatchObject({
      promptpayTargetType: 'national_id',
      promptpayTarget: '1234567890123',
    });
  });
});

describe('slip reuse and 200501', () => {
  const dupe = (rawCode: string | null): VerifyOutcome => ({
    kind: 'result',
    result: {
      status: 'duplicate',
      reason: 'seen',
      providerRef: 'REF1',
      amount: 500,
      rawCode,
    },
  });

  it.each(['other', 'hint'] as const)(
    'sends a pass to the Host instead of confirming when the reference has a %s conflict',
    async (conflict) => {
      const db = setup({ conflict });
      const { done } = run(db, passed);
      await done;
      expect(db.inserted[0]).toMatchObject({
        status: 'duplicate',
        provider_ref: 'REF1',
      });
      const names = db.rpcs.map((r) => r.name);
      expect(names).not.toContain('system_confirm_booking');
      expect(names).not.toContain('system_reject_duplicate_slip');
    },
  );

  it('does not reject a Booking after a cancelled Booking reused the reference (other)', async () => {
    const db = setup({ conflict: 'other' });
    const { done } = run(db, passed);
    await done;
    expect(db.rpcs.map((r) => r.name)).not.toContain(
      'system_reject_duplicate_slip',
    );
  });

  it('marks 200501 with no prior pass as needs_host_review, never confirmed', async () => {
    const db = setup({});
    const { done } = run(db, dupe('200501'));
    await done;
    expect(db.inserted[0]).toMatchObject({
      status: 'needs_host_review',
      raw_code: '200501',
    });
    expect(db.rpcs.map((r) => r.name)).not.toContain('system_confirm_booking');
  });

  it("reuses this Booking's own earlier pass on 200501 (a retry)", async () => {
    const db = setup({});
    db.tables.payment_verifications.push({
      id: 'v7',
      booking_id: 'b1',
      status: 'passed',
      provider_ref: 'REF1',
      created_at: '2026-12-12T09:00:00Z',
    });
    // The earlier pass belongs to an older slip (replaced since), so a new check runs
    db.tables.bookings[0].slip_replaced_at = '2026-12-12T10:45:00Z';
    const { done } = run(db, dupe('200501'));
    await done;
    expect(db.inserted).toHaveLength(0);
    expect(db.rpcs.map((r) => r.name)).toContain('system_confirm_booking');
  });
});

describe('stuck Booking protection', () => {
  it('leaves a duplicate row when the confirm is refused on a conflict', async () => {
    const db = setup({});
    db.rpcResults.system_confirm_booking = {
      error: { code: '22023', message: 'conflict' },
    };
    const { done } = run(db, passed);
    await done;
    expect(db.inserted.map((r) => r.status)).toEqual(['passed', 'duplicate']);
    expect(db.inserted[1].reason).toContain('conflict');
  });

  it('records unchecked on the last attempt after an exception, and retries before that', async () => {
    const { handleJobError } = await import('../../../worker/slipCheck');
    const depsFor = (db: Db) => ({
      admin: fakeAdmin(db),
      verifier: { provider: 'slip2go', verify: vi.fn() },
      env: {} as Env,
      requeue: vi.fn(),
    });
    const early = {
      body: { bookingId: 'b1' },
      attempts: 1,
      ack: vi.fn(),
      retry: vi.fn(),
    };
    const dbEarly = setup({});
    await handleJobError(early, depsFor(dbEarly) as never, new Error('boom'));
    expect(early.retry).toHaveBeenCalled();
    expect(dbEarly.inserted).toHaveLength(0);

    const last = {
      body: { bookingId: 'b1' },
      attempts: SLIP_CHECK_MAX_ATTEMPTS,
      ack: vi.fn(),
      retry: vi.fn(),
    };
    const dbLast = setup({});
    await handleJobError(last, depsFor(dbLast) as never, new Error('boom'));
    expect(last.retry).not.toHaveBeenCalled();
    expect(last.ack).toHaveBeenCalled();
    expect(dbLast.inserted[0]).toMatchObject({
      status: 'unchecked',
      raw_code: 'error',
    });
  });

  it('finishes a reject on redelivery when the duplicate row was written but the reject failed', async () => {
    const db = setup({
      verifications: [
        {
          id: 'v5',
          booking_id: 'b1',
          status: 'duplicate',
          reason: 'This Transfer Slip was already used for another booking',
          created_at: '2026-12-12T10:30:00Z',
        },
      ],
    });
    const { verifier, done } = run(db, passed);
    await done;
    expect(verifier.verify).not.toHaveBeenCalled();
    expect(db.rpcs).toEqual([
      {
        name: 'system_reject_duplicate_slip',
        args: { p_booking_id: 'b1', p_verification_id: 'v5' },
      },
    ]);
  });
});

describe('one provider call per slip', () => {
  it('acks a message that does not own the slip without calling the provider', async () => {
    const db = setup({});
    const { msg, verifier, done } = run(db, passed, {
      body: { bookingId: 'b1', jobId: 'someone-else' },
    });
    await done;
    expect(verifier.verify).not.toHaveBeenCalled();
    expect(msg.ack).toHaveBeenCalled();
    expect(db.inserted).toHaveLength(0);
  });

  it('acks a message with no jobId without throwing or calling the provider', async () => {
    const db = setup({});
    const { msg, verifier, done } = run(db, passed, {
      body: { bookingId: 'b1' },
    });
    await expect(done).resolves.toBeUndefined();
    expect(verifier.verify).not.toHaveBeenCalled();
    expect(msg.ack).toHaveBeenCalled();
    expect(db.rpcs[0].args).toEqual({ p_booking_id: 'b1', p_job_id: null });
  });

  it('lets a retry of the owning job proceed, passing the body job id', async () => {
    const db = setup({});
    const { verifier, done } = run(db, passed, { id: 'm9', attempts: 2 });
    await done;
    expect(db.rpcs[0]).toEqual({
      name: 'system_start_slip_check',
      args: { p_booking_id: 'b1', p_job_id: 'job1' },
    });
    expect(verifier.verify).toHaveBeenCalled();
  });

  it('keeps ownership across a not-found requeue: the second message calls the provider', async () => {
    const db = setup({});
    const first = run(
      db,
      { kind: 'retry_once', rawCode: '200404' },
      { id: 'm1' },
    );
    await first.done;
    const requeued = first.requeue.mock.calls[0] as unknown as [
      SlipCheckMessage,
    ];
    const second = run(db, passed, { id: 'm2', body: requeued[0] });
    await second.done;
    expect(second.verifier.verify).toHaveBeenCalled();
  });
});

describe('slip path safety', () => {
  const uid = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';

  it.each([
    [`${uid}/slip.jpg`, true],
    [`${uid}/1-abc-slip_1.png`, true],
    [`${uid}/../${other}/slip.jpg`, false],
    [`${uid}//slip.jpg`, false],
    [`${uid}/a\\b.jpg`, false],
    [`${uid}/%2e%2e/x.jpg`, false],
    [`${other}/slip.jpg`, false],
    [`${uid}/sub/slip.jpg`, false],
    [`${uid}/.hidden`, false],
  ])('%s -> %s', (path, ok) => {
    expect(isSafeSlipPath(path, uid)).toBe(ok);
  });

  it('refuses without a guest id', () => {
    expect(isSafeSlipPath(`${uid}/slip.jpg`, null)).toBe(false);
  });

  it('never downloads an unsafe path', async () => {
    const download = vi.fn();
    const admin = {
      storage: { from: () => ({ download }) },
    } as unknown as SupabaseClient;
    await expect(
      loadSlip(admin, `${uid}/../${other}/slip.jpg`, uid),
    ).rejects.toThrow(/not allowed/);
    expect(download).not.toHaveBeenCalled();
  });
});

describe('Slip Check switches', () => {
  it('never uses the stub in production', () => {
    expect(useStubVerifier({ SLIP_VERIFIER: 'stub' } as never)).toBe(true);
    expect(
      useStubVerifier({
        SLIP_VERIFIER: 'stub',
        ENVIRONMENT: 'production',
      } as never),
    ).toBe(false);
    expect(useStubVerifier({} as never)).toBe(false);
  });
});

describe('handleVerifySlip', () => {
  function route(options: {
    enabled?: boolean;
    booking?: Row | null;
    latest?: Row | null;
    claimed?: boolean;
    sendFails?: boolean;
  }) {
    const send = vi.fn(async () => {
      if (options.sendFails) throw new Error('queue down');
    });
    const service = vi.fn();
    const claim = vi.fn(async () => ({
      data: options.claimed === false ? null : 'job-from-db',
      error: null,
    }));
    const from = (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: async () => ({
          data:
            table === 'bookings'
              ? (options.booking ?? null)
              : (options.latest ?? null),
          error: null,
        }),
      };
      return builder;
    };
    const ctx = {
      env: {
        FLAG_OVERRIDES: options.enabled === false ? '' : 'slip-check=true',
        SLIP_CHECK_QUEUE: { send },
      },
      userId: 'u1',
      userClient: { from, rpc: claim },
      createServiceClient: service,
      fetch,
    } as unknown as RouteContext;
    return { ctx, send, service, claim };
  }
  const pending = {
    id: 'b1',
    status: 'pending_verification',
    payment_method: 'promptpay',
    transfer_slip_path: 'u1/slip.jpg',
    slip_replaced_at: null,
  };

  it('returns 202 and does nothing when the check is off', async () => {
    const { ctx, send } = route({ enabled: false });
    const res = await handleVerifySlip('b1', null, ctx);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ queued: false });
    expect(send).not.toHaveBeenCalled();
  });

  it('queues a job for the Guest and never touches the service role', async () => {
    const { ctx, send, service } = route({ booking: pending });
    const res = await handleVerifySlip('b1', '200402', ctx);
    expect(res.status).toBe(202);
    expect(send).toHaveBeenCalledWith({
      bookingId: 'b1',
      jobId: 'job-from-db',
      stubCode: '200402',
    });
    expect(service).not.toHaveBeenCalled();
  });

  it('returns 404 for a Booking the caller cannot read as Guest', async () => {
    const { ctx, send } = route({ booking: null });
    expect((await handleVerifySlip('b1', null, ctx)).status).toBe(404);
    expect(send).not.toHaveBeenCalled();
  });

  it('returns 409 when the Booking has no slip waiting for a check', async () => {
    const { ctx } = route({ booking: { ...pending, status: 'confirmed' } });
    expect((await handleVerifySlip('b1', null, ctx)).status).toBe(409);
  });

  it('does not queue when the claim is already taken', async () => {
    const { ctx, send, claim } = route({ booking: pending, claimed: false });
    const res = await handleVerifySlip('b1', null, ctx);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ queued: false });
    expect(claim).toHaveBeenCalledWith('claim_slip_check', {
      p_booking_id: 'b1',
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('returns 503 without releasing the claim when the queue send fails', async () => {
    const { ctx, claim } = route({ booking: pending, sendFails: true });
    const res = await handleVerifySlip('b1', null, ctx);
    expect(res.status).toBe(503);
    expect(claim).toHaveBeenCalledTimes(1);
    expect(claim).toHaveBeenCalledWith('claim_slip_check', {
      p_booking_id: 'b1',
    });
  });

  it('queues again for a replacement slip', async () => {
    const { ctx, send } = route({
      booking: { ...pending, slip_replaced_at: '2026-12-12T10:45:00Z' },
    });
    await handleVerifySlip('b1', null, ctx);
    expect(send).toHaveBeenCalled();
  });
});
