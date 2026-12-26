import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudio } from './helpers/fixtures';
import { openTransaction } from './helpers/openTransaction';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

const NEURONS = 100;
const BUDGET = 1_000_000;

// Only postgres can pass a time, so these calls go through psql, not the API.
async function sql(statement: string): Promise<string> {
  const tx = await openTransaction('select 1');
  const out = await tx.run(statement);
  await tx.commit();
  return out;
}

const reserveSql = (
  userId: string,
  at: string,
  neurons = NEURONS,
  budget = BUDGET,
) =>
  `select reservation_id, credits_left from public.reserve_ai_credit_at('${userId}', ${neurons}, ${budget}, '${at}')`;

async function reserveAt(
  userId: string,
  at: string,
  neurons = NEURONS,
  budget = BUDGET,
) {
  const [id, left] = (await sql(reserveSql(userId, at, neurons, budget))).split(
    '|',
  );
  return { id, left: Number(left) };
}

const settleAt = async (
  id: string,
  at: string,
  spend: boolean,
  used: number | 'null' = 10,
) =>
  Number(
    await sql(
      `select public.settle_ai_credit_at('${id}', ${spend}, ${used}, '${at}')`,
    ),
  );

const creditsAt = async (userId: string, at: string) =>
  Number(
    await sql(
      `select credits_left from public.ai_credit_balance('${userId}', '${at}')`,
    ),
  );

const grant = (userId: string, credits: number) =>
  sql(
    `insert into public.ai_credit_ledger (user_id, kind, credits) values ('${userId}', 'grant', ${credits})`,
  );

// Settled attempts, ten minutes apart so no minute limit applies. One block, to start psql once.
const attempts = (
  userId: string,
  from: string,
  times: number,
  spend: boolean,
) =>
  sql(`do $$
    declare v_id uuid; v_at timestamptz;
    begin
      for i in 0..${times - 1} loop
        v_at := timestamptz '${from}' + i * interval '10 minutes';
        select reservation_id into v_id
          from public.reserve_ai_credit_at('${userId}', ${NEURONS}, ${BUDGET}, v_at);
        perform public.settle_ai_credit_at(v_id, ${spend}, 10, v_at);
      end loop;
    end $$`);

const plus = (at: string, seconds: number) =>
  new Date(Date.parse(at) + seconds * 1000).toISOString();

// The budget is shared by every Host, so each test takes its own far-future year. Rows outlive a run.
const fakeYear = () => crypto.randomInt(2100, 9000);

describe('T36 (#588): AI Credits, attempt limits and the Neuron budget', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  let platformAdmin: TestUserContext;

  const newHost = async (approved = true) => {
    const host = await registry.createUser({ label: 't36-host' });
    await createStudio(host, {
      approvedBy: approved ? platformAdmin : undefined,
    });
    return host;
  };

  const reserve = (userId: string, neurons = NEURONS, budget = BUDGET) =>
    admin.rpc('reserve_ai_credit', {
      p_user_id: userId,
      p_reserve_neurons: neurons,
      p_daily_neuron_budget: budget,
    });
  const settle = (id: string, spendCredit: boolean) =>
    admin.rpc('settle_ai_credit', {
      p_reservation_id: id,
      p_neurons_used: 40.5,
      p_spend_credit: spendCredit,
    });
  const mine = async (host: TestUserContext) => {
    const { data, error } = await host.client.rpc('my_ai_credits');
    expect(error).toBeNull();
    return data![0];
  };

  beforeAll(async () => {
    platformAdmin = await registry.createUser({
      label: 't36-admin',
      isAdmin: true,
    });
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('spends a credit, and refunds one when no date was found', async () => {
    const host = await newHost();
    expect(await mine(host)).toMatchObject({
      credits_left: 10,
      monthly_total: 10,
      granted_left: 0,
    });

    const first = await reserve(host.id);
    expect(first.error).toBeNull();
    expect(first.data![0].credits_left).toBe(9);
    const spent = await settle(first.data![0].reservation_id, true);
    expect(spent.data).toBe(9);

    const second = await reserve(host.id);
    expect(second.data![0].credits_left).toBe(8);
    const refunded = await settle(second.data![0].reservation_id, false);
    expect(refunded.data).toBe(9);
    expect((await mine(host)).credits_left).toBe(9);
  });

  it('ignores a second settle', async () => {
    const host = await newHost();
    const { data } = await reserve(host.id);
    const id = data![0].reservation_id;
    await settle(id, false);

    const again = await settle(id, true);
    expect(again.error).toBeNull();
    expect(again.data).toBe(10);
    const row = await admin
      .from('ai_credit_ledger')
      .select('credit_spent, neurons_used')
      .eq('id', id)
      .single();
    expect(row.data).toEqual({ credit_spent: false, neurons_used: 40.5 });
  });

  it('refuses a Host whose Studio is not approved', async () => {
    const host = await newHost(false);
    const { error } = await reserve(host.id);
    expect(error?.message).toBe('studio_not_approved');
    const rows = await admin
      .from('ai_credit_ledger')
      .select('id')
      .eq('user_id', host.id);
    expect(rows.data).toEqual([]);
  });

  it('uses the monthly credits first, keeps unused grants and resets at Bangkok midnight', async () => {
    const host = await newHost();
    const year = fakeYear();
    // 31 March in Bangkok; April starts at 17:00 UTC
    await attempts(host.id, `${year}-03-31T10:00:00Z`, 10, true);
    const lastSecond = `${year}-03-31T16:59:59Z`;
    await expect(reserveAt(host.id, lastSecond)).rejects.toThrow(
      /no_ai_credits/,
    );
    expect(await creditsAt(host.id, `${year}-03-31T17:00:00Z`)).toBe(10);
    await expect(
      sql(
        `select reset_date from public.ai_credit_balance('${host.id}', '${lastSecond}')`,
      ),
    ).resolves.toBe(`${year}-04-01`);

    await grant(host.id, 3);
    expect(await creditsAt(host.id, lastSecond)).toBe(3);
    await attempts(host.id, `${year}-03-31T13:00:00Z`, 1, true);
    expect(await creditsAt(host.id, lastSecond)).toBe(2);

    // April: 10 new, the 2 unused grants carry over, no unused monthly credit does
    expect(await creditsAt(host.id, `${year}-04-10T10:00:00Z`)).toBe(12);
    await attempts(host.id, `${year}-04-10T10:00:00Z`, 11, true);
    expect(await creditsAt(host.id, `${year}-04-11T10:00:00Z`)).toBe(1);
    expect(await creditsAt(host.id, `${year}-05-10T10:00:00Z`)).toBe(11);
  });

  it('allows 3 attempts per minute, refunded ones included', async () => {
    const host = await newHost();
    const at = `${fakeYear()}-06-10T05:00:00Z`;
    for (let i = 0; i < 3; i += 1) {
      const { id } = await reserveAt(host.id, plus(at, i));
      await settleAt(id, plus(at, i), false);
    }
    await expect(reserveAt(host.id, plus(at, 59))).rejects.toThrow(
      /ai_minute_limit/,
    );
    await expect(reserveAt(host.id, plus(at, 60))).resolves.toMatchObject({
      left: 9,
    });
  });

  it('allows 20 attempts per Bangkok day, refunded ones included', async () => {
    const host = await newHost();
    const year = fakeYear();
    await attempts(host.id, `${year}-06-10T10:00:00Z`, 20, false);
    // 23:59:59 in Bangkok, then 00:00 the next day
    await expect(reserveAt(host.id, `${year}-06-10T16:59:59Z`)).rejects.toThrow(
      /ai_day_limit/,
    );
    await expect(
      reserveAt(host.id, `${year}-06-10T17:00:00Z`),
    ).resolves.toMatchObject({ left: 9 });
  });

  it('refuses a request past the Neuron budget at no cost, and resets at 00:00 UTC', async () => {
    const [first, second] = [await newHost(), await newHost()];
    const year = fakeYear();
    const reservation = await reserveAt(
      first.id,
      `${year}-07-10T10:00:00Z`,
      600,
      1000,
    );

    await expect(
      reserveAt(second.id, `${year}-07-10T11:00:00Z`, 401, 1000),
    ).rejects.toThrow(/ai_budget_exhausted/);
    expect(await creditsAt(second.id, `${year}-07-10T11:00:00Z`)).toBe(10);

    // Settled: the Neurons used count, not the reservation
    await settleAt(reservation.id, `${year}-07-10T10:00:30Z`, true, 100);
    await reserveAt(second.id, `${year}-07-10T11:00:00Z`, 900, 1000);

    // Bangkok midnight is not a reset
    await expect(
      reserveAt(second.id, `${year}-07-10T17:00:00Z`, 1, 1000),
    ).rejects.toThrow(/ai_budget_exhausted/);
    await expect(
      reserveAt(second.id, `${year}-07-10T23:59:59Z`, 1, 1000),
    ).rejects.toThrow(/ai_budget_exhausted/);
    await reserveAt(second.id, `${year}-07-11T00:00:00Z`, 1000, 1000);
  });

  it('counts a call that crosses 00:00 UTC on the new day too', async () => {
    const [first, second] = [await newHost(), await newHost()];
    const year = fakeYear();
    const refused = (at: string, neurons: number) =>
      expect(reserveAt(second.id, at, neurons, 1000)).rejects.toThrow(
        /ai_budget_exhausted/,
      );

    // In flight at the reset, until it expires
    await reserveAt(first.id, `${year}-07-10T23:59:59Z`, 600, 1000);
    await refused(`${year}-07-10T23:59:59Z`, 401);
    await refused(`${year}-07-11T00:00:00Z`, 401);
    await reserveAt(second.id, `${year}-07-11T00:05:00Z`, 1000, 1000);

    // Settled after the reset: the Neurons used count on both days
    const { id } = await reserveAt(
      first.id,
      `${year}-08-10T23:59:00Z`,
      600,
      1000,
    );
    await settleAt(id, `${year}-08-11T00:00:30Z`, true, 500);
    await refused(`${year}-08-10T23:59:30Z`, 501);
    await refused(`${year}-08-11T00:10:00Z`, 501);
    await reserveAt(second.id, `${year}-08-11T00:10:00Z`, 500, 1000);
  });

  it('keeps the reservation counted when a settle leaves out the usage', async () => {
    const host = await newHost();
    // Far above what the other tests reserve today
    const huge = 1_000_000_000;
    const { data } = await reserve(host.id, huge, 2 * huge);
    const id = data![0].reservation_id;
    try {
      const settled = await admin.rpc('settle_ai_credit', {
        p_reservation_id: id,
        p_spend_credit: false,
      });
      expect(settled.error).toBeNull();
      const next = await reserve(host.id, NEURONS, huge);
      expect(next.error?.message).toBe('ai_budget_exhausted');
    } finally {
      // Today's budget on a reused database must not stay used up
      await sql(`delete from public.ai_credit_ledger where id = '${id}'`);
    }
  });

  it('shows no credits without an approved Studio', async () => {
    const noStudio = await registry.createUser({ label: 't36-user' });
    for (const user of [noStudio, await newHost(false)]) {
      const { data, error } = await user.client.rpc('my_ai_credits');
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  });

  it('returns the credit of an unsettled reservation, but keeps its Neurons', async () => {
    const host = await newHost();
    const at = `${fakeYear()}-08-10T10:00:00Z`;
    const { id } = await reserveAt(host.id, at, 600, 1000);
    expect(await creditsAt(host.id, plus(at, 299))).toBe(9);
    expect(await creditsAt(host.id, plus(at, 300))).toBe(10);
    await expect(reserveAt(host.id, plus(at, 3600), 401, 1000)).rejects.toThrow(
      /ai_budget_exhausted/,
    );

    // A settle after the timeout records the Neurons and charges nothing
    expect(await settleAt(id, plus(at, 301), true, 'null')).toBe(10);
    await expect(
      sql(
        `select credit_spent, neurons_used, settled_at is not null from public.ai_credit_ledger where id = '${id}'`,
      ),
    ).resolves.toBe('f||t');
    // Unknown usage keeps the reservation counted
    await expect(reserveAt(host.id, plus(at, 3600), 401, 1000)).rejects.toThrow(
      /ai_budget_exhausted/,
    );
  });

  it('keeps the Neurons of a deleted User counted', async () => {
    const [gone, other] = [await newHost(), await newHost()];
    const at = `${fakeYear()}-09-10T10:00:00Z`;
    await reserveAt(gone.id, at, 600, 1000);
    const deleted = await admin.auth.admin.deleteUser(gone.id);
    expect(deleted.error).toBeNull();
    await expect(reserveAt(other.id, at, 401, 1000)).rejects.toThrow(
      /ai_budget_exhausted/,
    );
  });

  it('refuses a missing, zero or negative amount', async () => {
    const host = await newHost();
    for (const bad of [null, 0, -1, 'NaN', 'Infinity']) {
      const value = bad as number;
      for (const { error } of [
        await reserve(host.id, value, BUDGET),
        await reserve(host.id, NEURONS, value),
      ]) {
        expect(error?.message).toBe('invalid_argument');
      }
    }
    const { data } = await reserve(host.id);
    for (const bad of [-1, 'NaN']) {
      const { error } = await admin.rpc('settle_ai_credit', {
        p_reservation_id: data![0].reservation_id,
        p_neurons_used: bad,
        p_spend_credit: true,
      });
      expect(error?.message).toBe('invalid_argument');
    }
    const unknown = await settle(crypto.randomUUID(), true);
    expect(unknown.error?.message).toBe('reservation_not_found');
  });

  it('lets only 3 of 8 parallel requests through the API', async () => {
    const host = await newHost();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => reserve(host.id)),
    );
    expect(results.filter((r) => !r.error)).toHaveLength(3);
    expect(results.filter((r) => r.error).map((r) => r.error!.message)).toEqual(
      Array(5).fill('ai_minute_limit'),
    );
  });

  // The second call starts while the first transaction is open, so only a lock can stop it
  async function race(first: string, second: string) {
    const holder = await openTransaction(first);
    const waiter = await openTransaction('select 1');
    const outcome = waiter.run(second).then(
      () => 'allowed',
      (error: Error) => error.message,
    );
    try {
      await expect
        .poll(() => holder.isBlockingSomeone(), { timeout: 10_000 })
        .toBe(true);
    } finally {
      await holder.commit();
    }
    const result = await outcome;
    await waiter.commit();
    return result;
  }

  it('cannot spend the last credit twice in parallel', async () => {
    const host = await newHost();
    const year = fakeYear();
    await attempts(host.id, `${year}-10-10T10:00:00Z`, 9, true);
    const at = `${year}-10-11T10:00:00Z`;
    await expect(
      race(reserveSql(host.id, at), reserveSql(host.id, at)),
    ).resolves.toMatch(/no_ai_credits/);
  });

  it('cannot pass the budget with two Hosts in parallel', async () => {
    const [first, second] = [await newHost(), await newHost()];
    const at = `${fakeYear()}-11-10T10:00:00Z`;
    await expect(
      race(
        reserveSql(first.id, at, 600, 1000),
        reserveSql(second.id, at, 600, 1000),
      ),
    ).resolves.toMatch(/ai_budget_exhausted/);
  });

  it('lets a User read only their own rows and write nothing', async () => {
    const [host, other] = [await newHost(), await newHost()];
    const { data } = await reserve(host.id);
    const id = data![0].reservation_id;

    const own = await host.client.from('ai_credit_ledger').select('id');
    expect(own.data).toEqual([{ id }]);
    const theirs = await other.client.from('ai_credit_ledger').select('id');
    expect(theirs.data).toEqual([]);

    for (const client of [host.client, createAnonClient()]) {
      const calls = [
        client.rpc('reserve_ai_credit', {
          p_user_id: host.id,
          p_reserve_neurons: NEURONS,
          p_daily_neuron_budget: BUDGET,
        }),
        client.rpc('settle_ai_credit', {
          p_reservation_id: id,
          p_neurons_used: 0,
          p_spend_credit: false,
        }),
        client
          .from('ai_credit_ledger')
          .insert({ user_id: host.id, kind: 'grant', credits: 100 }),
        client
          .from('ai_credit_ledger')
          .update({ credit_spent: false })
          .eq('id', id),
        client.from('ai_credit_ledger').delete().eq('id', id),
      ];
      for (const { error } of await Promise.all(calls)) {
        expect(error?.code).toBe('42501');
      }
    }
    const anonRead = await createAnonClient().rpc('my_ai_credits');
    expect(anonRead.error?.code).toBe('42501');

    // No API role can choose the time
    const at = '2100-01-01T00:00:00Z';
    for (const client of [admin, host.client]) {
      const calls = [
        client.rpc('reserve_ai_credit_at', {
          p_user_id: host.id,
          p_reserve_neurons: NEURONS,
          p_daily_neuron_budget: BUDGET,
          p_now: at,
        }),
        client.rpc('settle_ai_credit_at', {
          p_reservation_id: id,
          p_neurons_used: 0,
          p_spend_credit: false,
          p_now: at,
        }),
        client.rpc('ai_credit_balance', { p_user_id: host.id, p_now: at }),
      ];
      for (const { error } of await Promise.all(calls)) {
        expect(error?.code).toBe('42501');
      }
    }
  });
});
