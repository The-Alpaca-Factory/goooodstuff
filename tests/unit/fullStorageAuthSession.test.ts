// @vitest-environment jsdom
// The start-up code with its real environment, while auth-js keeps the session in memory (#842).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

vi.mock('../../src/checkout/checkout', () => ({
  clearCheckoutSignIn: vi.fn(),
}));
vi.hoisted(() => vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co'));

const { dropLateSignIns } = await import('../../src/lib/staleAuthAnswers');
const { startAuthSession } = await import('../../src/store/authSession');

const sessionOf = (id: string) => ({ user: { id } }) as unknown as Session;
let stop: () => void;

async function start(userError: object | null) {
  let listener: (e: string, s: Session | null) => void = () => {};
  let shown: string | null = null;
  const handlers = {
    setSession: (s: Session | null) => void (shown = s?.user.id ?? null),
    hydrate: vi.fn(async () => undefined),
    clearAccount: vi.fn(),
    onForcedSignOut: vi.fn(),
    onSettled: vi.fn(),
    userId: () => shown,
  };
  const auth = {
    onAuthStateChange: (cb: typeof listener) => {
      listener = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    },
    getSession: async () => ({
      data: { session: sessionOf('me') },
      error: null,
    }),
    getUser: async () => ({ error: userError }),
    signOut: vi.fn(async () => ({ error: null })),
  };
  stop = startAuthSession(
    handlers,
    async () => ({ auth }) as never as SupabaseClient,
    false,
  );
  await vi.waitFor(() => expect(handlers.onSettled).toHaveBeenCalled());
  return {
    handlers,
    shown: () => shown,
    message: (id: string) => listener('SIGNED_IN', sessionOf(id)),
  };
}

beforeEach(() => {
  localStorage.setItem(
    'sb-x-auth-token',
    JSON.stringify({ user: { id: 'other' } }),
  );
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });
  // The client is made while the storage is full, and the storage frees up afterwards
  dropLateSignIns(fetch, () => null);
  full.mockRestore();
});
afterEach(() => {
  stop();
  localStorage.clear();
});

describe('start-up with an old saved session of another User', () => {
  it('still signs out a session that the server rejects', async () => {
    const { handlers, shown } = await start({ code: 'session_not_found' });
    expect(handlers.onForcedSignOut).toHaveBeenCalled();
    expect(shown()).toBeNull();
  });

  it('keeps following its own session after the storage frees up', async () => {
    const { shown, message } = await start(null);
    message('third');
    await new Promise((r) => setTimeout(r, 20));
    expect(shown()).toBe('me');
  });
});
