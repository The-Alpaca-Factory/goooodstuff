import path from 'node:path';
import { unstable_startWorker as startWorker } from 'wrangler';
import { afterAll, beforeAll, expect, it } from 'vitest';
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

it('refuses a call that names no task, reached through ctx.exports', async () => {
  const res = await worker.fetch('http://localhost/', {
    method: 'POST',
    body: 'work',
  });
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ ok: false, error: 'Unknown task' });
}, 60_000);
