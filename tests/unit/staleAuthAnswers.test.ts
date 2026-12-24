// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const URL_ = 'http://proj.supabase.test';
const KEY = 'sb-proj-auth-token';
const user = { id: 'u1', aud: 'authenticated', email: 'a@b.test' };

function session(sessionId: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const part = (v: object) => btoa(JSON.stringify(v)).replace(/=+$/, '');
  return {
    access_token: `${part({ alg: 'HS256' })}.${part({ sub: 'u1', exp, session_id: sessionId })}.sig`,
    refresh_token: `refresh-${sessionId}`,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user,
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

let answerUser: (r: Response) => void;
let nextSignIn = 's2';

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', URL_);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  vi.resetModules();
  localStorage.clear();
  localStorage.setItem(KEY, JSON.stringify(session('s1')));
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input));
      if (pathname.endsWith('/user')) {
        return new Promise<Response>((resolve) => {
          answerUser = resolve;
        });
      }
      if (pathname.endsWith('/token'))
        return Promise.resolve(json(session(nextSignIn)));
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function setup() {
  const { getSupabase } = await import('../../src/lib/supabase');
  const client = await getSupabase();
  await client.auth.getSession();
  const events: string[] = [];
  client.auth.onAuthStateChange((event) => events.push(event));
  return { auth: client.auth, events };
}

const asked = () => vi.waitFor(() => expect(answerUser).toBeTypeOf('function'));
const stored = () => {
  const raw = localStorage.getItem(KEY);
  return raw ? (JSON.parse(raw).refresh_token as string) : null;
};
const signIn = (auth: Awaited<ReturnType<typeof setup>>['auth']) =>
  auth.signInWithPassword({ email: 'a@b.test', password: 'x' });

describe('a password save that answers late (#721)', () => {
  beforeEach(() => {
    answerUser = undefined as never;
  });

  it('saves as usual while the session is the same', async () => {
    const { auth, events } = await setup();
    const save = auth.updateUser({ password: 'Abcd1234' });
    await asked();
    answerUser(json(user));
    expect((await save).error).toBeNull();
    expect(events).toContain('USER_UPDATED');
    expect(stored()).toBe('refresh-s1');
  });

  it('saves no session after a sign-out', async () => {
    const { auth, events } = await setup();
    const save = auth.updateUser({ password: 'Abcd1234' });
    await asked();
    await auth.signOut({ scope: 'local' });
    answerUser(json(user));
    expect((await save).error).not.toBeNull();
    expect(events).not.toContain('USER_UPDATED');
    expect(stored()).toBeNull();
  });

  it('keeps a new sign-in made before the answer', async () => {
    const { auth, events } = await setup();
    const save = auth.updateUser({ password: 'Abcd1234' });
    await asked();
    await auth.signOut({ scope: 'local' });
    nextSignIn = 's2';
    await signIn(auth);
    answerUser(json(user));
    await save;
    expect(events).not.toContain('USER_UPDATED');
    expect(stored()).toBe('refresh-s2');
  });

  it('saves no session after a sign-out in another tab', async () => {
    const { auth, events } = await setup();
    const save = auth.updateUser({ password: 'Abcd1234' });
    await asked();
    localStorage.removeItem(KEY);
    answerUser(json(user));
    expect((await save).error).not.toBeNull();
    expect(events).not.toContain('USER_UPDATED');
    expect(stored()).toBeNull();
  });

  it('keeps a new sign-in when a late user check says the old session is gone', async () => {
    const { auth, events } = await setup();
    const check = auth.getUser();
    await asked();
    await auth.signOut({ scope: 'local' });
    await signIn(auth);
    events.length = 0;
    answerUser(json({ error_code: 'session_not_found', msg: 'gone' }, 403));
    await check;
    expect(events).not.toContain('SIGNED_OUT');
    expect(stored()).toBe('refresh-s2');
  });

  it('still ends a session that the server rejects', async () => {
    const { auth } = await setup();
    const check = auth.getUser();
    await asked();
    answerUser(json({ error_code: 'session_not_found', msg: 'gone' }, 403));
    await check;
    expect(stored()).toBeNull();
  });
});
