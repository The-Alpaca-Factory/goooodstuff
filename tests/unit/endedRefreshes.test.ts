import { beforeEach, describe, expect, it, vi } from 'vitest';

const URL_ = 'https://ref.supabase.co/auth/v1/token?grant_type=refresh_token';
const INIT = { method: 'POST', body: '{"refresh_token":"r1"}' };

const load = () => import('../../src/lib/staleAuthAnswers');
beforeEach(() => vi.resetModules());

describe('dropEndedRefreshes', () => {
  it('keeps the token open when the body of the answer does not load', async () => {
    const { dropEndedRefreshes, endOpenRefreshes } = await load();
    const broken = new ReadableStream({
      start: (c) => c.error(new TypeError('connection lost')),
    });
    const doFetch = dropEndedRefreshes(async () => new Response(broken));
    await expect(doFetch(URL_, INIT)).rejects.toThrow('connection lost');
    expect([...endOpenRefreshes()]).toContain('r1');
  });

  it('passes the answer on unchanged, and then tracks the new token', async () => {
    const { dropEndedRefreshes, endOpenRefreshes } = await load();
    const doFetch = dropEndedRefreshes(
      async () =>
        new Response('{"refresh_token":"r2"}', {
          status: 200,
          statusText: 'OK',
          headers: { 'x-sent': 'yes' },
        }),
    );
    const response = await doFetch(URL_, INIT);
    expect(response.status).toBe(200);
    expect(response.statusText).toBe('OK');
    expect(response.headers.get('x-sent')).toBe('yes');
    expect(await response.text()).toBe('{"refresh_token":"r2"}');
    expect([...endOpenRefreshes()]).toEqual(['r2']);
  });
});
