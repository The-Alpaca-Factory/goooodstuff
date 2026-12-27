// @vitest-environment jsdom
// Where the saved User stands in for the signed-in User, it counts only when auth-js saves its session (#842).
import { act, createElement, useState, type ReactNode } from 'react';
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
  posthog: {
    init: vi.fn(),
    opt_in_capturing: vi.fn(),
    get_property: () => 'identified',
    get_distinct_id: () => 'me',
    reset: vi.fn(),
    identify: vi.fn(),
    capture: vi.fn(),
  },
}));
vi.mock('posthog-js/no-external', () => ({ default: m.posthog }));
vi.mock('posthog-js/dist/web-vitals', () => ({}));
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
const NOT_STORED =
  'Could not update your saved activities. The browser storage is full or blocked.';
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

  it('treats a visitor who saves a Listing as a visitor', async () => {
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
    expect(store.saved.savedStatus).toBe('ready');
    expect(m.showToast).toHaveBeenLastCalledWith(NOT_STORED);
  });

  // The record was written while the storage still had room
  async function settleWithRecord() {
    await makeClient(true);
    const { confirmDeviceUser, readDeviceUser } =
      await import('../../src/checkout/checkoutOwner');
    const { AuthProvider } = await import('../../src/store/AuthContext');
    Storage.prototype.setItem = original;
    vi.restoreAllMocks();
    return async (recorded: string, saved: string | null) => {
      if (saved === null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, JSON.stringify({ user: { id: saved } }));
      confirmDeviceUser(recorded);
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
      return readDeviceUser();
    };
  }

  it.each([
    ['nothing is saved', null],
    ['an old session of another User is saved', 'other'],
  ])(
    'records a sign-out that ended while the app was closed, when %s',
    async (_name, saved) => {
      const settleWith = await settleWithRecord();
      expect(await settleWith('me', saved)).toBeNull();
    },
  );

  // This tab has no User; a Guest then signs in in another tab, which saves the session and the record
  it('keeps the record of a User whose session is saved', async () => {
    const settleWith = await settleWithRecord();
    expect(await settleWith('guest', 'guest')).toBe('guest');
  });

  it('keeps what a visitor typed in the onboarding form', async () => {
    await makeClient(true);
    const { FormPerUser } =
      await import('../../src/components/onboarding/FormPerUser');
    const { MemoryRouter } = await import('react-router-dom');
    let mounts = 0;
    const Form = () => {
      useState(() => (mounts += 1));
      return null;
    };
    const Probe = () =>
      createElement(MemoryRouter, {
        children: createElement(FormPerUser, { form: Form }),
      });
    await render(visitor, Probe);
    await render(signedIn, Probe);
    expect(mounts).toBe(1);
  });

  it('keeps the checkout details that a visitor typed', async () => {
    await makeClient(true);
    const { useCheckoutDetails } =
      await import('../../src/components/booking/useCheckoutDetails');
    let resets = -1;
    const location = { pathname: '/listings/pottery/book', state: null };
    const Probe = () => {
      resets = useCheckoutDetails(location as never).resetCount;
      return null;
    };
    await render(visitor, Probe);
    await render(signedIn, Probe);
    expect(resets).toBe(0);
  });

  it('keeps the signed-in User identified in analytics', async () => {
    vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test');
    await makeClient(true);
    const analytics = await import('../../src/services/analytics');
    analytics.identify('me');
    analytics.setAnalyticsConsent(true);
    await vi.waitFor(() => expect(m.posthog.init).toHaveBeenCalled());
    await vi.waitFor(() => expect(m.posthog.identify).toHaveBeenCalled());
    analytics.track('login_completed', { method: 'password' });
    expect(m.posthog.reset).not.toHaveBeenCalled();
  });

  it('sends a sign-in when the saved session changes while the client loads', async () => {
    await makeClient(true);
    const signInWithPassword = vi.fn(async () => ({
      data: { session: null },
      error: null,
    }));
    vi.doMock('../../src/lib/supabase', () => ({
      // Another tab saves its session meanwhile: the storage has room again
      getSupabase: async () => {
        Storage.prototype.setItem = original;
        vi.restoreAllMocks();
        localStorage.setItem(KEY, JSON.stringify({ user: { id: 'third' } }));
      },
      supabase: { auth: { signInWithPassword } },
    }));
    const { SignInSessionProvider, useAuthActions } =
      await import('../../src/store/useAuthActions');
    let actions!: ReturnType<typeof useAuthActions>;
    const Probe = () => {
      actions = useAuthActions();
      return null;
    };
    await act(async () =>
      root.render(
        createElement(SignInSessionProvider, {
          applySignedInSession: vi.fn(),
          children: createElement(Probe),
        }),
      ),
    );
    await act(
      async () => void (await actions.signInWithPassword('a@b.c', 'x')),
    );
    vi.doUnmock('../../src/lib/supabase');
    expect(signInWithPassword).toHaveBeenCalled();
  });

  it('does not wait for storage to name a new User', async () => {
    await makeClient(true);
    const { waitForStoredAuthUser } =
      await import('../../src/lib/storedAuthWait');
    expect(waitForStoredAuthUser('me', () => undefined)).toBeNull();
  });
});

// The wired push client: with push unsupported here, dropping shows as a removed marker
describe('the push subscription with full storage at start', () => {
  const MARKER = 'goooodstuff_push_synced_v1';
  const open = async (markerOwner: string) => {
    localStorage.setItem(MARKER, `${markerOwner}|endpoint|auth`);
    await makeClient(true);
    const actual = await vi.importActual<
      typeof import('../../src/pwa/pushClient')
    >('../../src/pwa/pushClient');
    return actual.pushClient;
  };
  const kept = () => localStorage.getItem(MARKER) !== null;

  // makeClient saves the session of `other`: here it is the User's own, which the tab cannot read
  it('stays for the User of the saved session, in a tab with no User', async () => {
    const pushClient = await open('other');
    await pushClient.resync(null);
    expect(kept()).toBe(true);
  });

  it('goes when another User saved it', async () => {
    const pushClient = await open('someone');
    await pushClient.resync(null);
    expect(kept()).toBe(false);
  });

  it('goes when the tab has a User who is not the one of the old saved session', async () => {
    const pushClient = await open('other');
    await pushClient.resync('me');
    expect(kept()).toBe(false);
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
