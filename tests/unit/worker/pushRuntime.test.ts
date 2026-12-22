import path from 'node:path';
import { unstable_startWorker as startWorker } from 'wrangler';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { allowLoopbackSockets } from '../helpers/socketGuard';

// ADR 0016: the push library must work in the Worker runtime (workerd), not only in Node
let worker: Awaited<ReturnType<typeof startWorker>>;

beforeAll(async () => {
  allowLoopbackSockets();
  worker = await startWorker({
    config: path.resolve(__dirname, 'runtime/wrangler.jsonc'),
    dev: {
      inspector: false,
      server: { port: 0 },
      logLevel: 'error',
    },
  });
  await worker.ready;
}, 60_000);

afterAll(async () => {
  await worker?.dispose();
});

it('decrypts in workerd the message the push library made for a test subscription', async () => {
  const res = await worker.fetch('http://localhost/');
  const body = (await res.json()) as {
    plaintext: string;
    headers: Record<string, string>;
  };
  expect(JSON.parse(body.plaintext)).toEqual({
    title: 'Booking confirmed',
    path: '/bookings',
    tag: 't',
  });
  expect(body.headers['content-encoding']).toBe('aes128gcm');
  expect(body.headers.authorization).toMatch(/^vapid t=.+, k=.+$/);
}, 60_000);
