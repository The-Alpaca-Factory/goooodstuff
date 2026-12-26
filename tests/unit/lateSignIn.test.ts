// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthActions } from '../../src/store/useAuthActions';

const URL_ = 'http://proj.supabase.test';
const KEY = 'sb-proj-auth-token';
const now = () => Math.floor(Date.now() / 1000);

function session(userId: string, sessionId: string, expiresIn = 3600) {
  const exp = now() + expiresIn;
  const part = (v: object) => btoa(JSON.stringify(v)).replace(/=+$/, '');
  return {
    access_token: `${part({ alg: 'HS256' })}.${part({ sub: userId, exp, session_id: sessionId })}.sig`,
    refresh_token: `refresh-${sessionId}`,
    token_type: 'bearer',
    expires_in: expiresIn,
    expires_at: exp,
    user: { id: userId, aud: 'authenticated', email: `${userId}@x.test` },
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

// The sign-in request waits here until the test answers it
let answer: ((r: Response) => void) | null;
let logouts: { url: string; token: string | null }[];
let requests: number;

beforeEach(() => {
  vi.stubEnv('VITE_SUPABASE_URL', URL_);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon');
  vi.resetModules();
  localStorage.clear();
  answer = null;
  logouts = [];
  requests = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/logout')) {
        logouts.push({
          url: url.href,
          token: new Headers(init?.headers).get('Authorization'),
        });
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (
        url.pathname.endsWith('/verify') ||
        url.searchParams.get('grant_type') === 'password'
      ) {
        requests++;
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      }
      // A dead saved session: the server refuses to refresh it
      return Promise.resolve(
        json({ error_code: 'refresh_token_not_found', msg: 'gone' }, 400),
      );
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const save = (value: object) =>
  localStorage.setItem(KEY, JSON.stringify(value));
const savedToken = () => {
  const raw = localStorage.getItem(KEY);
  return raw ? (JSON.parse(raw).refresh_token as string) : null;
};

async function setup() {
  const { getSupabase } = await import('../../src/lib/supabase');
  const client = await getSupabase();
  await client.auth.getSession();
  const events: string[] = [];
  client.auth.onAuthStateChange((event) => events.push(event));
  const { SignInSessionProvider, useAuthActions } =
    await import('../../src/store/useAuthActions');
  const applied = vi.fn(async (next: { user: { id: string } }) => {
    void next;
  });
  let actions!: AuthActions;
  const Probe = () => {
    actions = useAuthActions();
    return null;
  };
  renderToStaticMarkup(
    createElement(SignInSessionProvider, {
      applySignedInSession: applied as never,
      children: createElement(Probe),
    }),
  );
  return { actions, applied, events };
}

const asked = () => vi.waitFor(() => expect(answer).not.toBeNull());

type Kind = [string, (a: AuthActions) => Promise<object>];
const SIGN_INS: Kind[] = [
  ['email code', (a) => a.verifyEmailOtp('a@x.test', '123456')],
  ['password', (a) => a.signInWithPassword('a@x.test', 'x')],
  ['reset code', (a) => a.verifyPasswordResetCode('a@x.test', '123456')],
];

describe.each(SIGN_INS)('a late answer to a sign-in by %s', (_kind, run) => {
  it('leaves the session of the User who signed in meanwhile', async () => {
    const { actions, applied, events } = await setup();
    const result = run(actions);
    await asked();
    save(session('b', 'sb'));
    const late = session('a', 'sa');
    answer!(json(late));

    expect(await result).toEqual({ error: null, ownerChanged: true });
    expect(savedToken()).toBe('refresh-sb');
    expect(events).not.toContain('SIGNED_IN');
    expect(events).not.toContain('PASSWORD_RECOVERY');
    expect(applied.mock.calls.map(([s]) => s.user.id)).toEqual(['b']);
    // Only the dropped session is ended
    await vi.waitFor(() => expect(logouts).toHaveLength(1));
    expect(logouts[0]).toEqual({
      url: `${URL_}/auth/v1/logout?scope=local`,
      token: `Bearer ${late.access_token}`,
    });
  });

  it('says nothing when the server refused it', async () => {
    const { actions } = await setup();
    const result = run(actions);
    await asked();
    save(session('b', 'sb'));
    answer!(json({ error_code: 'otp_expired', msg: 'x' }, 403));

    expect(await result).toEqual({ error: null, ownerChanged: true });
    expect(logouts).toHaveLength(0);
  });

  it.each([
    ['nothing saved', null],
    ['an expired session of the same User', session('a', 'old', -60)],
    ['an expired session of another User', session('c', 'old', -60)],
  ])('is applied after 10 seconds with %s', async (_name, before) => {
    const { actions, applied } = await setup();
    if (before) save(before);
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
    const result = run(actions);
    await vi.advanceTimersByTimeAsync(10_000);
    answer!(json(session('a', 'sa')));
    await vi.advanceTimersByTimeAsync(0);
    vi.useRealTimers();

    expect(await result).not.toHaveProperty('ownerChanged');
    expect(savedToken()).toBe('refresh-sa');
    expect(applied).toHaveBeenCalledTimes(1);
    expect(logouts).toHaveLength(0);
  });

  it('is applied when the dead saved session was removed meanwhile', async () => {
    const { actions } = await setup();
    save(session('c', 'old', -60));
    const result = run(actions);
    await asked();
    localStorage.removeItem(KEY);
    answer!(json(session('a', 'sa')));

    expect(await result).not.toHaveProperty('ownerChanged');
    expect(savedToken()).toBe('refresh-sa');
  });
});

describe('after a sign-in of this page load (#796)', () => {
  // Through the client, so the tab itself has seen this sign-in
  async function signedInAsA() {
    const ready = await setup();
    const first = ready.actions.verifyEmailOtp('a@x.test', '123456');
    await asked();
    answer!(json(session('a', 'sa')));
    await first;
    answer = null;
    ready.applied.mockClear();
    return ready;
  }

  it('applies a sign-in whose dead saved session was removed meanwhile', async () => {
    const { actions } = await signedInAsA();
    save(session('x', 'old', -60));
    const result = actions.signInWithPassword('c@x.test', 'x');
    await asked();
    localStorage.removeItem(KEY);
    answer!(json(session('c', 'sc')));

    expect(await result).toEqual({ error: null });
    expect(savedToken()).toBe('refresh-sc');
  });

  it('does not sign the User in again after a sign-out in another tab', async () => {
    const { actions, applied } = await signedInAsA();
    const result = actions.verifyEmailChange('a', 'new@x.test', '123456');
    await asked();
    localStorage.removeItem(KEY);
    answer!(json(session('a', 'sa2')));

    expect(await result).toEqual({ error: null, ownerChanged: true });
    expect(savedToken()).toBeNull();
    expect(applied).not.toHaveBeenCalled();
  });
});

describe('a late answer to an email change code (#796)', () => {
  const change = (a: AuthActions) =>
    a.verifyEmailChange('a', 'new@x.test', '123456');

  async function ask() {
    const ready = await setup();
    save(session('a', 's1'));
    const result = change(ready.actions);
    await asked();
    return { ...ready, result };
  }

  it('leaves the session of the next User', async () => {
    const { result } = await ask();
    save(session('b', 'sb'));
    answer!(json(session('a', 'sa')));

    expect(await result).toEqual({ error: null, ownerChanged: true });
    expect(savedToken()).toBe('refresh-sb');
  });

  it('does not sign the User in again after a sign-out', async () => {
    const { result, applied } = await ask();
    localStorage.removeItem(KEY);
    answer!(json(session('a', 'sa')));

    expect(await result).toEqual({ error: null, ownerChanged: true });
    expect(savedToken()).toBeNull();
    expect(applied).not.toHaveBeenCalled();
  });

  it('is applied while the same User stays signed in', async () => {
    const { result, applied } = await ask();
    answer!(json(session('a', 'sa')));

    expect(await result).toEqual({ error: null });
    expect(savedToken()).toBe('refresh-sa');
    expect(applied).toHaveBeenCalled();
  });
});

it('keeps the recovery event of a reset code', async () => {
  const { actions, events } = await setup();
  const result = actions.verifyPasswordResetCode('a@x.test', '123456');
  await asked();
  answer!(json(session('a', 'sa')));
  expect(await result).toEqual({ error: null, userId: 'a' });
  expect(events).toContain('PASSWORD_RECOVERY');
});

// The first load of the client can outlast another User's sign-in
it('sends nothing when another User signs in before the client loads', async () => {
  const { SignInSessionProvider, useAuthActions } =
    await import('../../src/store/useAuthActions');
  let actions!: AuthActions;
  const Probe = () => {
    actions = useAuthActions();
    return null;
  };
  renderToStaticMarkup(
    createElement(SignInSessionProvider, {
      applySignedInSession: async () => {},
      children: createElement(Probe),
    }),
  );
  const result = actions.verifyEmailOtp('a@x.test', '123456');
  save(session('b', 'sb'));

  expect(await result).toEqual({ error: null, ownerChanged: true });
  expect(requests).toBe(0);
});
