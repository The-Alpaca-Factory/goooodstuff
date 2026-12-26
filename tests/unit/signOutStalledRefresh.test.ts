// @vitest-environment jsdom
// Uses the real auth-js client with a fake network: the fix depends on how auth-js treats a refresh that ends late.
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../src/pwa/pushClient', () => ({
  pushClient: {
    cleanupForSignOut: vi.fn(async () => undefined),
    userChanged: vi.fn(async () => undefined),
    resync: vi.fn(async () => undefined),
  },
}));
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: vi.fn(async () => ({ studio: null })),
  updateProfile: vi.fn(),
}));

const KEY = 'sb-stalled-auth-token';
const APP_KEY = 'goooodstuff_poc_v1';

const sessionFor = (id: string, expiresIn: number) => ({
  access_token: `access-${id}`,
  refresh_token: `refresh-${id}`,
  token_type: 'bearer',
  expires_in: expiresIn,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  user: { id, aud: 'authenticated', email: `${id}@example.test` },
});
const store = (id: string, expiresIn: number) =>
  localStorage.setItem(KEY, JSON.stringify(sessionFor(id, expiresIn)));
const savedKeys = () =>
  Object.keys(localStorage).filter((key) => key.startsWith(KEY));
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

let root: Root;
let requests: string[];
// The token of each revoke request
let revoked: string[];
let refresh: { finish: (response: Response) => void };
let logout: () => Promise<Response>;
let newSignIn: unknown;
let refreshDown: boolean;
let userId: string | null;
let offlineUserId: string | null;
// No connection: every request fails
let offline: boolean;
let signOut: () => Promise<void>;
let signIn: (
  email: string,
  password: string,
) => Promise<{ error: string | null }>;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await new Promise((r) => setImmediate(r));
  });
}

async function openApp() {
  const { AuthProvider } = await import('../../src/store/AuthContext');
  const { useAuthSession } = await import('../../src/store/auth');
  const { useAuthActions } = await import('../../src/store/useAuthActions');
  const { createQueryClient } = await import('../../src/lib/queryClient');
  function Probe() {
    const auth = useAuthSession();
    userId = auth.user?.id ?? null;
    offlineUserId = auth.offlineUserId;
    signOut = auth.signOutAuth;
    signIn = useAuthActions().signInWithPassword;
    return null;
  }
  await act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(AuthProvider, null, createElement(Probe)),
      ),
    ),
  );
  await settle();
}

// Signs out and lets the time limit pass
async function signOutAndWait() {
  let done = false;
  await act(async () => void signOut().then(() => (done = true)));
  await settle();
  await act(() => vi.advanceTimersByTimeAsync(2_000));
  await settle();
  expect(done).toBe(true);
  expect(userId).toBeNull();
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://stalled.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  localStorage.clear();
  localStorage.setItem(APP_KEY, '{"savedSlugs":["pottery"]}');
  requests = [];
  revoked = [];
  refresh = { finish: () => undefined };
  refreshDown = false;
  offline = false;
  logout = async () => new Response(null, { status: 204 });
  vi.stubGlobal('fetch', async (input: RequestInfo, init?: RequestInit) => {
    const { pathname, search } = new URL(String(input), 'https://app.test');
    requests.push(pathname + search);
    if (offline) throw new TypeError('Failed to fetch');
    if (pathname.endsWith('/logout')) {
      revoked.push(new Headers(init?.headers).get('Authorization') ?? '');
    }
    if (search.includes('grant_type=password')) return json(newSignIn);
    if (pathname.endsWith('/token')) {
      if (refreshDown) return json({}, 503);
      return new Promise<Response>((finish) => (refresh = { finish }));
    }
    if (pathname.endsWith('/logout')) return logout();
    if (pathname.endsWith('/user')) return json(sessionFor('u1', 3600).user);
    return json({});
  });
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function openSignedIn() {
  store('u1', 3600);
  await openApp();
  // The first load of supabase-js can take a while
  await vi.waitFor(async () => {
    await settle();
    expect(userId).toBe('u1');
  });
}

async function openSignedInThenExpire() {
  await openSignedIn();
  store('u1', -60);
}

// Each sign-in gets its own tokens, also for the same User
async function signInAs(id: string, token: string) {
  newSignIn = {
    ...sessionFor(id, 3600),
    access_token: token,
    refresh_token: `refresh-${token}`,
  };
  await act(async () => {
    expect(await signIn('new@example.test', 'x')).toEqual({ error: null });
  });
  await settle();
}

describe('sign-out with an expired token and a refresh that stalls', () => {
  it('leaves no saved session, and keeps the other saved data', async () => {
    await openSignedInThenExpire();
    localStorage.setItem(`${KEY}-user`, '{}');
    localStorage.setItem(`${KEY}-code-verifier`, 'v');
    await signOutAndWait();
    expect(requests.some((r) => r.includes('/token'))).toBe(true);
    expect(savedKeys()).toEqual([]);
    expect(localStorage.getItem(APP_KEY)).toBe('{"savedSlugs":["pottery"]}');
  });

  it('stays signed out when the refresh ends later', async () => {
    await openSignedInThenExpire();
    await signOutAndWait();
    refresh.finish(json(sessionFor('u1', 3600)));
    await settle();
    expect(savedKeys()).toEqual([]);
    expect(userId).toBeNull();
  });

  it('also works when the app opened with the expired token', async () => {
    store('u1', -60);
    await openApp();
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    await settle();
    await signOutAndWait();
    expect(savedKeys()).toEqual([]);
    refresh.finish(json(sessionFor('u1', 3600)));
    await settle();
    expect(savedKeys()).toEqual([]);
    expect(userId).toBeNull();
  });

  it('tells the other tabs', async () => {
    const events: string[] = [];
    const otherTab = new BroadcastChannel(KEY);
    otherTab.onmessage = ({ data }) => events.push(data.event);
    try {
      await openSignedInThenExpire();
      await signOutAndWait();
      await settle();
      expect(events).toContain('SIGNED_OUT');
    } finally {
      otherTab.close();
    }
  });
});

describe('a new sign-in while the refresh of the old sign-out still stalls', () => {
  const rejected = { error_code: 'refresh_token_not_found', msg: 'gone' };
  it.each([
    ['succeeds', 'u2', () => json(sessionFor('u1', 3600))],
    ['is rejected', 'u2', () => json(rejected, 400)],
    ['fails after its retries', 'u2', () => json({}, 503)],
    ['succeeds, for the same User', 'u1', () => json(sessionFor('u1', 3600))],
  ])('stays when the refresh %s', async (_name, nextId, answer) => {
    await openSignedInThenExpire();
    await signOutAndWait();
    await signInAs(nextId, 'new');

    refreshDown = true;
    refresh.finish(answer());
    await settle();
    // Longer than all the retries of auth-js
    await act(() => vi.advanceTimersByTimeAsync(90_000));
    await settle();
    expect(userId).toBe(nextId);
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}').access_token).toBe(
      'new',
    );
    // Only the signed-out session may be revoked
    expect(revoked).not.toContain('Bearer new');
  });
});

describe('a refresh that stalls from the start of the app', () => {
  it('does not end a later sign-in when someone signed in and out before it ends', async () => {
    store('u1', -60);
    await openApp();
    // The app stops waiting for the saved session and shows the signed-out screen
    await vi.waitFor(async () => {
      await settle();
      expect(requests.some((r) => r.includes('/token'))).toBe(true);
    });
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    await settle();
    await signInAs('u2', 'second');
    expect(userId).toBe('u2');
    await signOutAndWait();
    expect(savedKeys()).toEqual([]);
    await signInAs('u3', 'third');

    refresh.finish(json(sessionFor('u1', 3600)));
    await settle();
    expect(userId).toBe('u3');
    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}').access_token).toBe(
      'third',
    );
    expect(revoked).not.toContain('Bearer third');
  });
});

describe('sign-out with an expired token and a quick refresh', () => {
  it('asks the server to revoke the session once', async () => {
    await openSignedInThenExpire();
    await act(async () => void signOut());
    await settle();
    refresh.finish(json(sessionFor('u1', 3600)));
    await settle();
    expect(requests.filter((r) => r.includes('/logout'))).toHaveLength(1);
    expect(savedKeys()).toEqual([]);
    expect(userId).toBeNull();
  });
});

describe('sign-out with a valid token', () => {
  it('removes the session and asks the server to revoke it once', async () => {
    await openSignedIn();
    await act(async () => signOut());
    expect(savedKeys()).toEqual([]);
    expect(requests.filter((r) => r.includes('/logout'))).toEqual([
      '/auth/v1/logout?scope=local',
    ]);
    expect(userId).toBeNull();
  });

  it.each([
    ['answers with an error', async () => json({ msg: 'boom' }, 500)],
    ['cannot be reached', () => Promise.reject(new TypeError('fetch failed'))],
  ])('removes the session when the server %s', async (_name, answer) => {
    await openSignedIn();
    logout = answer;
    await act(async () => signOut());
    expect(savedKeys()).toEqual([]);
    expect(userId).toBeNull();
  });
});

describe('sign-out of an offline User', () => {
  // The app opens with an expired token and no connection
  async function openOffline() {
    store('u1', -60);
    offline = true;
    await openApp();
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    // The first load of supabase-js can take a while
    await vi.waitFor(async () => {
      await settle();
      expect(offlineUserId).toBe('u1');
    });
  }

  async function reconnect() {
    offline = false;
    await act(async () => void window.dispatchEvent(new Event('online')));
    await act(() => vi.advanceTimersByTimeAsync(90_000));
    await settle();
  }

  it('ends the session, the Tickets and the checkout owner at once', async () => {
    const { offlineBookings } = await import('../../src/lib/offlineBookings');
    const { confirmDeviceUser, readDeviceUser } =
      await import('../../src/checkout/checkoutOwner');
    const clear = vi.spyOn(offlineBookings, 'clear');
    confirmDeviceUser('u1');
    await openOffline();
    await signOutAndWait();
    expect(offlineUserId).toBeNull();
    expect(savedKeys()).toEqual([]);
    expect(clear).toHaveBeenCalled();
    expect(readDeviceUser()).toBeNull();
  });

  it('stays signed out when the connection returns', async () => {
    await openOffline();
    await signOutAndWait();
    await reconnect();
    expect(userId).toBeNull();
    expect(offlineUserId).toBeNull();
    expect(savedKeys()).toEqual([]);
  });

  it('tells the other tabs', async () => {
    const events: string[] = [];
    const otherTab = new BroadcastChannel(KEY);
    otherTab.onmessage = ({ data }) => events.push(data.event);
    try {
      await openOffline();
      await signOutAndWait();
      await act(() => vi.advanceTimersByTimeAsync(90_000));
      await settle();
      expect(events).toContain('SIGNED_OUT');
    } finally {
      otherTab.close();
    }
  });

  it('tells the other tabs while the refresh from the start still hangs', async () => {
    const events: string[] = [];
    const otherTab = new BroadcastChannel(KEY);
    otherTab.onmessage = ({ data }) => events.push(data.event);
    try {
      store('u1', -60);
      await openApp();
      await act(() => vi.advanceTimersByTimeAsync(3_000));
      await vi.waitFor(async () => {
        await settle();
        expect(offlineUserId).toBe('u1');
      });
      await signOutAndWait();
      await vi.waitFor(() => expect(events).toContain('SIGNED_OUT'));
    } finally {
      otherTab.close();
    }
  });

  it('stays signed out when a refresh from before answers late', async () => {
    store('u1', -60);
    await openApp();
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    await vi.waitFor(async () => {
      await settle();
      expect(offlineUserId).toBe('u1');
    });
    await signOutAndWait();
    expect(offlineUserId).toBeNull();
    refresh.finish(json(sessionFor('u1', 3600)));
    await settle();
    expect(userId).toBeNull();
    expect(offlineUserId).toBeNull();
    expect(savedKeys()).toEqual([]);
  });

  // Last: the module mock slows the next load of supabase-js past the wait of openOffline
  it('works when the client chunk never loaded', async () => {
    vi.doMock('@supabase/supabase-js', () => {
      throw new TypeError('Failed to fetch dynamically imported module');
    });
    const events: string[] = [];
    const otherTab = new BroadcastChannel(KEY);
    otherTab.onmessage = ({ data }) => events.push(data.event);
    try {
      const { offlineBookings } = await import('../../src/lib/offlineBookings');
      const { confirmDeviceUser, readDeviceUser } =
        await import('../../src/checkout/checkoutOwner');
      const clear = vi.spyOn(offlineBookings, 'clear');
      confirmDeviceUser('u1');
      await openOffline();
      await signOutAndWait();
      expect(offlineUserId).toBeNull();
      expect(savedKeys()).toEqual([]);
      expect(clear).toHaveBeenCalled();
      expect(readDeviceUser()).toBeNull();
      expect(requests.filter((r) => r.includes('/auth/'))).toEqual([]);
      await vi.waitFor(() => expect(events).toContain('SIGNED_OUT'));
    } finally {
      otherTab.close();
      vi.doUnmock('@supabase/supabase-js');
    }
  });
});
