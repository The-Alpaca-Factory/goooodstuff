import { describe, expect, it } from 'vitest';
import { handleApiRequest } from '../../../worker/api';

const env = {
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_ANON_KEY: 'anon',
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function request(path: string, init?: RequestInit) {
  return new Request(`https://example.test${path}`, init);
}

describe('handleApiRequest', () => {
  it('returns 401 when there is no token', async () => {
    const res = await handleApiRequest(
      request('/api/notify/booking-lifecycle', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: '{}',
      }),
      env,
    );
    expect(res.status).toBe(401);
  });

  it('returns 401 for a token that is not a valid JWT', async () => {
    const res = await handleApiRequest(
      request('/api/notify/host-verification', {
        method: 'POST',
        headers: { ...JSON_HEADERS, Authorization: 'Bearer nope' },
        body: '{}',
      }),
      env,
    );
    expect(res.status).toBe(401);
  });

  it('returns 405 for a GET on a known route', async () => {
    const res = await handleApiRequest(
      request('/api/notify/host-verification'),
      env,
    );
    expect(res.status).toBe(405);
  });

  it('returns 404 for an unknown API path', async () => {
    const res = await handleApiRequest(
      request('/api/nope', { method: 'POST' }),
      env,
    );
    expect(res.status).toBe(404);
  });

  it('returns 500 when the Supabase settings are missing', async () => {
    const res = await handleApiRequest(
      request('/api/notify/host-verification', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: '{}',
      }),
      { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' },
    );
    expect(res.status).toBe(500);
  });
});
