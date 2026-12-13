import { describe, expect, it } from 'vitest';
import { app } from '../../../worker/api';
import type { Env } from '../../../worker/types';

const queue = { send: async () => {} };

function envWith(vars: Record<string, unknown>): Env {
  return vars as unknown as Env;
}

describe('GET /api/slip-check/status', () => {
  it('returns enabled true when the flag is on and the queue is bound', async () => {
    const env = envWith({
      SLIP_CHECK_ENABLED: 'true',
      SLIP_CHECK_QUEUE: queue,
    });
    const res = await app.request('/api/slip-check/status', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enabled: true });
  });

  it('returns enabled false when the flag is off', async () => {
    const env = envWith({
      SLIP_CHECK_ENABLED: 'false',
      SLIP_CHECK_QUEUE: queue,
    });
    const res = await app.request('/api/slip-check/status', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enabled: false });
  });

  it('returns enabled false when the flag is unset', async () => {
    const res = await app.request('/api/slip-check/status', {}, envWith({}));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enabled: false });
  });

  it('needs no Authorization header', async () => {
    const env = envWith({
      SLIP_CHECK_ENABLED: 'true',
      SLIP_CHECK_QUEUE: queue,
    });
    const req = new Request('http://localhost/api/slip-check/status');
    expect(req.headers.has('Authorization')).toBe(false);
    const res = await app.request(req, undefined, env);
    expect(res.status).toBe(200);
  });

  it('returns 404 for a POST to the path', async () => {
    const env = envWith({
      SLIP_CHECK_ENABLED: 'true',
      SLIP_CHECK_QUEUE: queue,
    });
    const res = await app.request(
      '/api/slip-check/status',
      { method: 'POST' },
      env,
    );
    expect(res.status).toBe(404);
  });
});
