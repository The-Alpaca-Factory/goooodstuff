import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../worker/auth', () => ({
  readBearerToken: (req: Request) =>
    req.headers.get('Authorization') ? 't' : null,
  verifyAccessToken: async () => 'user-1',
}));

const { handleApiRequest } = await import('../../../worker/api');

const ENV = {
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
};

function send(
  database: typeof fetch,
  init: RequestInit = {},
  env: Partial<typeof ENV> = ENV,
) {
  vi.stubGlobal('fetch', database);
  return handleApiRequest(
    new Request('https://example.test/api/account/delete-empty', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer t',
      },
      body: '{}',
      ...init,
    }),
    env as unknown as Parameters<typeof handleApiRequest>[1],
  );
}

const answers = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(async () => Response.json(body, { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /api/account/delete-empty', () => {
  it('gives 401 to a signed-out caller and asks no database', async () => {
    const database = answers(true);
    const res = await send(database, {
      headers: { 'Content-Type': 'application/json' },
    });
    expect(res.status).toBe(401);
    expect(database).not.toHaveBeenCalled();
  });

  it('deletes the User of the token, whatever the body says', async () => {
    const database = answers(true);
    const res = await send(database, {
      body: JSON.stringify({ userId: 'user-2', p_user_id: 'user-2' }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });
    expect(database).toHaveBeenCalledTimes(1);
    const [url, init] = database.mock.calls[0];
    expect(String(url)).toContain('/rest/v1/rpc/delete_empty_user');
    expect(JSON.parse(String(init?.body))).toEqual({ p_user_id: 'user-1' });
  });

  it('gives 409 with a stable code for a User that is not empty', async () => {
    const res = await send(answers(false));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: 'user_not_empty' });
  });

  it('gives 500 and logs no personal data when the database fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await send(
      answers({ code: 'XX000', message: 'detail about user-1' }, 500),
    );
    expect(res.status).toBe(500);
    expect(JSON.stringify(error.mock.calls)).not.toContain('user-1');
  });

  it('gives 500 without the service role key', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const database = answers(true);
    const res = await send(
      database,
      {},
      { ...ENV, SUPABASE_SERVICE_ROLE_KEY: undefined },
    );
    expect(res.status).toBe(500);
    expect(database).not.toHaveBeenCalled();
  });

  it('refuses other methods with 405', async () => {
    const res = await send(answers(true), { method: 'GET', body: undefined });
    expect(res.status).toBe(405);
  });
});
