// @vitest-environment jsdom
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

// Its own file: auth-js tests storage once and remembers the result
const answers: ((r: Response) => void)[] = [];

const answerFor = (userId: string) =>
  new Response(
    JSON.stringify({
      access_token: `x.${btoa(JSON.stringify({ sub: userId }))}.sig`,
      refresh_token: `refresh-${userId}`,
      token_type: 'bearer',
      expires_in: 3600,
      user: { id: userId, aud: 'authenticated' },
    }),
    { headers: { 'Content-Type': 'application/json' } },
  );

beforeAll(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'http://proj.supabase.test');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  // A full storage still reads an old session, and auth-js keeps the new ones in memory
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ user: { id: 'x' } }),
    setItem: () => {
      throw new DOMException('full', 'QuotaExceededError');
    },
    removeItem: () => {},
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) =>
      String(input).includes('/logout')
        ? Promise.resolve(new Response(null, { status: 204 }))
        : new Promise<Response>((resolve) => answers.push(resolve)),
    ),
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it('signs in with full storage, and keeps the newer sign-in of the tab (#796)', async () => {
  const { getSupabase } = await import('../../src/lib/supabase');
  const { auth } = await getSupabase();
  const verify = () =>
    auth.verifyOtp({ email: 'a@b.test', token: '123456', type: 'email' });
  const current = async () => (await auth.getSession()).data.session?.user.id;

  const late = verify();
  await vi.waitFor(() => expect(answers).toHaveLength(1));
  const newer = verify();
  await vi.waitFor(() => expect(answers).toHaveLength(2));
  answers[1](answerFor('b'));
  expect((await newer).error).toBeNull();
  answers[0](answerFor('a'));

  expect((await late).error).not.toBeNull();
  expect(await current()).toBe('b');

  // A later sign-in still works
  const next = verify();
  await vi.waitFor(() => expect(answers).toHaveLength(3));
  answers[2](answerFor('a'));
  expect((await next).error).toBeNull();
  expect(await current()).toBe('a');
});
