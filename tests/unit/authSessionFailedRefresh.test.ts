// @vitest-environment jsdom
// auth-js sends INITIAL_SESSION with no session when its refresh fails, although the session stays saved (#797).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

vi.mock('../../src/checkout/checkout', () => ({
  clearCheckoutSignIn: vi.fn(),
}));

vi.hoisted(() => vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co'));

const { storageWorks } = await import('../../src/lib/staleAuthAnswers');
const { startAuthSession, SESSION_WAIT_MS } =
  await import('../../src/store/authSession');

const sessionOf = (id: string) => ({ user: { id } }) as unknown as Session;

interface Options {
  read?: 'hangs' | 'fails' | 'answers';
  keepsOwnSession?: boolean;
  clientFails?: boolean;
}

async function setup({
  read = 'hangs',
  keepsOwnSession = false,
  clientFails = false,
}: Options = {}) {
  let saved: string | null = 'a';
  let shown: string | null = null;
  let signIn = {};
  let finishWait: () => void = () => {};
  const ownSession = vi.fn(() => keepsOwnSession || !storageWorks());
  let listener: (e: string, s: Session | null) => void = () => {};
  let retrySignal: () => void = () => {};
  const getSession = vi.fn((): Promise<unknown> => {
    if (read === 'hangs') return new Promise<never>(() => {});
    if (read === 'answers') {
      return Promise.resolve({ data: { session: sessionOf('a') } });
    }
    return Promise.resolve({
      data: { session: null },
      error: { name: 'AuthRetryableFetchError', status: 503 },
    });
  });
  const handlers = {
    setSession: vi.fn((s: Session | null) => {
      shown = s?.user.id ?? null;
    }),
    userId: () => shown,
    signInStamp: () => signIn,
    hydrate: vi.fn(async () => {}),
    clearAccount: vi.fn(),
    onForcedSignOut: vi.fn(),
    onSettled: vi.fn(),
    onOfflineSession: vi.fn(),
    onConnectionFailed: vi.fn(),
  };
  const client = {
    auth: {
      onAuthStateChange: (cb: typeof listener) => {
        listener = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
      getSession,
      getUser: async () => ({ error: null }),
    },
  };
  const stop = startAuthSession(
    handlers,
    async () => {
      if (clientFails) throw new Error('chunk');
      return client as never as SupabaseClient;
    },
    false,
    {
      storedUserId: () => saved,
      keepsOwnSession: ownSession,
      waitForStoredUser: (id: string, done: () => void) => {
        if (saved === id) return null;
        finishWait = done;
        return () => {};
      },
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
    stop,
    save: (id: string | null) => (saved = id),
    // Another tab's write reaching this tab
    storageEvent: (key: string | null = 'sb-x-auth-token') =>
      window.dispatchEvent(new StorageEvent('storage', { key })),
    ownSession,
    finishWait: () => finishWait(),
    changeUser: () => (signIn = {}),
    fire: (e: string, s: Session | null) => listener(e, s),
    comeBack: () => retrySignal(),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a refresh that fails after start-up (#797)', () => {
  it.each(['hangs', 'fails'] as const)(
    'keeps the saved User when the start-up read %s',
    async (read) => {
      const t = await setup({ read });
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

const noSession = { data: { session: null }, error: null };

describe('a saved session removed with no auth event (#797)', () => {
  async function waiting(options?: Options) {
    const t = await setup(options);
    if (!options?.clientFails) t.fire('INITIAL_SESSION', null);
    await vi.advanceTimersByTimeAsync(0);
    return t;
  }

  it('clears when a retry finds no session and nothing saved', async () => {
    const t = await waiting();
    t.save(null);
    t.getSession.mockResolvedValue(noSession);
    t.comeBack();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.handlers.clearAccount).toHaveBeenCalled();
    expect(t.handlers.onConnectionFailed).toHaveBeenLastCalledWith(null);
  });

  it('keeps the User when a retry finds no session but one is saved', async () => {
    const t = await waiting();
    t.getSession.mockResolvedValue(noSession);
    t.comeBack();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
  });

  it('clears as soon as storage drops the session', async () => {
    const t = await waiting();
    t.storageEvent();
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
    t.save(null);
    t.storageEvent();
    expect(t.handlers.clearAccount).toHaveBeenCalledTimes(1);
    expect(t.handlers.onConnectionFailed).toHaveBeenLastCalledWith(null);
    t.storageEvent();
    expect(t.handlers.clearAccount).toHaveBeenCalledTimes(1);
  });

  it('clears, and still offers a retry, when the client never loaded', async () => {
    const t = await waiting({ clientFails: true });
    t.save(null);
    t.storageEvent();
    expect(t.handlers.clearAccount).toHaveBeenCalled();
    expect(t.handlers.onConnectionFailed).toHaveBeenLastCalledWith(
      expect.any(Function),
    );
  });

  it('ignores storage that is blocked', async () => {
    const t = await waiting({ keepsOwnSession: true, read: 'fails' });
    t.save(null);
    t.storageEvent();
    t.getSession.mockResolvedValue(noSession);
    t.comeBack();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
  });

  it.each(['connected', 'stopped'])('stops watching once %s', async (end) => {
    const t = await waiting();
    if (end === 'stopped') t.stop();
    else t.fire('TOKEN_REFRESHED', sessionOf('a'));
    t.save(null);
    t.storageEvent();
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
  });
});

describe('a late INITIAL_SESSION (#797)', () => {
  it('stays signed out after a sign-out that storage lags behind', async () => {
    const t = await setup();
    t.fire('SIGNED_OUT', null);
    t.fire('INITIAL_SESSION', null);
    expect(t.handlers.onOfflineSession).toHaveBeenCalledTimes(1);
    expect(t.handlers.onConnectionFailed).toHaveBeenLastCalledWith(null);
  });

  it('keeps another User saved after that sign-out', async () => {
    const t = await setup();
    t.fire('SIGNED_OUT', null);
    t.save('b');
    t.fire('INITIAL_SESSION', null);
    expect(t.handlers.onOfflineSession).toHaveBeenLastCalledWith('b');
  });

  it('is applied when it carries a session', async () => {
    const t = await setup();
    t.fire('INITIAL_SESSION', sessionOf('a'));
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(sessionOf('a'));
    expect(t.handlers.onConnectionFailed).toHaveBeenLastCalledWith(null);
  });

  it('leaves a signed-in User alone', async () => {
    const t = await setup({ read: 'answers' });
    t.fire('INITIAL_SESSION', null);
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(sessionOf('a'));
    expect(t.handlers.onOfflineSession).not.toHaveBeenCalled();
    expect(t.handlers.onConnectionFailed).not.toHaveBeenCalled();
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
  });
});

describe('storage events between waiting tabs (#797)', () => {
  // A write here reaches the other tab as an event, which would answer with its own write
  it.each([
    ['the saved session', 'sb-x-auth-token'],
    ['an unrelated key', 'unrelated'],
    ['a clear', null],
  ])('writes nothing for %s while a User is saved', async (_name, key) => {
    const t = await setup();
    t.ownSession.mockClear();
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const remove = vi.spyOn(Storage.prototype, 'removeItem');
    t.storageEvent(key);
    expect(t.ownSession).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('ignores another key even with nothing saved', async () => {
    const t = await setup();
    t.save(null);
    t.ownSession.mockClear();
    t.storageEvent('gsst-0.10.2');
    expect(t.ownSession).not.toHaveBeenCalled();
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
  });

  it('clears when all of storage is cleared', async () => {
    const t = await setup();
    t.save(null);
    t.storageEvent(null);
    expect(t.handlers.clearAccount).toHaveBeenCalled();
  });
});

describe('a removal while another sign-in waits for storage (#797)', () => {
  async function signingIn() {
    const t = await setup();
    t.fire('SIGNED_IN', sessionOf('b'));
    t.save(null);
    return t;
  }

  it('does not cancel that sign-in', async () => {
    const t = await signingIn();
    t.storageEvent();
    t.getSession.mockResolvedValue({ data: { session: null }, error: null });
    t.comeBack();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
    t.finishWait();
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(sessionOf('b'));
    expect(t.handlers.onConnectionFailed).toHaveBeenLastCalledWith(null);
  });

  it('clears again once a wait that applied nothing is over', async () => {
    const t = await signingIn();
    t.changeUser();
    t.finishWait();
    t.storageEvent();
    expect(t.handlers.clearAccount).toHaveBeenCalled();
  });
});

describe('what a failed refresh leaves behind (#797)', () => {
  it('keeps the User when a retry has no verdict and nothing is saved', async () => {
    const t = await setup({ read: 'fails' });
    t.save(null);
    t.comeBack();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
  });

  it('forgets an ended User once a session arrives', async () => {
    const t = await setup();
    t.fire('SIGNED_OUT', null);
    t.fire('SIGNED_IN', sessionOf('a'));
    t.handlers.clearAccount.mockClear();
    t.fire('INITIAL_SESSION', null);
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
  });
});
