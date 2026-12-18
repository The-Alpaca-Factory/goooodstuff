import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../worker/auth', () => ({
  readBearerToken: (req: Request) =>
    req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? null,
  verifyAccessToken: async () => 'user-1',
}));

vi.mock('../../../worker/routes/hostVerification', async (importActual) => ({
  ...(await importActual<
    typeof import('../../../worker/routes/hostVerification')
  >()),
  handleHostVerification: vi.fn(async (payload: unknown) =>
    Response.json({ echoed: payload }),
  ),
}));

const { default: worker } = await import('../../../worker/index');
const { handleApiRequest } = await import('../../../worker/api');
const { MAX_BODY_BYTES } = await import('../../../worker/http');
const { handleHostVerification } =
  await import('../../../worker/routes/hostVerification');

const PATH = '/api/notify/host-verification';
const baseEnv = {
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
};

function post(body: string, headers: Record<string, string> = {}) {
  return new Request(`https://example.test${PATH}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer t',
      ...headers,
    },
    body,
  });
}

function envWith(success: boolean) {
  const limit = vi.fn(async () => ({ success }));
  return {
    env: { ...baseEnv, NOTIFY_RATE_LIMITER: { limit } },
    limit,
  } as never as {
    env: Parameters<typeof handleApiRequest>[1];
    limit: typeof limit;
  };
}

afterEach(() => vi.restoreAllMocks());

describe('API hardening', () => {
  it('returns 415 when the body is not JSON', async () => {
    const res = await handleApiRequest(
      post('a=1', { 'Content-Type': 'application/x-www-form-urlencoded' }),
      envWith(true).env,
    );
    expect(res.status).toBe(415);
  });

  it('returns 413 when the body is over the limit', async () => {
    const res = await handleApiRequest(
      post(JSON.stringify({ pad: 'x'.repeat(MAX_BODY_BYTES) })),
      envWith(true).env,
    );
    expect(res.status).toBe(413);
    expect(handleHostVerification).not.toHaveBeenCalled();
  });

  it('passes a valid body within the limit to the route as a parsed payload', async () => {
    const res = await handleApiRequest(
      post('{"event":"host_applied","studioId":"s1"}', {
        'Content-Type': 'application/json; charset=utf-8',
      }),
      envWith(true).env,
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      echoed: { event: 'host_applied', studioId: 's1', isResubmission: false },
    });
  });

  it('returns 400 with the route message for malformed JSON', async () => {
    const res = await handleApiRequest(post('{nope'), envWith(true).env);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      error: 'Invalid JSON request body',
    });
    expect(handleHostVerification).not.toHaveBeenCalled();
  });

  it('returns 400 with the route message for an invalid payload', async () => {
    const res = await handleApiRequest(
      post('{"event":"host_applied"}'),
      envWith(true).env,
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      ok: false,
      error: 'studioId is required.',
    });
    expect(handleHostVerification).not.toHaveBeenCalled();
  });

  it('rate-limits per signed-in user and returns 429', async () => {
    const { env, limit } = envWith(false);
    const res = await handleApiRequest(post('{}'), env);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(limit).toHaveBeenCalledWith({ key: 'user-1' });
  });

  it('sets no-store and a deny-all CSP on API responses', async () => {
    const res = await handleApiRequest(
      new Request('https://example.test/api/nope', { method: 'POST' }),
      envWith(true).env,
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Content-Security-Policy')).toContain(
      "default-src 'none'",
    );
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('turns an uncaught error into a JSON 500 and a structured error log', async () => {
    vi.mocked(handleHostVerification).mockRejectedValueOnce(new Error('boom'));
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await worker.fetch(
      post('{"event":"host_applied","studioId":"s1"}'),
      envWith(true).env,
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: 'Internal error' });
    const line = JSON.parse(String(errorLog.mock.calls[0][0]));
    expect(line).toMatchObject({
      message: 'unhandled api error',
      error: 'boom',
    });
  });
});
