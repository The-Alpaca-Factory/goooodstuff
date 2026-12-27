import path from 'node:path';
import { unstable_startWorker as startWorker } from 'wrangler';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { allowLoopbackSockets } from '../helpers/socketGuard';

// ADR 0024: a Durable Object exists only in the Worker runtime (workerd), not in Node
let worker: Awaited<ReturnType<typeof startWorker>>;

beforeAll(async () => {
  allowLoopbackSockets();
  worker = await startWorker({
    config: path.resolve(__dirname, 'taskRunnerRuntime/wrangler.jsonc'),
    dev: {
      inspector: false,
      persist: false,
      server: { port: 0 },
      logLevel: 'error',
    },
  });
  await worker.ready;
}, 60_000);

afterAll(async () => {
  await worker?.dispose();
});

interface State {
  calls: { name: string; args: Record<string, unknown> }[];
  modelStarted: boolean;
  modelStopped: boolean;
}

const call = (route: string, init?: Parameters<typeof worker.fetch>[1]) =>
  worker.fetch(`http://localhost${route}`, init);
const state = async () => (await (await call('/state')).json()) as State;

async function importRequest(text: string) {
  return {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${await (await call('/token')).text()}`,
    },
    body: JSON.stringify({ kind: 'text', text }),
  };
}

it('refuses a call that names no known task', async () => {
  const res = await call('/unknown-task', {
    method: 'POST',
    headers: { 'X-Task-User': 'host-1' },
    body: 'work',
  });
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ ok: false, error: 'Unknown task' });
}, 60_000);

it('runs an import in the object, for the signed-in User', async () => {
  const res = await call(
    '/api/schedule-import',
    await importRequest('Open Studio'),
  );
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, outcome: 'no_schedule' });
  const { calls } = await state();
  expect(calls.map(({ name }) => name)).toEqual([
    'reserve_ai_credit',
    'settle_ai_credit',
  ]);
  expect(calls[0].args.p_user_id).toBe('host-1');
}, 60_000);

it('stops the model and returns the credit when the Host cancels', async () => {
  const before = (await state()).calls.length;
  const init = await importRequest('slow');
  await call('/api/schedule-import', {
    ...init,
    headers: { ...init.headers, 'X-Test-Cancel': 'true' },
  });
  await vi.waitFor(
    async () => expect((await state()).calls).toHaveLength(before + 2),
    { timeout: 10_000 },
  );
  const { calls, modelStopped } = await state();
  expect(modelStopped).toBe(true);
  expect(calls.at(-1)).toMatchObject({
    name: 'settle_ai_credit',
    args: { p_spend_credit: false },
  });
}, 60_000);
