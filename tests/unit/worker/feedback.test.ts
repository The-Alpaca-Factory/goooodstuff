import { describe, expect, it, vi } from 'vitest';
import {
  FEEDBACK_QUESTION_ID,
  FEEDBACK_SURVEY_ID,
  SITEVERIFY_URL,
  handleFeedback,
  type FeedbackDeps,
} from '../../../worker/routes/feedback';
import type { Env } from '../../../worker/types';

const IP = '203.0.113.77';

type Captured = { url: string; body: Record<string, unknown> };

function setup(
  opts: {
    secret?: string | undefined;
    siteverify?: unknown;
    siteverifyThrows?: boolean;
    userId?: string | null;
    role?: 'guest' | 'host';
    limit?: (key: string) => boolean;
    posthogKey?: string;
  } = {},
) {
  const captured: Captured[] = [];
  const siteverifyCalls: URLSearchParams[] = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === SITEVERIFY_URL) {
        if (opts.siteverifyThrows) throw new Error('network');
        siteverifyCalls.push(init?.body as URLSearchParams);
        return Response.json(opts.siteverify ?? { success: true });
      }
      captured.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response('{}');
    },
  );
  const pending: Promise<unknown>[] = [];
  const limitKeys: string[] = [];
  const env = {
    TURNSTILE_SECRET_KEY: 'secret' in opts ? opts.secret : 'test-secret',
    POSTHOG_KEY: opts.posthogKey ?? 'phc_test',
    ENVIRONMENT: 'dev',
    RELEASE: 'abc123',
    SUPABASE_URL: 'https://proj.supabase.co',
    FEEDBACK_RATE_LIMITER: {
      limit: async ({ key }: { key: string }) => {
        limitKeys.push(key);
        return { success: !(opts.limit?.(key) ?? false) };
      },
    },
  } as unknown as Env;
  const deps: FeedbackDeps = {
    fetch: fetchMock as unknown as typeof fetch,
    waitUntil: (p) => void pending.push(p),
    randomId: () => 'anon-uuid',
    verifyToken: async () => (opts.userId === undefined ? null : opts.userId),
    lookupRole: async () => opts.role ?? 'guest',
  };
  return {
    env,
    deps,
    captured,
    siteverifyCalls,
    limitKeys,
    pending,
    fetchMock,
  };
}

const validBody = {
  message: ' Great app ',
  honeypot: '',
  openDurationMs: 10_000,
  turnstileToken: 'tok',
  path: '/listings/yoga?utm=1',
  displayMode: 'standalone',
  analyticsConsent: false,
};

function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request('https://example.test/api/feedback', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'cf-connecting-ip': IP,
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function run(
  s: ReturnType<typeof setup>,
  body: unknown,
  headers?: Record<string, string>,
) {
  const res = await handleFeedback(req(body, headers), s.env, s.deps);
  await Promise.all(s.pending);
  return res;
}

describe('POST /api/feedback rejections', () => {
  it.each([
    ['empty message', { message: '   ' }],
    ['too-long message', { message: 'a'.repeat(1001) }],
    ['filled honeypot', { honeypot: 'bot' }],
    ['missing honeypot', { honeypot: undefined }],
    ['too fast', { openDurationMs: 2999 }],
    ['zero duration', { openDurationMs: 0 }],
    ['negative duration', { openDurationMs: -5000 }],
    ['NaN duration', { openDurationMs: 'NaN' }],
    ['string duration', { openDurationMs: '5000' }],
    ['huge duration', { openDurationMs: 86_400_001 }],
    ['missing duration', { openDurationMs: undefined }],
    ['the old openedAt field only', { openDurationMs: undefined, openedAt: 1 }],
    ['non-string message', { message: 42 }],
  ])('returns 400 invalid for %s', async (_name, patch) => {
    const s = setup();
    const res = await run(s, { ...validBody, ...patch });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid' });
    expect(s.captured).toHaveLength(0);
    expect(s.siteverifyCalls).toHaveLength(0);
  });

  it('returns 400 for a body that is not JSON', async () => {
    const s = setup();
    const res = await run(s, 'not json');
    expect(res.status).toBe(400);
  });

  it('accepts a submit exactly 3 seconds after opening', async () => {
    const s = setup();
    const res = await run(s, { ...validBody, openDurationMs: 3000 });
    expect(res.status).toBe(204);
  });

  it.each([
    ['missing token', { turnstileToken: '' }],
    ['non-string token', { turnstileToken: 5 }],
  ])('returns 403 for a %s without calling Siteverify', async (_n, patch) => {
    const s = setup();
    const res = await run(s, { ...validBody, ...patch });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'verification_failed' });
    expect(s.siteverifyCalls).toHaveLength(0);
    expect(s.captured).toHaveLength(0);
  });

  it('returns 403 when Siteverify says the token is invalid', async () => {
    const s = setup({ siteverify: { success: false } });
    const res = await run(s, validBody);
    expect(res.status).toBe(403);
    expect(s.captured).toHaveLength(0);
  });

  it('returns 403 when Siteverify cannot be reached', async () => {
    const s = setup({ siteverifyThrows: true });
    expect((await run(s, validBody)).status).toBe(403);
    expect(s.captured).toHaveLength(0);
  });

  it.each([undefined, '', '  '])(
    'returns 403 and never accepts unchecked when TURNSTILE_SECRET_KEY is %j',
    async (secret) => {
      const s = setup({ secret });
      const res = await run(s, validBody);
      expect(res.status).toBe(403);
      expect(s.siteverifyCalls).toHaveLength(0);
      expect(s.captured).toHaveLength(0);
    },
  );

  it('returns 429 when the IP is over the limit, before any other work', async () => {
    const s = setup({ limit: (key) => key === `ip:${IP}` });
    const res = await run(s, validBody);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: 'rate_limited' });
    expect(s.siteverifyCalls).toHaveLength(0);
    expect(s.captured).toHaveLength(0);
  });

  it('returns 429 when a signed-in user is over the per-user limit', async () => {
    const s = setup({ userId: 'u1', limit: (key) => key === 'user:u1' });
    const res = await run(s, validBody, { Authorization: 'Bearer t' });
    expect(res.status).toBe(429);
    expect(s.limitKeys).toEqual([`ip:${IP}`, 'user:u1']);
    expect(s.captured).toHaveLength(0);
  });

  it('fails closed with 503 when the rate limiter is not bound', async () => {
    const s = setup();
    delete (s.env as unknown as Record<string, unknown>).FEEDBACK_RATE_LIMITER;
    const res = await run(s, validBody);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'unavailable' });
    expect(s.siteverifyCalls).toHaveLength(0);
    expect(s.captured).toHaveLength(0);
  });

  it('does not use a per-user key for anonymous requests', async () => {
    const s = setup();
    await run(s, validBody);
    expect(s.limitKeys).toEqual([`ip:${IP}`]);
  });

  it('treats an invalid bearer token as anonymous', async () => {
    const s = setup({ userId: null });
    const res = await run(
      s,
      { ...validBody, analyticsConsent: true },
      { Authorization: 'Bearer bad' },
    );
    expect(res.status).toBe(204);
    expect(s.captured[0].body.distinct_id).toBe('anon-uuid');
    expect(s.captured[0].body.properties).not.toHaveProperty('role');
  });
});

describe('POST /api/feedback success', () => {
  it('returns 204, checks Turnstile and sends one survey event', async () => {
    const s = setup();
    const res = await run(s, validBody);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(s.siteverifyCalls[0].get('secret')).toBe('test-secret');
    expect(s.siteverifyCalls[0].get('response')).toBe('tok');
    expect(s.siteverifyCalls[0].has('remoteip')).toBe(false);
    expect(s.captured).toHaveLength(1);
    const { body } = s.captured[0];
    expect(body.event).toBe('survey sent');
    expect(body.properties).toMatchObject({
      $survey_id: FEEDBACK_SURVEY_ID,
      $survey_response: 'Great app',
      [`$survey_response_${FEEDBACK_QUESTION_ID}`]: 'Great app',
      path: '/listings/yoga',
      display_mode: 'standalone',
      environment: 'dev',
      release: 'abc123',
    });
  });

  it('masks booking IDs in the path and drops a non-path value', async () => {
    const a = setup();
    await run(a, { ...validBody, path: '/booking/abc-123/slip' });
    expect(a.captured[0].body.properties).toMatchObject({
      path: '/booking/:id/slip',
    });
    const b = setup();
    await run(b, { ...validBody, path: 'javascript:alert(1)' });
    expect(b.captured[0].body.properties).toMatchObject({ path: '' });
  });

  it('never puts the IP anywhere in the event or the Siteverify call', async () => {
    const s = setup({ userId: 'u1' });
    await run(
      s,
      { ...validBody, analyticsConsent: true },
      { Authorization: 'Bearer t', 'x-forwarded-for': IP },
    );
    expect(JSON.stringify(s.captured)).not.toContain(IP);
    expect(String(s.siteverifyCalls[0])).not.toContain(IP);
  });

  it('is a no-op for PostHog without a key, but still accepts', async () => {
    const s = setup({ posthogKey: '' });
    const res = await run(s, validBody);
    expect(res.status).toBe(204);
    expect(s.captured).toHaveLength(0);
  });
});

describe('POST /api/feedback identity', () => {
  it('uses the user ID when signed in with analytics consent', async () => {
    const s = setup({ userId: 'user-42', role: 'host' });
    await run(
      s,
      { ...validBody, analyticsConsent: true },
      { Authorization: 'Bearer t' },
    );
    const { body } = s.captured[0];
    expect(body.distinct_id).toBe('user-42');
    expect(body.properties).toMatchObject({
      role: 'host',
      $process_person_profile: true,
    });
  });

  it('uses a random ID but still sends the role when signed in without consent', async () => {
    const s = setup({ userId: 'user-42', role: 'guest' });
    await run(s, validBody, { Authorization: 'Bearer t' });
    const { body } = s.captured[0];
    expect(body.distinct_id).toBe('anon-uuid');
    expect(JSON.stringify(body)).not.toContain('user-42');
    expect(body.properties).toMatchObject({
      role: 'guest',
      $process_person_profile: false,
    });
  });

  it('is anonymous with no role when signed out, even if the body claims consent', async () => {
    const s = setup();
    await run(s, { ...validBody, analyticsConsent: true });
    const { body } = s.captured[0];
    expect(body.distinct_id).toBe('anon-uuid');
    expect(body.properties).not.toHaveProperty('role');
  });

  it('ignores a user ID sent in the body', async () => {
    const s = setup({ userId: 'real' });
    await run(
      s,
      {
        ...validBody,
        analyticsConsent: true,
        userId: 'fake',
        distinctId: 'fake',
      },
      { Authorization: 'Bearer t' },
    );
    expect(s.captured[0].body.distinct_id).toBe('real');
  });
});
