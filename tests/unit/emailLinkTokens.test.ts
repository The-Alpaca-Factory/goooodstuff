import { afterEach, describe, expect, it, vi } from 'vitest';

const TOKENS = '#access_token=a&refresh_token=b&type=magiclink';

function browser(hash: string) {
  const location = { pathname: '/pay', search: '?handoff=x', hash };
  const history = {
    state: { key: 'k' },
    replaceState: vi.fn((_state: unknown, _title: string, url: string) => {
      const next = new URL(url, 'http://app.test');
      Object.assign(location, {
        pathname: next.pathname,
        search: next.search,
        hash: next.hash,
      });
    }),
  };
  vi.stubGlobal('window', { location, history });
  return location;
}

async function load(createClient: () => unknown) {
  vi.resetModules();
  vi.doMock('@supabase/supabase-js', () => ({ createClient }));
  return import('../../src/lib/supabase');
}

afterEach(() => vi.unstubAllGlobals());

describe('email link tokens while the client has not loaded (#717)', () => {
  it('puts them back before the client is made, after a route change', async () => {
    const location = browser(TOKENS);
    const seen: string[] = [];
    const { getSupabase } = await load(() => seen.push(location.hash));
    location.hash = '';
    await getSupabase();
    expect(seen).toEqual([TOKENS]);
  });

  it('leaves a URL with no sign-in tokens alone', async () => {
    const location = browser('#section');
    const { getSupabase } = await load(() => ({}));
    location.hash = '';
    await getSupabase();
    expect(location.hash).toBe('');
  });

  it('tells listeners when the client is made', async () => {
    browser('');
    const { getSupabase, onSupabaseLoaded } = await load(() => ({}));
    const loaded = vi.fn();
    onSupabaseLoaded(loaded);
    await getSupabase();
    expect(loaded).toHaveBeenCalledTimes(1);
  });
});
