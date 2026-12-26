// auth-js sends INITIAL_SESSION with no session when its refresh fails, although the session stays saved (#797).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

vi.mock('../../src/checkout/checkout', () => ({
  clearCheckoutSignIn: vi.fn(),
}));

const { startAuthSession, SESSION_WAIT_MS } =
  await import('../../src/store/authSession');

const sessionOf = (id: string) => ({ user: { id } }) as unknown as Session;

async function setup(read: 'hangs' | 'fails' = 'hangs') {
  let saved: string | null = 'a';
  let listener: (e: string, s: Session | null) => void = () => {};
  let retrySignal: () => void = () => {};
  const getSession = vi.fn(() =>
    read === 'hangs'
      ? new Promise<never>(() => {})
      : Promise.resolve({
          data: { session: null },
          error: { name: 'AuthRetryableFetchError', status: 503 },
        }),
  );
  const handlers = {
    setSession: vi.fn(),
    hydrate: vi.fn(async () => {}),
    clearAccount: vi.fn(),
    onForcedSignOut: vi.fn(),
    onSettled: vi.fn(),
    onOfflineSession: vi.fn(),
    onConnectionFailed: vi.fn(),
  };
  startAuthSession(
    handlers,
    async () =>
      ({
        auth: {
          onAuthStateChange: (cb: typeof listener) => {
            listener = cb;
            return { data: { subscription: { unsubscribe: vi.fn() } } };
          },
          getSession,
        },
      }) as never as SupabaseClient,
    false,
    {
      storedUserId: () => saved,
      onRetrySignal: (fn) => {
        retrySignal = fn;
        return () => {};
      },
    },
  );
  await vi.advanceTimersByTimeAsync(SESSION_WAIT_MS);
  return {
    handlers,
    getSession,
    save: (id: string | null) => (saved = id),
    fire: (e: string, s: Session | null) => listener(e, s),
    comeBack: () => retrySignal(),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('a refresh that fails after start-up (#797)', () => {
  it.each(['hangs', 'fails'] as const)(
    'keeps the saved User when the start-up read %s',
    async (read) => {
      const t = await setup(read);
      t.fire('INITIAL_SESSION', null);
      expect(t.handlers.clearAccount).not.toHaveBeenCalled();
      expect(t.handlers.onOfflineSession).toHaveBeenLastCalledWith('a');
      expect(t.handlers.onConnectionFailed).toHaveBeenLastCalledWith(
        expect.any(Function),
      );
    },
  );

  it('moves to the User that is saved now', async () => {
    const t = await setup();
    t.save('b');
    t.fire('INITIAL_SESSION', null);
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
    expect(t.handlers.onOfflineSession).toHaveBeenLastCalledWith('b');
  });

  it('restores the session when the connection returns', async () => {
    const t = await setup();
    t.fire('INITIAL_SESSION', null);
    t.getSession.mockResolvedValue({
      data: { session: sessionOf('a') },
    } as never);
    t.comeBack();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(sessionOf('a'));
    expect(t.handlers.onConnectionFailed).toHaveBeenLastCalledWith(null);
  });

  it('clears when the session is no longer saved', async () => {
    const t = await setup();
    t.save(null);
    t.fire('INITIAL_SESSION', null);
    expect(t.handlers.clearAccount).toHaveBeenCalled();
  });

  // Another tab's message can arrive before this tab's storage has dropped the session
  it('clears on a sign-out while storage still names the User', async () => {
    const t = await setup();
    t.fire('SIGNED_OUT', null);
    expect(t.handlers.clearAccount).toHaveBeenCalled();
  });
});
