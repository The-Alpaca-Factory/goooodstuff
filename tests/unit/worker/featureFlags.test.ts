import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ANONYMOUS_DISTINCT_ID,
  FLAGS_CACHE_MAX_ENTRIES,
  FLAGS_CACHE_TTL_MS,
  FLAGS_URL,
  clearFeatureFlagCache,
  evaluateFlags,
  parseFlagOverrides,
} from '../../../worker/featureFlags';
import type { Env } from '../../../worker/types';

const devEnv = { POSTHOG_KEY: 'phc_test', ENVIRONMENT: 'dev' } as Env;

function flagsResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

const enabledResponse = () =>
  flagsResponse({
    flags: {
      'ai-schedule-import': { key: 'ai-schedule-import', enabled: true },
    },
    errorsWhileComputingFlags: false,
  });

function flagsCalls(doFetch: ReturnType<typeof vi.fn>) {
  return doFetch.mock.calls.filter(([url]) => url === FLAGS_URL);
}

function captureCalls(doFetch: ReturnType<typeof vi.fn>) {
  return doFetch.mock.calls
    .filter(([url]) => url === 'https://eu.i.posthog.com/capture/')
    .map(([, init]) => JSON.parse((init as RequestInit).body as string));
}

beforeEach(() => clearFeatureFlagCache());
afterEach(() => vi.useRealTimers());

describe('evaluateFlags', () => {
  it('returns the PostHog answer for each registered flag', async () => {
    const doFetch = vi.fn(async () => enabledResponse());
    const flags = await evaluateFlags(devEnv, undefined, 'user-1', {
      fetch: doFetch as typeof fetch,
    });
    expect(flags).toEqual({
      'ai-schedule-import': true,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
  });

  it('sends only the distinct id and the environment', async () => {
    const doFetch = vi.fn(async () => enabledResponse());
    await evaluateFlags(devEnv, undefined, 'user-1', {
      fetch: doFetch as typeof fetch,
    });
    const [, init] = flagsCalls(doFetch)[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({
      api_key: 'phc_test',
      distinct_id: 'user-1',
      person_properties: { environment: 'dev' },
      flag_keys_to_evaluate: [
        'ai-schedule-import',
        'slip-check',
        'thai-language',
        'line-sign-in',
        'facebook-sign-in',
        'venue-pin',
      ],
      geoip_disable: true,
    });
  });

  it('ignores flags that are not registered', async () => {
    const doFetch = vi.fn(async () =>
      flagsResponse({
        flags: {
          'ai-schedule-import': { enabled: false },
          'internal-only': { enabled: true },
        },
      }),
    );
    const flags = await evaluateFlags(devEnv, undefined, 'user-1', {
      fetch: doFetch as typeof fetch,
    });
    expect(flags).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
  });

  it('is off and silent without a PostHog key', async () => {
    const doFetch = vi.fn();
    const flags = await evaluateFlags({} as Env, undefined, 'user-1', {
      fetch: doFetch as typeof fetch,
    });
    expect(flags).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
    expect(doFetch).not.toHaveBeenCalled();
  });

  it.each([
    ['http_error', () => flagsResponse({ error: 'boom' }, 500)],
    ['invalid_response', () => new Response('not json')],
    [
      'errors_while_computing',
      () =>
        flagsResponse({
          flags: { 'ai-schedule-import': { enabled: true } },
          errorsWhileComputingFlags: true,
        }),
    ],
    [
      'quota_limited',
      () =>
        flagsResponse({
          flags: { 'ai-schedule-import': { enabled: true } },
          quotaLimited: ['feature_flags'],
        }),
    ],
  ])('fails closed and reports %s', async (reason, respond) => {
    const doFetch = vi.fn(async (url: string) =>
      url === FLAGS_URL ? respond() : new Response('{}'),
    );
    const flags = await evaluateFlags(devEnv, undefined, 'user-1', {
      fetch: doFetch as unknown as typeof fetch,
    });
    expect(flags).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
    const [event] = captureCalls(doFetch);
    expect(event).toMatchObject({
      event: 'feature_flags_failed',
      distinct_id: 'goooodstuff-worker',
      properties: { reason, environment: 'dev' },
    });
    expect(JSON.stringify(event)).not.toContain('user-1');
  });

  it('fails closed and reports a network error', async () => {
    const doFetch = vi.fn(async (url: string) => {
      if (url === FLAGS_URL) throw new Error('offline');
      return new Response('{}');
    });
    const flags = await evaluateFlags(devEnv, undefined, 'user-1', {
      fetch: doFetch as unknown as typeof fetch,
    });
    expect(flags).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
    expect(captureCalls(doFetch)[0].properties.reason).toBe('network');
  });

  it('fails closed and reports a timeout', async () => {
    const doFetch = vi.fn((url: string, init?: RequestInit) => {
      if (url !== FLAGS_URL) return Promise.resolve(new Response('{}'));
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('aborted', 'AbortError')),
        );
      });
    });
    const flags = await evaluateFlags(devEnv, undefined, 'user-1', {
      fetch: doFetch as unknown as typeof fetch,
      timeoutMs: 5,
    });
    expect(flags).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
    expect(captureCalls(doFetch)[0].properties.reason).toBe('timeout');
  });

  it('caches the answer for 60 seconds per distinct id', async () => {
    let now = 1_000;
    const doFetch = vi.fn(async () => enabledResponse());
    const deps = { fetch: doFetch as typeof fetch, now: () => now };
    await evaluateFlags(devEnv, undefined, 'user-1', deps);
    await evaluateFlags(devEnv, undefined, 'user-1', deps);
    expect(flagsCalls(doFetch)).toHaveLength(1);

    await evaluateFlags(devEnv, undefined, 'user-2', deps);
    expect(flagsCalls(doFetch)).toHaveLength(2);

    now += FLAGS_CACHE_TTL_MS;
    await evaluateFlags(devEnv, undefined, 'user-1', deps);
    expect(flagsCalls(doFetch)).toHaveLength(3);
  });

  it('drops the oldest entry when the cache is full', async () => {
    const doFetch = vi.fn(async () => enabledResponse());
    const deps = { fetch: doFetch as typeof fetch, now: () => 0 };
    for (let i = 0; i <= FLAGS_CACHE_MAX_ENTRIES; i += 1) {
      await evaluateFlags(devEnv, undefined, `user-${i}`, deps);
    }
    await evaluateFlags(devEnv, undefined, 'user-1', deps);
    expect(flagsCalls(doFetch)).toHaveLength(FLAGS_CACHE_MAX_ENTRIES + 1);
    await evaluateFlags(devEnv, undefined, 'user-0', deps);
    expect(flagsCalls(doFetch)).toHaveLength(FLAGS_CACHE_MAX_ENTRIES + 2);
  });

  it('applies FLAG_OVERRIDES outside production', async () => {
    const env = {
      ENVIRONMENT: 'dev',
      FLAG_OVERRIDES: 'ai-schedule-import=true',
    } as unknown as Env;
    const flags = await evaluateFlags(env, undefined, ANONYMOUS_DISTINCT_ID);
    expect(flags).toEqual({
      'ai-schedule-import': true,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
  });

  it('applies FLAG_OVERRIDES in a local run with no environment', async () => {
    const env = { FLAG_OVERRIDES: 'ai-schedule-import=true' } as unknown as Env;
    const flags = await evaluateFlags(env, undefined, ANONYMOUS_DISTINCT_ID);
    expect(flags).toEqual({
      'ai-schedule-import': true,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
  });

  it('ignores FLAG_OVERRIDES in production', async () => {
    const doFetch = vi.fn(async () =>
      flagsResponse({ flags: { 'ai-schedule-import': { enabled: false } } }),
    );
    const env = {
      POSTHOG_KEY: 'phc_test',
      ENVIRONMENT: 'production',
      FLAG_OVERRIDES: 'ai-schedule-import=true',
    } as unknown as Env;
    const flags = await evaluateFlags(env, undefined, 'user-1', {
      fetch: doFetch as typeof fetch,
    });
    expect(flags).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
  });
});

describe('parseFlagOverrides', () => {
  it('reads true and false and skips anything else', () => {
    expect(
      parseFlagOverrides(' ai-schedule-import = true , unknown=true, bad'),
    ).toEqual({ 'ai-schedule-import': true });
    expect(parseFlagOverrides('ai-schedule-import=false')).toEqual({
      'ai-schedule-import': false,
    });
    expect(parseFlagOverrides('ai-schedule-import=yes')).toEqual({});
    expect(parseFlagOverrides(undefined)).toEqual({});
  });
});
