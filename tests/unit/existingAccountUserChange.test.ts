// @vitest-environment jsdom
// “I already have an account” while another tab signs in as another User (#785).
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
  getSession: vi.fn(),
  cleanupForSignOut: vi.fn(),
  deleteEmptyUser: vi.fn(),
  clearTickets: vi.fn(async () => undefined),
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
vi.mock('../../src/lib/offlineBookings', () => ({
  offlineBookings: {
    clear: mocks.clearTickets,
    setActiveUser: vi.fn(),
    reconcile: vi.fn(async () => undefined),
  },
}));
vi.mock('../../src/store/authSession', () => ({
  startAuthSession: (handlers: unknown) => {
    mocks.handlers = handlers;
    return () => {};
  },
}));
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: vi.fn(async () => ({ studio: null })),
  updateProfile: vi.fn(),
}));
vi.mock('../../src/services/savedListingsService', () => ({
  fetchSavedSlugs: async (userId: string) => ({
    slugs: userId === 'a' ? ['clay'] : [],
    error: null,
  }),
  addSavedListings: async () => ({ added: [], gone: [], error: null }),
  removeSavedListing: async () => ({ error: null }),
}));
vi.mock('../../src/services/deleteEmptyUserService', () => ({
  deleteEmptyUser: mocks.deleteEmptyUser,
}));

import { createQueryClient } from '../../src/lib/queryClient';
import {
  readGuestHandoff,
  saveGuestHandoff,
} from '../../src/checkout/guestHandoff';
import { useExistingAccountKeepingSaved } from '../../src/hooks/useExistingAccountKeepingSaved';
import type { ExistingAccountAction } from '../../src/hooks/useExistingAccount';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { AuthProvider } from '../../src/store/AuthContext';
import { useAuthSession } from '../../src/store/auth';
import { savedDevice } from '../../src/store/savedDevice';
import { useToast } from '../../src/store/toast';
import { ToastProvider } from '../../src/store/ToastContext';

const SESSION_KEY = 'sb-ref-auth-token';
const path = '/listings/clay-ari/review';

let root: Root;
let action: ExistingAccountAction;
let screen: { path: string; userId: string | null; toast: string | null };
const hold = vi.fn();

function Probe() {
  action = useExistingAccountKeepingSaved(`${path}?handoff=n1`, hold);
  screen = {
    path: useLocation().pathname,
    userId: useAuthSession().user?.id ?? null,
    toast: useToast().toast,
  };
  return null;
}

const handlers = () => mocks.handlers as AuthSessionHandlers;

async function flush() {
  await act(async () => {
    for (let i = 0; i < 8; i += 1) await new Promise((r) => setImmediate(r));
  });
}

// What auth-js saves; with site data blocked there is nothing to read
const store = (id: string) =>
  localStorage.setItem(SESSION_KEY, JSON.stringify({ user: { id } }));
const storedId = () =>
  (
    JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as {
      user: { id: string };
    } | null
  )?.user.id ?? null;

async function signInAs(
  id: string,
  { saved = true, heard = true }: { saved?: boolean; heard?: boolean } = {},
) {
  if (saved) store(id);
  if (heard) {
    await act(async () => handlers().setSession({ user: { id } } as never));
  }
  await flush();
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

async function start() {
  await act(async () => action.start());
  await flush();
}

const onDevice = () => savedDevice.read().saved;
const handoff = () => readGuestHandoff(path, 'n1');

beforeEach(async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://ref.supabase.co');
  localStorage.clear();
  savedDevice.write(() => ({ saved: [], claimed: {}, deletedUserId: null }));
  hold.mockReset();
  mocks.clearTickets.mockClear();
  mocks.cleanupForSignOut.mockReset().mockResolvedValue(undefined);
  mocks.deleteEmptyUser.mockReset().mockResolvedValue({ error: null });
  mocks.getSession
    .mockReset()
    .mockResolvedValue({ data: { session: null }, error: null });
  // As auth-js does: the saved session is gone before the server answers
  mocks.signOut.mockReset().mockImplementation(async () => {
    localStorage.removeItem(SESSION_KEY);
    return { error: null };
  });
  root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(
          MemoryRouter,
          { initialEntries: ['/onboarding'] },
          createElement(
            AuthProvider,
            null,
            createElement(
              ToastProvider,
              null,
              createElement(AppStoreProvider, null, createElement(Probe)),
            ),
          ),
        ),
      ),
    ),
  );
  store('a');
  await act(async () => {
    handlers().setSession({ user: { id: 'a' } } as never);
    await handlers().hydrate('a');
    handlers().onSettled();
  });
  await flush();
  saveGuestHandoff(
    path,
    { name: 'Name of A', ownerId: 'a' },
    localStorage,
    Date.now(),
    'n1',
  );
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

function expectLeftAlone(userId = 'b') {
  expect(screen).toEqual({ path: '/onboarding', userId, toast: null });
  expect(action).toMatchObject({ pending: false, error: null });
  expect(hold).toHaveBeenLastCalledWith(false);
  expect(onDevice()).toEqual([]);
}

describe('another User signs in while the delete runs (#785)', () => {
  it.each([
    ['this tab has heard of it', {}],
    ['only storage shows it', { heard: false }],
    ['site storage is blocked', { saved: false }],
  ])('leaves that User alone when %s', async (_name, how) => {
    if ('saved' in how) localStorage.removeItem(SESSION_KEY);
    const deletion = deferred<{ error: null }>();
    mocks.deleteEmptyUser.mockReturnValue(deletion.promise);
    await start();
    await signInAs('b', how);
    mocks.clearTickets.mockClear();
    await act(async () => deletion.resolve({ error: null }));
    await flush();

    expectLeftAlone('heard' in how ? 'a' : 'b');
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.cleanupForSignOut).not.toHaveBeenCalled();
    expect(mocks.clearTickets).not.toHaveBeenCalled();
    expect(handoff()).toEqual({ name: 'Name of A', ownerId: 'a' });
  });
});

describe('another User signs in during the sign-out waits (#785)', () => {
  it.each([
    ['the push clean-up', mocks.cleanupForSignOut, undefined],
    [
      'the session read',
      mocks.getSession,
      { data: { session: null }, error: null },
    ],
  ])('does not sign that User out after %s', async (_name, wait, answer) => {
    const held = deferred<unknown>();
    wait.mockReturnValueOnce(held.promise);
    await start();
    expect(wait).toHaveBeenCalled();
    await signInAs('b');
    await act(async () => held.resolve(answer));
    await flush();

    expectLeftAlone();
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(storedId()).toBe('b');
    // Cleared while the deleted User was signed in, and not saved again for the next one
    expect(handoff()).toEqual({});
  });

  it('keeps that User when the server revoke ends', async () => {
    const revoke = deferred<{ error: null }>();
    mocks.signOut.mockImplementation(() => {
      localStorage.removeItem(SESSION_KEY);
      return revoke.promise;
    });
    await start();
    await signInAs('b');
    await act(async () => revoke.resolve({ error: null }));
    await flush();

    expectLeftAlone();
    expect(storedId()).toBe('b');
    expect(handoff()).toEqual({});
  });

  it('keeps the saved session of that User when the sign-out stalls', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    mocks.signOut.mockReturnValue(new Promise(() => {}));
    await start();
    await signInAs('b');
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    await flush();

    expectLeftAlone();
    expect(storedId()).toBe('b');
  });
});

describe('nobody else signs in (#785)', () => {
  it('signs out, keeps the details and takes the list to the device', async () => {
    await start();

    expect(screen).toMatchObject({ path: '/login', userId: null });
    expect(screen.toast).not.toBeNull();
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(onDevice()).toEqual(['clay']);
    expect(handoff()).toMatchObject({ name: 'Name of A' });
  });
});
