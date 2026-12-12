import { describe, expect, it, vi } from 'vitest';
import { app } from '../../../worker/api';
import { handleHealthRequest } from '../../../worker/health';
import type { Env } from '../../../worker/types';

const env = {
  SUPABASE_URL: 'https://proj.supabase.co/',
  SUPABASE_ANON_KEY: 'anon',
  RELEASE: 'abc123',
} as Env;

describe('handleHealthRequest', () => {
  it('returns 200 with the release when Supabase answers', async () => {
    const doFetch = vi.fn(async () => new Response('[]', { status: 200 }));
    const res = await handleHealthRequest(env, doFetch as typeof fetch);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', release: 'abc123' });
    expect(String(doFetch.mock.calls[0][0])).toBe(
      'https://proj.supabase.co/rest/v1/listings?select=id&limit=1',
    );
  });

  it('returns 503 when Supabase answers with an error', async () => {
    const doFetch = vi.fn(async () => new Response('paused', { status: 540 }));
    const res = await handleHealthRequest(env, doFetch as typeof fetch);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      status: 'unavailable',
      release: 'abc123',
    });
  });

  it('returns 503 when the request fails', async () => {
    const doFetch = vi.fn(async () => {
      throw new Error('timeout');
    });
    const res = await handleHealthRequest(env, doFetch as typeof fetch);
    expect(res.status).toBe(503);
  });

  it('returns 503 without Supabase config and never calls fetch', async () => {
    const doFetch = vi.fn();
    const res = await handleHealthRequest({} as Env, doFetch);
    expect(res.status).toBe(503);
    expect(doFetch).not.toHaveBeenCalled();
  });

  it('is served by GET /api/health', async () => {
    vi.stubGlobal('fetch', async () => new Response('[]', { status: 200 }));
    const res = await app.fetch(new Request('https://x.test/api/health'), env);
    vi.unstubAllGlobals();
    expect(res.status).toBe(200);
  });
});
