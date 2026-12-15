// @vitest-environment jsdom
import { createElement, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  onlineManager,
  QueryClientProvider,
  QueryObserver,
  useQuery,
} from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import { createQueryClient } from '../../src/lib/queryClient';
import { isUserScopedKey, queryKeys } from '../../src/lib/queryKeys';
import { unwrapService } from '../../src/lib/queryResult';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Listener = (event: string, session: Session | null) => void;

const authState = vi.hoisted(() => ({
  listener: null as null | ((event: string, s: Session | null) => void),
  session: null as unknown,
  userError: null as unknown,
  onGetUser: async () => {},
}));

vi.mock('../../src/lib/supabase', () => {
  const client = {
    auth: {
      onAuthStateChange: (cb: Listener) => {
        authState.listener = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      getSession: async () => ({ data: { session: authState.session } }),
      getUser: async () => {
        await authState.onGetUser();
        return { error: authState.userError };
      },
      signOut: async () => ({ error: null }),
    },
  };
  return { supabase: client, getSupabase: async () => client };
});
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: async () => ({}),
  updateProfile: async () => ({ profile: null, error: null }),
}));

const { AuthProvider } = await import('../../src/store/AuthContext');
const { useAuthSession } = await import('../../src/store/auth');

const sessionOf = (id: string) => ({ user: { id } }) as unknown as Session;
const flush = () =>
  act(async () => void (await new Promise((r) => setTimeout(r, 5))));

async function flushUntil(done: () => boolean) {
  for (let i = 0; i < 400 && !done(); i++) await flush();
}

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  authState.listener = null;
  authState.session = null;
  authState.userError = null;
  authState.onGetUser = async () => {};
});

afterEach(() => {
  onlineManager.setOnline(true);
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('unwrapService', () => {
  it('returns the data without the error field', async () => {
    const data = await unwrapService(
      Promise.resolve({ booking: { id: 'b1' }, error: null }),
    );
    expect(data).toEqual({ booking: { id: 'b1' } });
  });

  it('throws the service error message', async () => {
    await expect(
      unwrapService(Promise.resolve({ listings: [], error: 'boom' })),
    ).rejects.toThrow('boom');
  });
});

describe('query client defaults', () => {
  it('turns off refetch on window focus and on reconnect', () => {
    const defaults = createQueryClient().getDefaultOptions().queries;
    expect(defaults?.refetchOnWindowFocus).toBe(false);
    expect(defaults?.refetchOnReconnect).toBe(false);
  });

  let seen: { status: string; message: string | null };

  function Probe() {
    const q = useQuery({
      queryKey: ['probe'],
      queryFn: () =>
        unwrapService(Promise.resolve({ listings: [], error: 'nope' })),
    });
    seen = { status: q.status, message: q.error?.message ?? null };
    return null;
  }

  function mountProbe() {
    const client = createQueryClient();
    act(() =>
      root.render(
        createElement(QueryClientProvider, { client }, createElement(Probe)),
      ),
    );
  }

  it('puts a service error in the error state with the same message', async () => {
    mountProbe();
    await flushUntil(() => seen?.status === 'error');
    expect(seen).toEqual({ status: 'error', message: 'nope' });
  });

  it('still runs and fails when the online manager reports offline', async () => {
    onlineManager.setOnline(false);
    mountProbe();
    await flushUntil(() => seen?.status === 'error');
    expect(seen.status).toBe('error');
  });
});

async function mountAuthFor(client: ReturnType<typeof createQueryClient>) {
  act(() =>
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(AuthProvider, null, createElement('div')),
      ),
    ),
  );
  await flush();
}

describe('User-scoped cleanup', () => {
  let session: ReturnType<typeof useAuthSession>;

  function Reader() {
    session = useAuthSession();
    return null;
  }

  async function mountAuth(client = createQueryClient()) {
    const children: ReactNode = createElement(Reader);
    act(() =>
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(AuthProvider, null, children),
        ),
      ),
    );
    await flush();
    return client;
  }

  const seed = (client: ReturnType<typeof createQueryClient>, id: string) =>
    client.setQueryData(queryKeys.userBookings(id), [{ id: `${id}-booking` }]);

  it('removes the first User data on sign-out and ignores a response still in flight', async () => {
    authState.session = sessionOf('A');
    const client = await mountAuth();
    seed(client, 'A');
    client.setQueryData(queryKeys.discoverListings(), ['public']);

    // A mounted observer would show a late response from a removed query
    let finish: (rows: string[]) => void = () => {};
    const observer = new QueryObserver(client, {
      queryKey: queryKeys.userBooking('A', 'b2'),
      queryFn: () => new Promise<string[]>((r) => (finish = r)),
    });
    const stop = observer.subscribe(() => {});

    await act(async () => {
      await session.signOutAuth();
    });
    await flush();
    finish(['late']);
    await flush();
    stop();
    expect(observer.getCurrentResult().data).toBeUndefined();

    expect(client.getQueryData(queryKeys.userBookings('A'))).toBeUndefined();
    expect(
      client.getQueryData(queryKeys.userBooking('A', 'b2')),
    ).toBeUndefined();
    expect(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.queryKey[0]),
    ).toEqual(['listings']);
  });

  it('removes the first User data on a forced sign-out', async () => {
    authState.session = sessionOf('A');
    authState.userError = {
      name: 'AuthApiError',
      code: 'user_not_found',
      status: 403,
    };
    const client = createQueryClient();
    authState.onGetUser = async () => {
      // Let the signed-in render commit, as a real network check would
      await new Promise((r) => setTimeout(r, 30));
      seed(client, 'A');
    };
    await mountAuth(client);
    for (let i = 0; i < 15; i++) await flush();
    expect(client.getQueryData(queryKeys.userBookings('A'))).toBeUndefined();
  });

  it('removes the first User data when another User signs in and keeps the new one', async () => {
    authState.session = sessionOf('A');
    const client = await mountAuth();
    seed(client, 'A');
    seed(client, 'B');
    await act(async () => authState.listener?.('SIGNED_IN', sessionOf('B')));
    await flush();
    expect(client.getQueryData(queryKeys.userBookings('A'))).toBeUndefined();
    expect(client.getQueryData(queryKeys.userBookings('B'))).toBeDefined();
  });

  it('keeps the cache on a token refresh for the same User', async () => {
    authState.session = sessionOf('A');
    const client = await mountAuth();
    seed(client, 'A');
    await act(async () =>
      authState.listener?.('TOKEN_REFRESHED', sessionOf('A')),
    );
    await flush();
    expect(client.getQueryData(queryKeys.userBookings('A'))).toBeDefined();
  });
});

describe('same User, new User object', () => {
  const sameUserAgain = (id: string) => sessionOf(id);

  it('refetches an active User query, marks an inactive one stale and leaves public keys alone', async () => {
    authState.session = sessionOf('A');
    const client = createQueryClient();
    await mountAuthFor(client);
    let reads = 0;
    const observer = new QueryObserver(client, {
      queryKey: queryKeys.userBookings('A'),
      queryFn: async () => ++reads,
      staleTime: Infinity,
    });
    const stop = observer.subscribe(() => {});
    await flush();
    expect(reads).toBe(1);
    client.setQueryData(queryKeys.userBooking('A', 'b2'), 'inactive');
    client.setQueryData(queryKeys.discoverListings(), ['public']);

    await act(async () =>
      authState.listener?.('SIGNED_IN', sameUserAgain('A')),
    );
    await flush();
    stop();
    expect(reads).toBe(2);
    expect(
      client.getQueryState(queryKeys.userBooking('A', 'b2'))?.isInvalidated,
    ).toBe(true);
    expect(
      client.getQueryState(queryKeys.discoverListings())?.isInvalidated,
    ).toBe(false);
  });

  it('does nothing on the first sign-in, a sign-out or a User change', async () => {
    const client = createQueryClient();
    const spy = vi.spyOn(client, 'invalidateQueries');
    await mountAuthFor(client);
    await act(async () => authState.listener?.('SIGNED_IN', sessionOf('A')));
    await flush();
    await act(async () => authState.listener?.('SIGNED_IN', sessionOf('B')));
    await flush();
    await act(async () => authState.listener?.('SIGNED_OUT', null));
    await flush();
    // Public Listing data is refreshed on a change of User (#466); no User-scoped key may be
    const userScoped = spy.mock.calls.filter(([filters]) => {
      const key = filters?.queryKey;
      return !key || isUserScopedKey(key);
    });
    expect(userScoped).toHaveLength(0);
  });

  it('does nothing when the same User object renders again', async () => {
    authState.session = sessionOf('A');
    const client = createQueryClient();
    const spy = vi.spyOn(client, 'invalidateQueries');
    await mountAuthFor(client);
    await mountAuthFor(client);
    await flush();
    expect(spy).not.toHaveBeenCalled();
  });
});
