// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Its own file: auth-js tests storage once and remembers the result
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

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json' },
  });

let answerUser: ((r: Response) => void) | null = null;
let signIns = 0;

beforeAll(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://proj.supabase.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  const blocked = () => {
    throw new DOMException('blocked', 'SecurityError');
  };
  vi.stubGlobal('localStorage', {
    getItem: blocked,
    setItem: blocked,
    removeItem: blocked,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input));
      if (pathname.endsWith('/user')) {
        return new Promise<Response>((resolve) => {
          answerUser = resolve;
        });
      }
      if (pathname.endsWith('/verify'))
        return Promise.resolve(json(session(`s${++signIns}`)));
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function signedIn(type: 'email' | 'recovery') {
  const { getSupabase } = await import('../../src/lib/supabase');
  const { auth } = await getSupabase();
  await auth.verifyOtp({ email: 'a@b.test', token: '123456', type });
  answerUser = null;
  const save = auth.updateUser({ password: 'Abcd1234' });
  await vi.waitFor(() => expect(answerUser).not.toBeNull());
  return { auth, save };
}

describe('a password save with site data blocked (#721)', () => {
  it.each(['email', 'recovery'] as const)(
    'succeeds after an %s code',
    async (type) => {
      const { auth, save } = await signedIn(type);
      answerUser!(json(user));
      expect((await save).error).toBeNull();
      expect((await auth.getSession()).data.session).not.toBeNull();
    },
  );

  it('saves no session after a sign-out', async () => {
    const { auth, save } = await signedIn('email');
    await auth.signOut({ scope: 'local' });
    answerUser!(json(user));
    expect((await save).error).not.toBeNull();
    expect((await auth.getSession()).data.session).toBeNull();
  });

  it('keeps a new sign-in made before the answer', async () => {
    const { auth, save } = await signedIn('email');
    const late = answerUser!;
    await auth.signOut({ scope: 'local' });
    await auth.verifyOtp({ email: 'a@b.test', token: '123456', type: 'email' });
    const current = (await auth.getSession()).data.session?.refresh_token;
    late(json(user));
    await save;
    expect((await auth.getSession()).data.session?.refresh_token).toBe(current);
  });
});
