import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../../worker/api';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';
import { isSlipCheckEnabled } from '../../../worker/slipCheckFlag';
import type { Env } from '../../../worker/types';

const queue = { send: async () => {} };

function envWith(vars: Record<string, unknown>): Env {
  return vars as unknown as Env;
}

function flagsReply(enabled: boolean) {
  return new Response(
    JSON.stringify({
      flags: { 'slip-check': { key: 'slip-check', enabled } },
      errorsWhileComputingFlags: false,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

beforeEach(() => {
  clearFeatureFlagCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('isSlipCheckEnabled (Worker)', () => {
  it('is on when the flag is on and the queue is bound', async () => {
    const env = envWith({
      FLAG_OVERRIDES: 'slip-check=true',
      SLIP_CHECK_QUEUE: queue,
    });
    expect(await isSlipCheckEnabled(env, undefined, 'guest-1')).toBe(true);
  });

  it('is off when the flag is off', async () => {
    const env = envWith({ SLIP_CHECK_QUEUE: queue });
    expect(await isSlipCheckEnabled(env, undefined, 'guest-1')).toBe(false);
  });

  it('is off without the queue binding, even with the flag on', async () => {
    const env = envWith({ FLAG_OVERRIDES: 'slip-check=true' });
    expect(await isSlipCheckEnabled(env, undefined, 'guest-1')).toBe(false);
  });

  it('asks PostHog for the Guest who made the request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(flagsReply(true));
    vi.stubGlobal('fetch', fetchMock);
    const env = envWith({
      POSTHOG_KEY: 'phc_test',
      ENVIRONMENT: 'dev',
      SLIP_CHECK_QUEUE: queue,
    });
    expect(await isSlipCheckEnabled(env, undefined, 'guest-1')).toBe(true);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.distinct_id).toBe('guest-1');
    expect(body.flag_keys_to_evaluate).toContain('slip-check');
  });

  it('is off when PostHog says off', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(flagsReply(false)));
    const env = envWith({
      POSTHOG_KEY: 'phc_test',
      ENVIRONMENT: 'dev',
      SLIP_CHECK_QUEUE: queue,
    });
    expect(await isSlipCheckEnabled(env, undefined, 'guest-1')).toBe(false);
  });

  it('is off when PostHog cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const env = envWith({
      POSTHOG_KEY: 'phc_test',
      ENVIRONMENT: 'dev',
      SLIP_CHECK_QUEUE: queue,
    });
    expect(await isSlipCheckEnabled(env, undefined, 'guest-1')).toBe(false);
  });

  it('ignores FLAG_OVERRIDES in production', async () => {
    const env = envWith({
      ENVIRONMENT: 'production',
      FLAG_OVERRIDES: 'slip-check=true',
      SLIP_CHECK_QUEUE: queue,
    });
    expect(await isSlipCheckEnabled(env, undefined, 'guest-1')).toBe(false);
  });
});

describe('GET /api/slip-check/status', () => {
  it('is gone: the browser reads slip-check from /api/flags', async () => {
    const res = await app.request(
      '/api/slip-check/status',
      {},
      envWith({ SLIP_CHECK_QUEUE: queue }),
    );
    expect(res.status).toBe(404);
  });
});
