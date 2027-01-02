import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../../worker/api';
import { clearFeatureFlagCache } from '../../../worker/featureFlags';
import type { Env } from '../../../worker/types';

vi.mock('../../../worker/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../worker/auth')>();
  return {
    ...actual,
    verifyAccessToken: vi.fn(async (token: string) =>
      token === 'good-token' ? 'user-1' : null,
    ),
  };
});

const env = {
  POSTHOG_KEY: 'phc_test',
  ENVIRONMENT: 'dev',
  SUPABASE_URL: 'https://example.supabase.co',
} as Env;

function stubPostHog() {
  const calls: { distinct_id: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/flags/')) {
        calls.push(JSON.parse(init?.body as string));
        return new Response(
          JSON.stringify({
            flags: {
              'ai-schedule-import': { enabled: true },
              'internal-only': { enabled: true },
            },
          }),
        );
      }
      return new Response('{}');
    }),
  );
  return calls;
}

beforeEach(() => {
  clearFeatureFlagCache();
  vi.unstubAllGlobals();
});

describe('GET /api/flags', () => {
  it('answers a logged-out visitor as anonymous with only registered keys', async () => {
    const calls = stubPostHog();
    const res = await app.request('/api/flags', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      'ai-schedule-import': true,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
    expect(calls[0].distinct_id).toBe('anonymous');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('evaluates a signed-in user by their id', async () => {
    const calls = stubPostHog();
    const res = await app.request(
      '/api/flags',
      { headers: { Authorization: 'Bearer good-token' } },
      env,
    );
    expect(res.status).toBe(200);
    expect(calls[0].distinct_id).toBe('user-1');
  });

  it('treats an invalid or expired token as anonymous, never an error', async () => {
    const calls = stubPostHog();
    const res = await app.request(
      '/api/flags',
      { headers: { Authorization: 'Bearer expired-token' } },
      env,
    );
    expect(res.status).toBe(200);
    expect(calls[0].distinct_id).toBe('anonymous');
  });

  it('returns all flags off when PostHog is not configured', async () => {
    const res = await app.request('/api/flags', {}, {} as Env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      'ai-schedule-import': false,
      'slip-check': false,
      'thai-language': false,
      'line-sign-in': false,
      'facebook-sign-in': false,
      'venue-pin': false,
    });
  });

  it('rejects other methods with 405', async () => {
    const res = await app.request('/api/flags', { method: 'POST' }, env);
    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('GET');
  });
});
