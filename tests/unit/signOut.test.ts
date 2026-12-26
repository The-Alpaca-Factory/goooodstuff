// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthSessionHandlers } from '../../src/store/authSession';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  handlers: null as unknown,
  signOut: vi.fn(),
  getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
  cleanupForSignOut: vi.fn(),
}));

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    auth: { signOut: mocks.signOut, getSession: mocks.getSession },
  },
}));
vi.mock('../../src/pwa/pushClient', () => ({
  pushClient: {
    cleanupForSignOut: mocks.cleanupForSignOut,
    userChanged: vi.fn(async () => undefined),
    resync: vi.fn(async () => undefined),
  },
}));
vi.mock('../../src/store/authSession', () => ({
  startAuthSession: (handlers: unknown) => {
    mocks.handlers = handlers;
    return () => {};
  },
}));
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: vi.fn(async (_client, _id, onProfile) => {
    onProfile({ id: 'u1', display_name: 'Nok' });
    return { studio: null };
  }),
  updateProfile: vi.fn(),
}));

import { createQueryClient } from '../../src/lib/queryClient';
import { AuthProvider } from '../../src/store/AuthContext';
import { useAccount, useAuthSession } from '../../src/store/auth';
import { AppActionsContext, type AppActions } from '../../src/store/appStore';
import { useSignOut } from '../../src/hooks/useSignOut';

let root: Root;
let screen: { path: string; userId: string | null; profile: string | null };
let visits: Array<{ path: string; userId: string | null }>;
let hook: ReturnType<typeof useSignOut>;
let signOutAuth: (ownerId?: string) => Promise<boolean>;

function Probe() {
  const { pathname } = useLocation();
  const userId = useAuthSession().user?.id ?? null;
  const profile = useAccount().dbProfile?.display_name ?? null;
  hook = useSignOut();
  screen = { path: pathname, userId, profile };
  visits.push({ path: pathname, userId });
  return null;
}

function Actions() {
  ({ signOutAuth } = useAuthSession());
  return createElement(
    AppActionsContext.Provider,
    { value: { signOut: signOutAuth } as unknown as AppActions },
    createElement(Probe),
  );
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(async () => {
  visits = [];
  mocks.signOut.mockReset().mockResolvedValue({ error: null });
  mocks.cleanupForSignOut.mockReset().mockResolvedValue(undefined);
  root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(
          MemoryRouter,
          { initialEntries: ['/profile'] },
          createElement(AuthProvider, null, createElement(Actions)),
        ),
      ),
    ),
  );
  const handlers = mocks.handlers as AuthSessionHandlers;
  await act(async () => {
    handlers.setSession({ user: { id: 'u1' } } as never);
    await handlers.hydrate('u1');
    handlers.onSettled();
  });
  expect(screen).toEqual({ path: '/profile', userId: 'u1', profile: 'Nok' });
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  localStorage.clear();
});

const SIGNED_OUT = { path: '/discover', userId: null, profile: null };

describe('useSignOut', () => {
  it('goes to Discover only after the session is cleared', async () => {
    const cleanup = deferred();
    mocks.cleanupForSignOut.mockReturnValue(cleanup.promise);
    await act(async () => void hook.signOut());
    expect(hook.signingOut).toBe(true);
    expect(screen.path).toBe('/profile');
    expect(screen.userId).toBe('u1');

    await act(async () => cleanup.resolve());
    expect(screen).toEqual(SIGNED_OUT);
    expect(hook.signingOut).toBe(false);
    expect(visits).not.toContainEqual({ path: '/discover', userId: 'u1' });
  });

  it('ignores a second tap while sign-out is in flight', async () => {
    const cleanup = deferred();
    mocks.cleanupForSignOut.mockReturnValue(cleanup.promise);
    await act(async () => {
      void hook.signOut();
      void hook.signOut();
    });
    await act(async () => void hook.signOut());
    await act(async () => cleanup.resolve());
    expect(mocks.cleanupForSignOut).toHaveBeenCalledTimes(1);
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(screen).toEqual(SIGNED_OUT);
  });

  it('signs out of this device only, after the push cleanup', async () => {
    await act(async () => hook.signOut());
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mocks.cleanupForSignOut.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.signOut.mock.invocationCallOrder[0],
    );
  });

  it('still signs out when the push cleanup throws', async () => {
    mocks.cleanupForSignOut.mockRejectedValue(new Error('push'));
    await act(async () => hook.signOut());
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(screen).toEqual(SIGNED_OUT);
  });

  it('still signs out when Supabase throws', async () => {
    mocks.signOut.mockRejectedValue(new Error('network'));
    await act(async () => hook.signOut());
    expect(screen).toEqual(SIGNED_OUT);
  });

  it.each([
    ['returns an error', () => Promise.resolve({ error: new Error('no') })],
    ['throws', () => Promise.reject(new Error('no'))],
  ])(
    'removes a session that is still saved when Supabase %s',
    async (_name, answer) => {
      vi.stubEnv('VITE_SUPABASE_URL', 'https://ref.supabase.co');
      localStorage.setItem('sb-ref-auth-token', '{}');
      localStorage.setItem('sb-ref-auth-token-user', '{}');
      localStorage.setItem('sb-ref-auth-token-code-verifier', 'v');
      localStorage.setItem('sb-other-auth-token', '{}');
      mocks.signOut.mockImplementation(answer);
      await act(async () => hook.signOut());
      expect(
        Object.keys(localStorage).filter((key) => key.startsWith('sb-')),
      ).toEqual(['sb-other-auth-token']);
      expect(screen).toEqual(SIGNED_OUT);
    },
  );

  it('does not wait forever for the server to revoke the token', async () => {
    vi.useFakeTimers();
    mocks.signOut.mockReturnValue(new Promise(() => {}));
    await act(async () => void hook.signOut());
    await act(async () => vi.advanceTimersByTimeAsync(2_000));
    expect(screen).toEqual(SIGNED_OUT);
  });
});

describe('signOutAuth for one User', () => {
  it('leaves the push subscription of a User who signed in meanwhile', async () => {
    let kept = false;
    await act(async () => {
      const done = signOutAuth('u1');
      (mocks.handlers as AuthSessionHandlers).setSession({
        user: { id: 'u2' },
      } as never);
      kept = await done;
    });
    expect(kept).toBe(true);
    expect(mocks.cleanupForSignOut).not.toHaveBeenCalled();
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(screen.userId).toBe('u2');
  });

  it('ignores an old saved session of another User when storage is full', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://ref.supabase.co');
    localStorage.setItem('sb-ref-auth-token', '{"user":{"id":"u2"}}');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    let kept = true;
    await act(async () => {
      kept = await signOutAuth('u1');
    });
    expect(kept).toBe(false);
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(screen.userId).toBeNull();
  });
});
