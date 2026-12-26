// @vitest-environment jsdom
// Another tab's auth message can arrive before this tab's storage holds the new session (#802).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session, SupabaseClient } from '@supabase/supabase-js';

vi.mock('../../src/checkout/checkout', () => ({
  clearCheckoutSignIn: vi.fn(),
}));
vi.hoisted(() => vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co'));

const { startAuthSession } = await import('../../src/store/authSession');
const { STORAGE_SYNC_WAIT_MS } = await import('../../src/lib/storedAuthWait');

const sessionOf = (id: string) => ({ user: { id } }) as unknown as Session;
const KEY = 'sb-x-auth-token';

// What this tab's storage holds; `arrive` is another tab's write reaching it
const save = (id: string | null) =>
  id === null
    ? localStorage.removeItem(KEY)
    : localStorage.setItem(KEY, JSON.stringify(sessionOf(id)));
const arrive = (id: string | null) => {
  save(id);
  window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
};

async function setup(first: string | null) {
  save(first);
  let listener: (e: string, s: Session | null) => void = () => {};
  let shown: string | null = null;
  let signIn = {};
  const log: string[] = [];
  const auth = {
    onAuthStateChange: (cb: typeof listener) => {
      listener = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    },
    getSession: async () => ({
      data: { session: first ? sessionOf(first) : null },
      error: null,
    }),
    getUser: async () => ({ error: null }),
  };
  const change = (id: string | null) => {
    if (id !== shown) signIn = {};
    shown = id;
  };
  const stop = startAuthSession(
    {
      setSession: (s) => {
        change(s?.user.id ?? null);
        log.push(`setSession:${shown}`);
      },
      hydrate: async (id) => void log.push(`hydrate:${id}`),
      clearAccount: vi.fn(),
      onForcedSignOut: vi.fn(),
      onSettled: vi.fn(),
      onLateStoredUser: (id) => void log.push(`late:${id}`),
      signInStamp: () => signIn,
      userId: () => shown,
    },
    async () => ({ auth }) as never as SupabaseClient,
    false,
  );
  await vi.advanceTimersByTimeAsync(0);
  log.length = 0;
  return {
    log,
    stop,
    change,
    message: (id: string | null) =>
      listener(id ? 'SIGNED_IN' : 'SIGNED_OUT', id ? sessionOf(id) : null),
  };
}

const wait = () => vi.advanceTimersByTimeAsync(STORAGE_SYNC_WAIT_MS);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('an auth message that is ahead of storage (#802)', () => {
  it.each([
    ['the earlier User', 'a'],
    ['nobody', null],
  ])('waits while storage holds %s', async (_name, first) => {
    const t = await setup(first);
    t.message('b');
    await vi.advanceTimersByTimeAsync(10);
    expect(t.log).toEqual([]);
    arrive('b');
    expect(t.log).toEqual(['setSession:b', 'hydrate:b']);
    await wait();
    expect(t.log).toHaveLength(2);
  });

  it('keeps waiting through a write that is not this User’s', async () => {
    const t = await setup('a');
    t.message('b');
    arrive('a');
    expect(t.log).toEqual([]);
  });

  it('publishes at the limit when storage never changes', async () => {
    const t = await setup('a');
    t.message('b');
    await wait();
    expect(t.log).toEqual(['setSession:b', 'hydrate:b']);
  });

  it('publishes at once when storage already agrees', async () => {
    const t = await setup('a');
    save('b');
    t.message('b');
    expect(t.log).toEqual(['setSession:b', 'hydrate:b']);
  });

  it('publishes a token refresh of the shown User at once', async () => {
    const t = await setup('a');
    save(null);
    t.message('a');
    expect(t.log).toEqual(['setSession:a', 'hydrate:a']);
  });

  it('lets a sign-out during the wait win', async () => {
    const t = await setup('a');
    t.message('b');
    t.message(null);
    arrive('b');
    await wait();
    expect(t.log).toEqual(['setSession:null']);
  });

  it('ends on the last of two User changes', async () => {
    const t = await setup('a');
    t.message('b');
    t.message('c');
    arrive('b');
    expect(t.log).toEqual([]);
    arrive('c');
    await wait();
    expect(t.log).toEqual(['setSession:c', 'hydrate:c']);
  });

  it('drops the wait after a change made without an event', async () => {
    const t = await setup('a');
    t.message('b');
    t.change(null);
    arrive('b');
    await wait();
    expect(t.log).toEqual([]);
  });

  it('publishes nothing after it stops', async () => {
    const t = await setup('a');
    t.message('b');
    t.stop();
    arrive('b');
    await wait();
    expect(t.log).toEqual([]);
  });

  it('tells once when storage arrives after the limit', async () => {
    const t = await setup('a');
    t.message('b');
    await vi.advanceTimersByTimeAsync(1500);
    t.log.length = 0;
    arrive('b');
    arrive('b');
    expect(t.log).toEqual(['late:b']);
  });

  it('keeps watching through a later event of the same User', async () => {
    const t = await setup('a');
    t.message('b');
    await wait();
    t.message('b');
    t.log.length = 0;
    arrive('b');
    expect(t.log).toEqual(['late:b']);
  });

  it.each([
    ['a sign-out', null],
    ['another User', 'c'],
  ])('stops watching after %s', async (_name, next) => {
    const t = await setup('a');
    t.message('b');
    await wait();
    t.message(next);
    t.log.length = 0;
    arrive('b');
    expect(t.log).toEqual([]);
  });

  it('does not wait when storage is blocked', async () => {
    const t = await setup(null);
    for (const method of ['setItem', 'getItem'] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException('blocked');
      });
    }
    t.message('b');
    expect(t.log).toEqual(['setSession:b', 'hydrate:b']);
  });
});
