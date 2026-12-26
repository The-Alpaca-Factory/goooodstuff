// @vitest-environment jsdom
// Where the saved User stands in for the signed-in User, it counts only when auth-js saves its session (#842).
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthSessionHandlers } from '../../src/store/authSession';
import type { AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.hoisted(() => vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co'));

const m = vi.hoisted(() => ({
  userChanged: vi.fn(async () => undefined),
  resync: vi.fn(async () => undefined),
  showToast: vi.fn(),
  handlers: null as unknown,
}));
vi.mock('../../src/store/authSession', () => ({
  startAuthSession: (handlers: unknown) => {
    m.handlers = handlers;
    return () => {};
  },
}));
vi.mock('../../src/pwa/pushClient', () => ({
  pushClient: { userChanged: m.userChanged, resync: m.resync },
  clearAppBadge: vi.fn(),
}));
vi.mock('../../src/store/toast', () => ({
  useToastActions: () => ({ showToast: m.showToast }),
}));

const KEY = 'sb-x-auth-token';
const original = Storage.prototype.setItem;
const fillStorage = () =>
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError');
  });

// What auth-js decides when the client is made
async function makeClient(full: boolean) {
  localStorage.setItem(
    KEY,
    JSON.stringify({ access_token: 't', user: { id: 'other' } }),
  );
  if (full) fillStorage();
  const { dropLateSignIns } = await import('../../src/lib/staleAuthAnswers');
  dropLateSignIns(fetch, () => null);
}

let root: Root;
const visitor = { authLoading: false, user: null, offlineUserId: null };
const signedIn = { ...visitor, user: { id: 'me' } };

async function render(value: object, child: () => ReactNode) {
  // After resetModules the context must come from the same module as its readers
  const { AuthFake } = await import('./fakes/authFake');
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(
          AuthFake,
          { value: value as unknown as AuthFakeValue },
          createElement(child),
        ),
      ),
    ),
  );
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  localStorage.clear();
  root = createRoot(document.createElement('div'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  Storage.prototype.setItem = original;
});

describe('with full storage and an old saved session of another User', () => {
  it('keeps what a visitor typed when they sign in', async () => {
    await makeClient(true);
    const { useUserChangeKey } =
      await import('../../src/hooks/useUserChangeKey');
    let key = -1;
    const Probe = () => {
      key = useUserChangeKey();
      return null;
    };
    await render(visitor, Probe);
    await render(signedIn, Probe);
    expect(key).toBe(0);
  });

  it('gives the push subscription no User after a sign-out', async () => {
    await makeClient(true);
    const { PushSync } = await import('../../src/components/PushSync');
    await render(signedIn, PushSync);
    await render(visitor, PushSync);
    expect(m.userChanged).toHaveBeenLastCalledWith('me', null);
    expect(m.resync).not.toHaveBeenCalledWith('other');
  });

  it('lets a visitor save a Listing', async () => {
    await makeClient(true);
    const { useSavedListingsStore } =
      await import('../../src/store/useSavedListingsStore');
    let store!: ReturnType<typeof useSavedListingsStore>;
    const Probe = () => {
      store = useSavedListingsStore();
      return null;
    };
    await render(visitor, Probe);
    await act(async () => store.toggleSave('pottery'));
    expect(store.saved.savedSlugs).toEqual(['pottery']);
  });

  it('records a sign-out that ended while the app was closed', async () => {
    await makeClient(true);
    const { confirmDeviceUser, readDeviceUser } =
      await import('../../src/checkout/checkoutOwner');
    const { AuthProvider } = await import('../../src/store/AuthContext');
    // The device record was written while the storage still had room
    Storage.prototype.setItem = original;
    vi.restoreAllMocks();
    confirmDeviceUser('me');
    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(AuthProvider, null),
        ),
      ),
    );
    const handlers = m.handlers as AuthSessionHandlers;
    await act(async () => handlers.onSettled());
    expect(readDeviceUser()).toBeNull();
  });

  it('does not wait for storage to name a new User', async () => {
    await makeClient(true);
    const { waitForStoredAuthUser } =
      await import('../../src/lib/storedAuthWait');
    expect(waitForStoredAuthUser('me', () => undefined)).toBeNull();
  });
});

describe('with storage that filled up after the client was made', () => {
  it('still respects the saved session of another User', async () => {
    await makeClient(false);
    fillStorage();
    const { isSessionOfAnother } = await import('../../src/lib/ownRead');
    expect(isSessionOfAnother('me')).toBe(true);
  });
});

it('tests storage only when the saved User is somebody else', async () => {
  localStorage.setItem(KEY, JSON.stringify({ user: { id: 'me' } }));
  const { isSessionOfAnother } = await import('../../src/lib/ownRead');
  const setItem = vi.spyOn(Storage.prototype, 'setItem');
  expect(isSessionOfAnother('me')).toBe(false);
  expect(setItem).not.toHaveBeenCalled();
});
