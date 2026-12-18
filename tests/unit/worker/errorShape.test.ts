import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../worker/auth', () => ({
  readBearerToken: (req: Request) =>
    req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? null,
  verifyAccessToken: async (token: string) => (token === 'bad' ? null : 'u1'),
}));

const { handleApiRequest } = await import('../../../worker/api');
const { apiError, forbidden, MAX_BODY_BYTES } =
  await import('../../../worker/http');
const { handleHostVerification } =
  await import('../../../worker/routes/hostVerification');
const { handleBookingLifecycle } =
  await import('../../../worker/routes/bookingLifecycle');
const { makeContext } = await import('./fakes');

const baseEnv = {
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
};

function req(
  path: string,
  init: { method?: string; body?: string; headers?: Record<string, string> },
) {
  return new Request(`https://example.test${path}`, {
    method: init.method ?? 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer t',
      ...init.headers,
    },
    body: init.body,
  });
}

async function expectError(res: Response, status: number, message?: string) {
  expect(res.status).toBe(status);
  const body = (await res.json()) as Record<string, unknown>;
  expect(Object.keys(body).sort()).toEqual(['error', 'ok']);
  expect(body.ok).toBe(false);
  expect(typeof body.error).toBe('string');
  if (message) expect(body.error).toBe(message);
}

const HV = '/api/notify/host-verification';
const valid = '{"event":"host_applied","studioId":"s1"}';
const env = (extra: Record<string, unknown>) =>
  extra as never as Parameters<typeof handleApiRequest>[1];

describe('Worker error shape', () => {
  it('apiError and forbidden build { ok: false, error }', async () => {
    await expectError(apiError('Nope', 418 as never), 418, 'Nope');
    await expectError(
      forbidden(),
      403,
      'Not allowed to send this notification',
    );
    expect(
      apiError('Slow', 429, { 'Retry-After': '60' }).headers.get('Retry-After'),
    ).toBe('60');
  });

  it.each([
    [
      '405 wrong method',
      () => req(HV, { method: 'GET' }),
      baseEnv,
      405,
      'Method not allowed',
    ],
    ['404 unknown path', () => req('/api/nope', {}), baseEnv, 404, 'Not found'],
    [
      '415 not JSON',
      () => req(HV, { body: 'a=1', headers: { 'Content-Type': 'text/plain' } }),
      baseEnv,
      415,
      'Content-Type must be application/json',
    ],
    [
      '413 too large',
      () => req(HV, { body: 'x'.repeat(MAX_BODY_BYTES + 1) }),
      baseEnv,
      413,
      'Request body is too large',
    ],
    [
      '500 not configured',
      () => req(HV, { body: valid }),
      {},
      500,
      'Function is not configured',
    ],
    [
      '401 no session',
      () => req(HV, { body: valid, headers: { Authorization: 'Bearer bad' } }),
      baseEnv,
      401,
      'Authentication required',
    ],
    [
      '429 rate limited',
      () => req(HV, { body: valid }),
      {
        ...baseEnv,
        NOTIFY_RATE_LIMITER: { limit: async () => ({ success: false }) },
      },
      429,
      'Too many requests',
    ],
    [
      '400 malformed JSON',
      () => req(HV, { body: '{nope' }),
      baseEnv,
      400,
      'Invalid JSON request body',
    ],
    [
      '400 invalid payload',
      () => req(HV, { body: '{"event":"nope"}' }),
      baseEnv,
      400,
      undefined,
    ],
  ])('%s', async (_name, build, e, status, message) => {
    await expectError(await handleApiRequest(build(), env(e)), status, message);
  });

  it('handler errors use the same shape', async () => {
    const hv = (event: 'host_applied' | 'host_approved', studioId = 's1') =>
      handleHostVerification(
        { event, studioId, isResubmission: false },
        makeContext({
          userId: 'other',
          userTables: {
            studios: [
              {
                id: 's1',
                owner_id: 'owner',
                name: 'S',
                primary_neighborhood: 'Ari',
                teaching_categories: [],
                custom_categories: [],
                verification_status: 'pending',
                rejection_note: null,
              },
            ],
            profiles: [{ id: 'other', email: 'o@x.com', is_admin: true }],
          },
        }),
      );
    await expectError(
      await hv('host_applied'),
      403,
      'Not allowed to send this notification',
    );
    await expectError(
      await hv('host_approved', 'missing'),
      404,
      'Studio not found',
    );
    await expectError(await hv('host_approved'), 409, 'Studio is not approved');

    await expectError(
      await handleBookingLifecycle(
        { event: 'slip_overdue', bookingId: 'b1' },
        makeContext({ userId: 'u', userTables: {} }),
      ),
      403,
      'Not allowed to send this notification',
    );
  });
});
