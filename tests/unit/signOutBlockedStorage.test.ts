// @vitest-environment jsdom
// Real auth-js with blocked site storage: the session lives only in the memory of the tab (#833).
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

const sessionFor = (id: string, token: string, expiresIn: number) => ({
  access_token: `access-${token}`,
  refresh_token: `refresh-${token}`,
  token_type: 'bearer',
  expires_in: expiresIn,
  expires_at: Math.floor(Date.now() / 1000) + expiresIn,
  user: { id, aud: 'authenticated', email: `${id}@example.test` },
});
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

let root: Root;
let logouts: string[];
let refresh: {
  finish: (response: Response) => void;
  fail: (error: Error) => void;
} | null;
let refreshDown: boolean;
let newSignIn: unknown;
let userId: string | null;
// Each User the tab showed, in order
let shown: Array<string | null>;
let signOut: () => Promise<boolean>;
let signIn: (email: string, password: string) => Promise<unknown>;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await new Promise((r) => setImmediate(r));
  });
}
const pass = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await settle();
};

async function openApp() {
  const { AuthProvider } = await import('../../src/store/AuthContext');
  const { useAuthSession } = await import('../../src/store/auth');
  const { useAuthActions } = await import('../../src/store/useAuthActions');
  const { createQueryClient } = await import('../../src/lib/queryClient');
  function Probe() {
    const auth = useAuthSession();
    userId = auth.user?.id ?? null;
    shown.push(userId);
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

async function signInAs(id: string, token: string, expiresIn = 3600) {
  newSignIn = sessionFor(id, token, expiresIn);
  await act(async () => void (await signIn('new@example.test', 'x')));
  await settle();
  expect(userId).toBe(id);
}

async function signOutAndWait() {
  let done = false;
  await act(async () => void signOut().then(() => (done = true)));
  await settle();
  await pass(2_000);
  expect(done).toBe(true);
  expect(userId).toBeNull();
}

async function heldSession() {
  const { supabase } = await import('../../src/lib/supabase');
  let session: unknown = 'unread';
  await act(
    async () =>
      void supabase.auth
        .getSession()
        .then(({ data }) => (session = data.session)),
  );
  // Longer than all the retries of auth-js
  await pass(90_000);
  return session;
}

// Signed in, then 2 hours on, so the next session read asks for a refresh that does not answer
async function signOutDuringStalledRefresh() {
  await openApp();
  await signInAs('u1', 'u1');
  vi.setSystemTime(Date.now() + 2 * 3600_000);
  await signOutAndWait();
  expect(refresh).not.toBeNull();
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_SUPABASE_URL', 'https://blocked.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('blocked', 'SecurityError');
  });
  logouts = [];
  shown = [];
  refresh = null;
  refreshDown = false;
  vi.stubGlobal(
    'fetch',
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname, search } = new URL(String(input), 'https://app.test');
      if (search.includes('grant_type=password')) return json(newSignIn);
      if (pathname.endsWith('/token')) {
        if (refreshDown) return json({}, 503);
        return new Promise<Response>(
          (finish, fail) => (refresh = { finish, fail }),
        );
      }
      if (pathname.endsWith('/logout')) {
        logouts.push(new Headers(init?.headers).get('Authorization') ?? '');
        return new Response(null, { status: 204 });
      }
      return json({});
    },
  );
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('sign-out during a stalled refresh, with blocked storage', () => {
  it('stays signed out and ends the session when the refresh succeeds later', async () => {
    await signOutDuringStalledRefresh();
    refresh!.finish(json(sessionFor('u1', 'late', 3600)));
    await settle();
    expect(userId).toBeNull();
    expect(await heldSession()).toBeNull();
    expect(userId).toBeNull();
    expect(logouts).toContain('Bearer access-late');
  });

  it('holds no session when the refresh fails later', async () => {
    await signOutDuringStalledRefresh();
    refreshDown = true;
    refresh!.finish(json({}, 503));
    await settle();
    expect(await heldSession()).toBeNull();
    expect(userId).toBeNull();
  });

  it.each([
    ['succeeds', 'u2', () => json(sessionFor('u1', 'late', 3600))],
    [
      'succeeds, for the same User',
      'u1',
      () => json(sessionFor('u1', 'late', 3600)),
    ],
    ['fails', 'u2', () => json({}, 503)],
  ])(
    'keeps a new sign-in when the old refresh %s',
    async (_name, id, answer) => {
      await signOutDuringStalledRefresh();
      await signInAs(id, 'new');
      refresh!.finish(answer());
      await settle();
      await pass(90_000);
      expect(userId).toBe(id);
      expect(await heldSession()).toMatchObject({ access_token: 'access-new' });
      expect(logouts).not.toContain('Bearer access-new');
    },
  );

  it('stays signed out when a refresh answers 503 before the sign-out and its retry succeeds after', async () => {
    await openApp();
    await signInAs('u1', 'u1');
    vi.setSystemTime(Date.now() + 2 * 3600_000);
    const { supabase } = await import('../../src/lib/supabase');
    await act(async () => void supabase.auth.getSession());
    await pass(10);
    // Each 503 doubles the pause before the retry, past the 2 seconds that a sign-out waits
    for (const pause of [200, 400, 800, 1600]) {
      const sent = refresh;
      sent!.finish(json({}, 503));
      await settle();
      await pass(pause);
      expect(refresh).not.toBe(sent);
    }
    const sent = refresh;
    sent!.finish(json({}, 503));
    await settle();
    await signOutAndWait();
    expect(refresh).toBe(sent);
    await pass(1_200);
    expect(refresh).not.toBe(sent);
    refresh!.finish(json(sessionFor('u1', 'late', 3600)));
    await settle();
    expect(userId).toBeNull();
    expect(await heldSession()).toBeNull();
    expect(logouts).toContain('Bearer access-late');
  });

  it('holds no session when the refresh ends in a network error', async () => {
    await signOutDuringStalledRefresh();
    refresh!.fail(new TypeError('Failed to fetch'));
    await settle();
    expect(await heldSession()).toBeNull();
    expect(userId).toBeNull();
  });

  it('stays signed out when the headers come before the sign-out and the body after', async () => {
    await openApp();
    await signInAs('u1', 'u1');
    vi.setSystemTime(Date.now() + 2 * 3600_000);
    let done = false;
    await act(async () => void signOut().then(() => (done = true)));
    await settle();
    let body!: ReadableStreamDefaultController<Uint8Array>;
    refresh!.finish(
      new Response(new ReadableStream({ start: (c) => void (body = c) })),
    );
    await settle();
    await pass(2_000);
    expect(done).toBe(true);
    shown = [];
    body.enqueue(
      new TextEncoder().encode(JSON.stringify(sessionFor('u1', 'late', 3600))),
    );
    body.close();
    await settle();
    // The tab follows auth events in a timer
    await pass(10);
    expect(shown).not.toContain('u1');
    expect(await heldSession()).toBeNull();
    expect(logouts).toContain('Bearer access-late');
  });

  it('stays signed out when the sign-out ends between the answer and the save', async () => {
    await openApp();
    await signInAs('u1', 'u1');
    vi.setSystemTime(Date.now() + 2 * 3600_000);
    // Holds auth-js where it reads the answer that the app already passed on
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const read = Response.prototype.json;
    vi.spyOn(Response.prototype, 'json').mockImplementation(async function (
      this: Response,
    ) {
      const answer = await read.call(this);
      if (answer?.refresh_token === 'refresh-late') await held;
      return answer;
    });
    let done = false;
    await act(async () => void signOut().then(() => (done = true)));
    await settle();
    refresh!.finish(json(sessionFor('u1', 'late', 3600)));
    await settle();
    await pass(2_000);
    expect(done).toBe(true);
    shown = [];
    release();
    await settle();
    // The tab follows auth events in a timer
    await pass(10);
    expect(shown).not.toContain('u1');
    expect(await heldSession()).toBeNull();
    expect(logouts).toContain('Bearer access-late');
  });

  it('ends a session whose access token is still valid', async () => {
    await openApp();
    // Inside the margin in which auth-js refreshes before the token expires
    await signInAs('u1', 'u1', 30);
    await signOutAndWait();
    refresh!.finish(json(sessionFor('u1', 'late', 3600)));
    await settle();
    expect(await heldSession()).toBeNull();
    expect(userId).toBeNull();
    expect(logouts).toContain('Bearer access-u1');
  });
});
