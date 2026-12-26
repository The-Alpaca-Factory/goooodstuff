// @vitest-environment jsdom
// With site storage blocked each tab keeps its own session in memory, and hears of the others over BroadcastChannel (#812).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';

vi.mock('../../src/checkout/checkout', () => ({
  clearCheckoutSignIn: vi.fn(),
}));

const part = (v: object) => btoa(JSON.stringify(v)).replace(/=+$/, '');

function session(userId: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: `${part({ alg: 'HS256' })}.${part({ sub: userId, exp, session_id: `s-${userId}` })}.sig`,
    refresh_token: `refresh-${userId}`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: { id: userId, aud: 'authenticated', email: `${userId}@x.test` },
  };
}

const stops: (() => void)[] = [];

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://proj.supabase.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  for (const method of ['getItem', 'setItem', 'removeItem'] as const) {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/logout'))
        return new Response(null, { status: 204 });
      const id = url.pathname.endsWith('/token')
        ? (JSON.parse(String(init?.body)) as { email: string }).email[0]
        : 'a';
      return new Response(JSON.stringify(session(id)), { status: 200 });
    }),
  );
});

afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const settle = () => new Promise((r) => setTimeout(r, 50));

// One module registry is one tab
async function openTab() {
  vi.resetModules();
  const { getSupabase } = await import('../../src/lib/supabase');
  const { startAuthSession } = await import('../../src/store/authSession');
  const client = await getSupabase();
  let shown: string | null = null;
  stops.push(
    startAuthSession(
      {
        setSession: (s: Session | null) => void (shown = s?.user.id ?? null),
        hydrate: async () => undefined,
        clearAccount: () => undefined,
        onForcedSignOut: () => undefined,
        onSettled: () => undefined,
        userId: () => shown,
      },
      async () => client,
      false,
    ),
  );
  await settle();
  const held = async () =>
    (await client.auth.getSession()).data.session?.user.id ?? null;
  return {
    client,
    state: async () => ({ shown, held: await held() }),
    signIn: async (id: string) => {
      await client.auth.signInWithPassword({
        email: `${id}@x.test`,
        password: 'p',
      });
      await settle();
    },
  };
}

const own = (id: string | null) => ({ shown: id, held: id });

describe('two tabs with blocked storage', () => {
  it('each stays on its own User, also after a tab return', async () => {
    const first = await openTab();
    const second = await openTab();
    await first.signIn('a');
    await second.signIn('b');
    expect(await first.state()).toEqual(own('a'));
    expect(await second.state()).toEqual(own('b'));
    window.document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(await first.state()).toEqual(own('a'));
    expect(await second.state()).toEqual(own('b'));
  });

  it.each([
    ['the same User', 'a'],
    ['another User', 'b'],
  ])('a sign-out ends the tab of %s too', async (_name, other) => {
    const first = await openTab();
    const second = await openTab();
    await first.signIn('a');
    await second.signIn(other);
    await second.client.auth.signOut({ scope: 'local' });
    await settle();
    expect(await first.state()).toEqual(own(null));
    expect(await second.state()).toEqual(own(null));
  });
});
