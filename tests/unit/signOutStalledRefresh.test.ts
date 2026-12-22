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
let refresh: { finish: (response: Response) => void };
let logout: () => Promise<Response>;
let userId: string | null;
let signOut: () => Promise<void>;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await new Promise((r) => setImmediate(r));
  });
}

async function openApp() {
  const { AuthProvider } = await import('../../src/store/AuthContext');
  const { useAuthSession } = await import('../../src/store/auth');
  const { createQueryClient } = await import('../../src/lib/queryClient');
  function Probe() {
    const auth = useAuthSession();
    userId = auth.user?.id ?? null;
    signOut = auth.signOutAuth;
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
  refresh = { finish: () => undefined };
  logout = async () => new Response(null, { status: 204 });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const { pathname, search } = new URL(String(input), 'https://app.test');
    requests.push(pathname + search);
    if (pathname.endsWith('/token')) {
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
