import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

const clearCheckoutSignIn = vi.fn();
vi.mock('../../src/checkout/checkout', () => ({ clearCheckoutSignIn }));

const { startAuthSession } = await import('../../src/store/authSession');

type AuthListener = (event: string, session: Session | null) => void;

const session = { user: { id: 'u1' } } as unknown as Session;
const invalid = { name: 'AuthApiError', code: 'user_not_found', status: 403 };

function setup(
  opts: {
    session?: Session | null;
    userError?: unknown;
    getUserRejects?: boolean;
  } = {},
) {
  const log: string[] = [];
  let listener: AuthListener = () => {};
  const unsubscribe = vi.fn();
  const auth = {
    onAuthStateChange: vi.fn((cb: AuthListener) => {
      listener = cb;
      return { data: { subscription: { unsubscribe } } };
    }),
    getSession: vi.fn(async () => ({
      data: { session: opts.session === undefined ? session : opts.session },
    })),
    getUser: vi.fn(async () => {
      if (opts.getUserRejects) throw new Error('offline');
      return { error: opts.userError ?? null };
    }),
    signOut: vi.fn(async () => {
      log.push('signOut');
      return { error: null };
    }),
  };
  const handlers = {
    setSession: vi.fn((s: Session | null) =>
      log.push(`setSession:${s ? s.user.id : 'null'}`),
    ),
    hydrate: vi.fn(async (id: string) => {
      log.push(`hydrate:${id}`);
    }),
    clearAccount: vi.fn(() => log.push('clearAccount')),
    onForcedSignOut: vi.fn(() => log.push('forced')),
    onSettled: vi.fn(() => log.push('settled')),
  };
  const stop = startAuthSession(
    handlers,
    async () => ({ auth }) as never as SupabaseClient,
  );
  return {
    auth,
    handlers,
    log,
    stop,
    fire: (e: string, s: Session | null) => listener(e, s),
    unsubscribe,
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => clearCheckoutSignIn.mockClear());

describe('startAuthSession restore', () => {
  it('keeps a valid saved session and hydrates it', async () => {
    const t = setup();
    await flush();
    expect(t.log).toEqual(['setSession:u1', 'hydrate:u1', 'settled']);
    expect(t.auth.signOut).not.toHaveBeenCalled();
    expect(clearCheckoutSignIn).not.toHaveBeenCalled();
  });

  it('clears the account when there is no saved session', async () => {
    const t = setup({ session: null });
    await flush();
    expect(t.log).toEqual(['setSession:null', 'clearAccount', 'settled']);
    expect(t.auth.getUser).not.toHaveBeenCalled();
  });

  it('keeps the session when the server check fails with a retryable error', async () => {
    const t = setup({
      userError: { name: 'AuthRetryableFetchError', status: 0 },
    });
    await flush();
    expect(t.auth.signOut).not.toHaveBeenCalled();
    expect(t.log).toEqual(['setSession:u1', 'hydrate:u1', 'settled']);
  });

  it('keeps the session when getUser rejects', async () => {
    const t = setup({ getUserRejects: true });
    await flush();
    expect(t.auth.signOut).not.toHaveBeenCalled();
    expect(t.handlers.onForcedSignOut).not.toHaveBeenCalled();
  });

  it.each([
    ['opens as offline with a saved session', 'u1', ['offline:u1', 'settled']],
    ['settles signed out with no saved session', null, ['settled']],
  ])('%s when the client fails to load (#653)', async (_name, saved, log) => {
    const seen: string[] = [];
    const handlers = {
      setSession: vi.fn(),
      hydrate: vi.fn(),
      clearAccount: vi.fn(),
      onForcedSignOut: vi.fn(),
      onSettled: vi.fn(() => seen.push('settled')),
      onOfflineSession: vi.fn((id: string) => seen.push(`offline:${id}`)),
    };
    startAuthSession(
      handlers,
      () => Promise.reject(new Error('chunk')),
      false,
      { storedUserId: () => saved },
    );
    await flush();
    expect(seen).toEqual(log);
    expect(handlers.setSession).not.toHaveBeenCalled();
    expect(handlers.clearAccount).not.toHaveBeenCalled();
  });
});

describe('startAuthSession invalid session clearing', () => {
  it('clears checkout sign-in, signs out locally, then resets and counts a forced sign-out', async () => {
    const t = setup({ userError: invalid });
    await flush();
    expect(clearCheckoutSignIn).toHaveBeenCalledTimes(1);
    expect(t.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(t.log).toEqual([
      'setSession:u1',
      'hydrate:u1',
      'signOut',
      'setSession:null',
      'clearAccount',
      'forced',
      'settled',
    ]);
  });
});

describe('startAuthSession auth events', () => {
  it('ignores events until start-up is done', async () => {
    const t = setup();
    t.fire('SIGNED_IN', session);
    await flush();
    expect(t.log).toEqual(['setSession:u1', 'hydrate:u1', 'settled']);
  });

  it('applies a later sign-in and sign-out', async () => {
    const t = setup({ session: null });
    await flush();
    t.log.length = 0;
    t.fire('SIGNED_IN', session);
    t.fire('SIGNED_OUT', null);
    expect(t.log).toEqual([
      'setSession:u1',
      'hydrate:u1',
      'settled',
      'setSession:null',
      'clearAccount',
      'settled',
    ]);
  });

  it('stops handling events after cleanup and unsubscribes', async () => {
    const t = setup();
    await flush();
    t.log.length = 0;
    t.stop();
    t.fire('SIGNED_OUT', null);
    expect(t.unsubscribe).toHaveBeenCalledTimes(1);
    expect(t.log).toEqual([]);
  });

  it('does nothing after cleanup before the client loads', async () => {
    const t = setup();
    t.stop();
    await flush();
    expect(t.log).toEqual([]);
    expect(t.auth.onAuthStateChange).not.toHaveBeenCalled();
  });
});

describe('startAuthSession with no connection', () => {
  function offline(opts: {
    error?: unknown;
    stored?: string | null;
    hang?: boolean;
  }) {
    const onOfflineSession = vi.fn();
    const onConnectionFailed = vi.fn();
    let online: () => void = () => {};
    let signIn = {};
    const auth = {
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      getSession: vi.fn(() =>
        opts.hang
          ? new Promise<never>(() => {})
          : Promise.resolve({ data: { session: null }, error: opts.error }),
      ),
      getUser: vi.fn(),
      signOut: vi.fn(async () => ({ error: null })),
    };
    const handlers = {
      setSession: vi.fn(),
      hydrate: vi.fn(async () => {}),
      clearAccount: vi.fn(),
      onForcedSignOut: vi.fn(),
      onSettled: vi.fn(),
      onOfflineSession,
      onConnectionFailed,
      signInStamp: () => signIn,
    };
    startAuthSession(
      handlers,
      async () => ({ auth }) as never as SupabaseClient,
      false,
      {
        storedUserId: () => (opts.stored === undefined ? 'u1' : opts.stored),
        onRetrySignal: (fn) => {
          online = fn;
          return () => {};
        },
      },
    );
    return {
      handlers,
      onOfflineSession,
      onConnectionFailed,
      auth,
      goOnline: () => online(),
      signInElsewhere: () => {
        signIn = {};
      },
    };
  }
  const retryable = { name: 'AuthRetryableFetchError', status: 0 };

  it('keeps the saved User when the token cannot be refreshed offline', async () => {
    const t = offline({ error: retryable });
    await flush();
    expect(t.onOfflineSession).toHaveBeenCalledWith('u1');
    expect(t.handlers.clearAccount).not.toHaveBeenCalled();
    expect(t.handlers.onSettled).toHaveBeenCalled();
  });

  it('does not wait for a refresh that cannot finish', async () => {
    vi.useFakeTimers();
    const t = offline({ hang: true });
    await vi.advanceTimersByTimeAsync(3100);
    vi.useRealTimers();
    expect(t.onOfflineSession).toHaveBeenCalledWith('u1');
  });

  it('clears when the server says the session is invalid', async () => {
    const t = offline({ error: invalid });
    await flush();
    expect(t.onOfflineSession).not.toHaveBeenCalled();
    expect(t.handlers.clearAccount).toHaveBeenCalled();
  });

  it('clears when nothing is saved', async () => {
    const t = offline({ error: retryable, stored: null });
    await flush();
    expect(t.onOfflineSession).not.toHaveBeenCalled();
    expect(t.handlers.clearAccount).toHaveBeenCalled();
  });

  it('restores the session when the connection returns', async () => {
    const t = offline({ error: retryable });
    await flush();
    t.auth.getSession.mockResolvedValue({ data: { session } } as never);
    t.goOnline();
    await flush();
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(session);
    expect(t.onConnectionFailed).toHaveBeenLastCalledWith(null);
  });

  it.each([
    ['answers with no verdict', { error: retryable }],
    ['does not answer in time', { hang: true }],
  ])(
    'says it could not connect when the loaded client %s (#717)',
    async (_name, opts) => {
      vi.useFakeTimers();
      const t = offline(opts);
      await vi.advanceTimersByTimeAsync(3100);
      vi.useRealTimers();
      expect(t.onConnectionFailed).toHaveBeenLastCalledWith(
        expect.any(Function),
      );
    },
  );

  it.each([
    ['the read does not answer in time', { hang: true }],
    ['the read answers that there is no session', { stored: null }],
  ])(
    'leaves a sign-in made meanwhile alone when %s (#717)',
    async (_name, opts) => {
      vi.useFakeTimers();
      const t = offline(opts);
      // auth-js holds its events back while it starts, so only the sign-in itself shows this
      t.signInElsewhere();
      await vi.advanceTimersByTimeAsync(3100);
      vi.useRealTimers();
      expect(t.handlers.setSession).not.toHaveBeenCalled();
      expect(t.handlers.clearAccount).not.toHaveBeenCalled();
      expect(t.onOfflineSession).not.toHaveBeenCalled();
      expect(t.onConnectionFailed).not.toHaveBeenCalled();
      expect(t.handlers.onSettled).toHaveBeenCalled();
    },
  );
});

describe('startAuthSession after a failed client load (#717)', () => {
  function failing(opts: { saved?: string | null; readError?: unknown } = {}) {
    let listener: AuthListener = () => {};
    let signal: (() => void) | null = null;
    let retry: (() => Promise<boolean>) | null = null;
    const auth = {
      onAuthStateChange: vi.fn((cb: AuthListener) => {
        listener = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      getSession: vi.fn(async () =>
        opts.readError
          ? { data: { session: null }, error: opts.readError }
          : { data: { session }, error: null },
      ),
      getUser: vi.fn(async () => ({ error: null })),
    };
    const loadClient = vi.fn<() => Promise<SupabaseClient>>(() =>
      Promise.reject(new Error('chunk')),
    );
    const handlers = {
      setSession: vi.fn(),
      hydrate: vi.fn(async () => {}),
      clearAccount: vi.fn(),
      onForcedSignOut: vi.fn(),
      onSettled: vi.fn(),
      onOfflineSession: vi.fn(),
      onConnectionFailed: vi.fn((next: typeof retry) => {
        retry = next;
      }),
    };
    const stop = startAuthSession(handlers, loadClient, false, {
      storedUserId: () => (opts.saved === undefined ? 'u1' : opts.saved),
      onRetrySignal: (fn) => {
        signal = fn;
        return () => {
          signal = null;
        };
      },
    });
    return {
      auth,
      handlers,
      loadClient,
      stop,
      comeBack: () => signal?.(),
      listening: () => signal !== null,
      retry: () => retry,
      chunkLoads: () =>
        loadClient.mockImplementation(
          async () => ({ auth }) as never as SupabaseClient,
        ),
      fire: (e: string, s: Session | null) => listener(e, s),
    };
  }

  it('says the app could not connect and offers a retry', async () => {
    const t = failing();
    await flush();
    expect(t.retry()).toBeTypeOf('function');
    expect(t.listening()).toBe(true);
  });

  it('recovers the saved session on a retry signal and subscribes once', async () => {
    const t = failing();
    await flush();
    t.comeBack();
    await flush();
    expect(t.auth.onAuthStateChange).not.toHaveBeenCalled();
    t.chunkLoads();
    t.comeBack();
    await flush();
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(session);
    expect(t.handlers.hydrate).toHaveBeenCalledWith('u1');
    expect(t.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
    expect(t.retry()).toBeNull();
    expect(t.listening()).toBe(false);
  });

  it('runs one attempt at a time', async () => {
    const t = failing();
    await flush();
    t.chunkLoads();
    const retry = t.retry()!;
    t.comeBack();
    t.comeBack();
    expect(await retry()).toBe(true);
    expect(t.loadClient).toHaveBeenCalledTimes(2);
    expect(t.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
  });

  it('answers false while the client still cannot load', async () => {
    const t = failing();
    await flush();
    expect(await t.retry()!()).toBe(false);
    expect(t.retry()).toBeTypeOf('function');
  });

  it('keeps the failed state until the loaded client can restore the session', async () => {
    const t = failing({
      readError: { name: 'AuthRetryableFetchError', status: 0 },
    });
    await flush();
    t.chunkLoads();
    t.comeBack();
    await flush();
    expect(t.retry()).toBeTypeOf('function');
    t.auth.getSession.mockResolvedValue({ data: { session }, error: null });
    t.comeBack();
    await flush();
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(session);
    expect(t.retry()).toBeNull();
    expect(t.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
  });

  it('retries with no saved session too, so an email link is read', async () => {
    const t = failing({ saved: null });
    await flush();
    t.chunkLoads();
    t.comeBack();
    await flush();
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(session);
  });

  it('stops listening on cleanup', async () => {
    const t = failing();
    await flush();
    t.stop();
    expect(t.listening()).toBe(false);
  });
});
