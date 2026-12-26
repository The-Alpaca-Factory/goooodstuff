// With storage blocked, auth-js keeps the session in this tab's memory (#823).
import { describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

vi.mock('../../src/checkout/checkout', () => ({
  clearCheckoutSignIn: vi.fn(),
}));

const { startAuthSession } = await import('../../src/store/authSession');

const sessionOf = (id: string) => ({ user: { id } }) as unknown as Session;
const flush = () => new Promise((r) => setTimeout(r, 0));
type Answer = { data: { session: Session | null }; error: unknown };

async function setup() {
  let listener: (e: string, s: Session | null) => void = () => {};
  let shown: string | null = null;
  let signIn = {};
  const show = (s: Session | null) => {
    const id = s?.user.id ?? null;
    if (id !== shown) signIn = {};
    shown = id;
  };
  const auth = {
    onAuthStateChange: (cb: typeof listener) => {
      listener = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    },
    getSession: vi.fn(async (): Promise<Answer> => ({
      data: { session: sessionOf('a') },
      error: null,
    })),
    getUser: async () => ({ error: null }),
    signOut: vi.fn(async () => ({ error: null })),
  };
  const setSession = vi.fn(show);
  startAuthSession(
    {
      setSession,
      hydrate: async () => {},
      clearAccount: vi.fn(),
      onForcedSignOut: vi.fn(),
      onSettled: vi.fn(),
      signInStamp: () => signIn,
      userId: () => shown,
    },
    async () => ({ auth }) as never as SupabaseClient,
    false,
    { storedUserId: () => null, keepsOwnSession: () => true },
  );
  await flush();
  setSession.mockClear();
  return {
    auth,
    setSession,
    show,
    signOutElsewhere: () => listener('SIGNED_OUT', null),
  };
}

describe('a session kept in memory', () => {
  it('ends when another tab signs the same User out', async () => {
    const t = await setup();
    t.signOutElsewhere();
    await flush();
    expect(t.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it.each<[string, Answer]>([
    ['the newer session', { data: { session: sessionOf('b') }, error: null }],
    ['an error', { data: { session: null }, error: { status: 0 } }],
  ])(
    'keeps a sign-in made while a slow read ran, which answers with %s (#823)',
    async (_name, answer) => {
      const t = await setup();
      let resolve: (a: Answer) => void = () => {};
      t.auth.getSession.mockReturnValueOnce(
        new Promise<Answer>((r) => (resolve = r)),
      );
      t.signOutElsewhere();
      await flush();
      t.show(sessionOf('b'));
      resolve(answer);
      await flush();
      expect(t.auth.signOut).not.toHaveBeenCalled();
      expect(t.setSession).not.toHaveBeenCalled();
    },
  );
});
