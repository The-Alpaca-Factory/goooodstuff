import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

vi.mock('../../src/checkout/checkout', () => ({
  clearCheckoutSignIn: vi.fn(),
}));

const { startAuthSession } = await import('../../src/store/authSession');

const invalid = { name: 'AuthApiError', code: 'user_not_found', status: 403 };
const retryable = { name: 'AuthRetryableFetchError', status: 0 };
const sessionOf = (id: string, token = 't1') =>
  ({ access_token: token, user: { id } }) as unknown as Session;

// `stored` is the session in storage, which another tab can change at any time
function setup(
  first: Session | null,
  opts: {
    duringCheck?: () => void;
    userError?: unknown;
    keepsDeadSession?: boolean;
    blockedStorage?: boolean;
  } = {},
) {
  let stored = first;
  let readError: unknown = null;
  let shown: string | null = null;
  let signIn = {};
  let checks = 0;
  const auth = {
    onAuthStateChange: vi.fn(() => ({
      data: { subscription: { unsubscribe: vi.fn() } },
    })),
    getSession: vi.fn(async () => ({
      data: { session: readError ? null : stored },
      error: readError,
    })),
    getUser: vi.fn(async () => {
      // Another tab acts while the first check is running
      if (checks++ === 0) {
        opts.duringCheck?.();
        return { error: opts.userError ?? null };
      }
      return { error: null };
    }),
    signOut: vi.fn(async () => {
      if (!opts.keepsDeadSession) stored = null;
      return { error: null };
    }),
  };
  const log: string[] = [];
  const handlers = {
    setSession: vi.fn((s: Session | null) => {
      shown = s?.user.id ?? null;
      log.push(`setSession:${shown}`);
    }),
    hydrate: vi.fn(async (id: string) => {
      log.push(`hydrate:${id}`);
    }),
    clearAccount: vi.fn(() => log.push('clearAccount')),
    onForcedSignOut: vi.fn(() => log.push('forced')),
    onSettled: vi.fn(() => log.push('settled')),
    onOfflineSession: vi.fn((id: string) => log.push(`offline:${id}`)),
    signInStamp: () => signIn,
    userId: () => shown,
  };
  startAuthSession(
    handlers,
    async () => ({ auth }) as never as SupabaseClient,
    false,
    {
      storedUserId: () =>
        opts.blockedStorage ? null : (stored?.user.id ?? null),
    },
  );
  return {
    auth,
    handlers,
    log,
    store: (next: Session | null, error: unknown = null) => {
      stored = next;
      readError = error;
    },
    signInHere: (next: Session) => {
      stored = next;
      signIn = {};
      shown = next.user.id;
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('startAuthSession when the stored session changes during start-up (#788)', () => {
  it('shows the User who signed in elsewhere', async () => {
    const t = setup(sessionOf('a'), {
      duringCheck: () => t.store(sessionOf('b')),
    });
    await flush();
    expect(t.log).toEqual([
      'setSession:a',
      'hydrate:a',
      'setSession:b',
      'hydrate:b',
      'settled',
    ]);
  });

  it('shows a sign-out made elsewhere', async () => {
    const t = setup(sessionOf('a'), { duringCheck: () => t.store(null) });
    await flush();
    expect(t.log).toEqual([
      'setSession:a',
      'hydrate:a',
      'setSession:null',
      'clearAccount',
      'settled',
    ]);
    expect(t.handlers.onForcedSignOut).not.toHaveBeenCalled();
  });

  it('shows a sign-in made elsewhere while the signed-out tab read its session', async () => {
    const t = setup(null);
    // After the read was answered and before the start-up goes on
    t.auth.getSession.mockImplementationOnce(async () => {
      queueMicrotask(() => t.store(sessionOf('b')));
      return { data: { session: null }, error: null };
    });
    await flush();
    expect(t.log).toEqual([
      'setSession:null',
      'clearAccount',
      'setSession:b',
      'hydrate:b',
      'settled',
    ]);
  });

  it.each([
    ['nothing changed', sessionOf('a')],
    ['the token was refreshed', sessionOf('a', 't2')],
  ])('keeps the first answer when %s', async (_name, next) => {
    const t = setup(sessionOf('a'), { duringCheck: () => t.store(next) });
    await flush();
    expect(t.log).toEqual(['setSession:a', 'hydrate:a', 'settled']);
    // A normal start reads the session once
    expect(t.auth.getSession).toHaveBeenCalledTimes(1);
  });

  it('keeps the User when storage cannot be read', async () => {
    const t = setup(sessionOf('a'), { blockedStorage: true });
    await flush();
    expect(t.log).toEqual(['setSession:a', 'hydrate:a', 'settled']);
  });

  it('does not end the newer session with a verdict about the earlier one', async () => {
    const t = setup(sessionOf('a'), {
      userError: invalid,
      duringCheck: () => t.store(sessionOf('b')),
    });
    await flush();
    expect(t.auth.signOut).not.toHaveBeenCalled();
    expect(t.handlers.onForcedSignOut).not.toHaveBeenCalled();
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(sessionOf('b'));
  });

  it('counts a forced sign-out when auth-js already removed the rejected session', async () => {
    const t = setup(sessionOf('a'), {
      userError: invalid,
      duringCheck: () => t.store(null),
    });
    await flush();
    expect(t.log).toEqual([
      'setSession:a',
      'hydrate:a',
      'setSession:null',
      'clearAccount',
      'forced',
      'settled',
    ]);
  });

  it('signs out once when the rejected session stays saved', async () => {
    const t = setup(sessionOf('a'), {
      userError: invalid,
      keepsDeadSession: true,
    });
    await flush();
    expect(t.handlers.onForcedSignOut).toHaveBeenCalledTimes(1);
    expect(t.handlers.setSession).toHaveBeenLastCalledWith(null);
    expect(t.handlers.onSettled).toHaveBeenCalledTimes(1);
  });

  it('opens as offline for the newer User when their token cannot be refreshed', async () => {
    const t = setup(sessionOf('a'), {
      duringCheck: () => t.store(sessionOf('b'), retryable),
    });
    await flush();
    expect(t.log.slice(-3)).toEqual([
      'setSession:null',
      'offline:b',
      'settled',
    ]);
  });

  it('shows a change made elsewhere after a sign-in in this tab', async () => {
    const t = setup(sessionOf('a'));
    t.auth.getSession.mockImplementationOnce(async () => {
      t.signInHere(sessionOf('b'));
      t.store(sessionOf('c'));
      return { data: { session: sessionOf('a') }, error: null };
    });
    await flush();
    expect(t.log).toEqual(['setSession:c', 'hydrate:c', 'settled']);
  });
});

describe('startAuthSession keeps its 3 s limit when auth-js does not answer (#788)', () => {
  const never = () => new Promise<never>(() => {});

  async function settlesAtTheLimit(
    t: ReturnType<typeof setup>,
    meanwhile: () => void = () => {},
  ) {
    await vi.advanceTimersByTimeAsync(1000);
    meanwhile();
    await vi.advanceTimersByTimeAsync(1999);
    expect(t.handlers.onSettled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(t.handlers.onSettled).toHaveBeenCalledTimes(1);
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('with nothing saved, as on an email-link return', async () => {
    const t = setup(null);
    t.auth.getSession.mockImplementation(never);
    await settlesAtTheLimit(t);
    expect(t.log).toEqual(['setSession:null', 'clearAccount', 'settled']);
  });

  it('after a sign-in in this tab and a sign-out in another', async () => {
    const t = setup(null);
    t.auth.getSession.mockImplementation(never);
    await settlesAtTheLimit(t, () => {
      t.signInHere(sessionOf('b'));
      t.store(null);
    });
    expect(t.log).toEqual(['settled']);
  });

  it('when another tab signs out during a stalled refresh', async () => {
    const t = setup(sessionOf('a'));
    t.auth.getSession.mockImplementation(never);
    await settlesAtTheLimit(t, () => t.store(null));
    expect(t.log).toEqual(['setSession:null', 'clearAccount', 'settled']);
  });

  it('with blocked storage, when only the first read answers', async () => {
    const t = setup(sessionOf('a'), { blockedStorage: true });
    t.auth.getSession
      .mockImplementation(never)
      .mockImplementationOnce(async () => ({
        data: { session: sessionOf('a') },
        error: null,
      }));
    await vi.advanceTimersByTimeAsync(3000);
    expect(t.log).toEqual(['setSession:a', 'hydrate:a', 'settled']);
  });
});
