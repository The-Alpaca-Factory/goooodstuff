import { describe, expect, it } from 'vitest';
import { run } from '../../scripts/setup-line-provider';

const ENV = {
  SUPABASE_URL: 'https://ref.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-value',
  LINE_CHANNEL_ID: '1234567890',
  LINE_CHANNEL_SECRET: 'channel-secret-value',
};

const BASE = 'https://ref.supabase.co/auth/v1/admin/custom-providers';

const PARAMS = {
  name: 'LINE',
  client_id: '1234567890',
  client_secret: 'channel-secret-value',
  authorization_url: 'https://access.line.me/oauth2/v2.1/authorize',
  token_url: 'https://api.line.me/oauth2/v2.1/token',
  userinfo_url: 'https://api.line.me/oauth2/v2.1/userinfo',
  scopes: ['openid', 'profile'],
  email_optional: true,
  pkce_enabled: true,
  enabled: true,
};

function fakeApi(
  existing: string[],
  writeError?: string,
  providerType = 'oauth2',
) {
  const requests: { method: string; url: string; body?: unknown }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const method = init.method!;
    requests.push({
      method,
      url,
      body: init.body ? JSON.parse(init.body as string) : undefined,
    });
    if (method === 'GET') {
      return Response.json({
        providers: existing.map((identifier) => ({
          identifier,
          provider_type: providerType,
        })),
      });
    }
    return writeError
      ? Response.json({ msg: writeError }, { status: 400 })
      : Response.json({ client_id: '1234567890' });
  }) as typeof fetch;
  return { requests, fetchImpl };
}

describe('setup-line-provider', () => {
  it('creates the provider when the project has none', async () => {
    const api = fakeApi(['custom:other']);
    await expect(run(ENV, api.fetchImpl)).resolves.toBe(
      'Created custom:line on ref.supabase.co',
    );
    expect(api.requests[1]).toEqual({
      method: 'POST',
      url: BASE,
      body: { provider_type: 'oauth2', identifier: 'custom:line', ...PARAMS },
    });
  });

  it('updates the provider on a second run, without the fixed fields', async () => {
    const api = fakeApi(['custom:line']);
    await expect(run(ENV, api.fetchImpl)).resolves.toBe(
      'Updated custom:line on ref.supabase.co',
    );
    expect(api.requests[1]).toEqual({
      method: 'PUT',
      url: `${BASE}/custom:line`,
      body: PARAMS,
    });
  });

  it('refuses an OIDC provider, which an update cannot change', async () => {
    const api = fakeApi(['custom:line'], undefined, 'oidc');
    await expect(run(ENV, api.fetchImpl)).rejects.toThrow(
      'custom:line is an oidc provider, not oauth2. Delete it',
    );
    expect(api.requests).toHaveLength(1);
  });

  it('reports an HTTP error without either secret', async () => {
    const api = fakeApi(
      [],
      'bad channel-secret-value for service-role-value here',
    );
    await expect(run(ENV, api.fetchImpl)).rejects.toThrow(
      'create custom:line: HTTP 400 bad <secret> for <secret> here',
    );
  });

  it('names every missing variable and sends nothing', async () => {
    const api = fakeApi([]);
    await expect(
      run(
        { ...ENV, LINE_CHANNEL_ID: ' ', LINE_CHANNEL_SECRET: undefined },
        api.fetchImpl,
      ),
    ).rejects.toThrow('Set LINE_CHANNEL_ID, LINE_CHANNEL_SECRET.');
    expect(api.requests).toEqual([]);
  });
});
