import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BACK_ONLINE_MS,
  createConnectivity,
  isNetworkErrorMessage,
  withConnectivityReport,
} from '../../src/lib/connectivity';

function setup(opts: { browserOnline?: boolean; reachable?: boolean } = {}) {
  const state = {
    browserOnline: opts.browserOnline ?? true,
    reachable: opts.reachable ?? true,
  };
  const probe = vi.fn(async () => state.reachable);
  const store = createConnectivity({
    browserOnline: () => state.browserOnline,
    probe,
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  });
  store.start();
  return { state, probe, store };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('connectivity', () => {
  it('starts online when the browser says online', () => {
    expect(setup().store.getSnapshot().online).toBe(true);
  });

  it('starts offline when the browser says offline', () => {
    expect(setup({ browserOnline: false }).store.getSnapshot().online).toBe(
      false,
    );
  });

  it('goes offline at once on the browser offline event', () => {
    const { store } = setup();
    store.handleBrowserOffline();
    expect(store.getSnapshot()).toEqual({ online: false, backOnline: false });
  });

  it('goes offline when a network failure comes while the browser says online and the health route fails', async () => {
    const { store, state, probe } = setup();
    state.reachable = false;
    store.reportNetworkFailure();
    expect(store.getSnapshot().online).toBe(true);
    await vi.waitFor(() => expect(store.getSnapshot().online).toBe(false));
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('stays online when a network failure comes but the health route answers', async () => {
    const { store, probe } = setup();
    store.reportNetworkFailure();
    await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(1));
    expect(store.getSnapshot().online).toBe(true);
    expect(store.getFailureCount()).toBe(1);
  });

  it('goes offline without a probe when the browser itself says offline', () => {
    const { store, state, probe } = setup();
    state.browserOnline = false;
    store.reportNetworkFailure();
    expect(store.getSnapshot().online).toBe(false);
    expect(probe).not.toHaveBeenCalled();
  });

  it('retries after 5, 15 and then every 30 seconds', async () => {
    vi.useFakeTimers();
    const { store, state, probe } = setup();
    state.reachable = false;
    store.handleBrowserOffline();
    const steps = [5000, 15000, 30000, 30000];
    for (const [i, ms] of steps.entries()) {
      await vi.advanceTimersByTimeAsync(ms - 1);
      expect(probe).toHaveBeenCalledTimes(i);
      await vi.advanceTimersByTimeAsync(1);
      expect(probe).toHaveBeenCalledTimes(i + 1);
    }
    expect(store.getSnapshot().online).toBe(false);
  });

  it('comes back online, shows "Back online" for 3 seconds, and tells reconnect listeners', async () => {
    vi.useFakeTimers();
    const { store } = setup();
    const onReconnect = vi.fn();
    store.onReconnect(onReconnect);
    store.handleBrowserOffline();
    await vi.advanceTimersByTimeAsync(5000);
    expect(store.getSnapshot()).toEqual({ online: true, backOnline: true });
    expect(onReconnect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS);
    expect(store.getSnapshot()).toEqual({ online: true, backOnline: false });
  });

  it('checks at once on the browser online event', async () => {
    const { store, probe } = setup();
    store.handleBrowserOffline();
    store.handleBrowserOnline();
    await vi.waitFor(() => expect(store.getSnapshot().online).toBe(true));
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('stays offline when the online event comes but the health route fails', async () => {
    const { store, state, probe } = setup();
    state.reachable = false;
    store.handleBrowserOffline();
    store.handleBrowserOnline();
    await vi.waitFor(() => expect(probe).toHaveBeenCalledTimes(1));
    expect(store.getSnapshot().online).toBe(false);
  });

  it('notifies subscribers on each change', () => {
    const { store } = setup();
    const listener = vi.fn();
    store.subscribe(listener);
    store.handleBrowserOffline();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('withConnectivityReport', () => {
  it('reports a thrown network error and rethrows it', async () => {
    const report = vi.fn();
    const wrapped = withConnectivityReport(
      () => Promise.reject(new TypeError('Failed to fetch')),
      { reportNetworkFailure: report },
    );
    await expect(wrapped('https://x.test')).rejects.toThrow('Failed to fetch');
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('does not report an HTTP 500', async () => {
    const report = vi.fn();
    const wrapped = withConnectivityReport(
      () => Promise.resolve(new Response('boom', { status: 500 })),
      { reportNetworkFailure: report },
    );
    const res = await wrapped('https://x.test');
    expect(res.status).toBe(500);
    expect(report).not.toHaveBeenCalled();
  });

  it('does not report an aborted request', async () => {
    const report = vi.fn();
    const wrapped = withConnectivityReport(
      () => Promise.reject(new DOMException('aborted', 'AbortError')),
      { reportNetworkFailure: report },
    );
    await expect(wrapped('https://x.test')).rejects.toThrow();
    expect(report).not.toHaveBeenCalled();
  });

  it('an HTTP 500 leaves the store online', async () => {
    const { store, probe } = setup();
    const wrapped = withConnectivityReport(
      () => Promise.resolve(new Response('boom', { status: 500 })),
      store,
    );
    await wrapped('https://x.test');
    expect(probe).not.toHaveBeenCalled();
    expect(store.getSnapshot().online).toBe(true);
  });
});

describe('isNetworkErrorMessage', () => {
  it('recognises the fetch failure wording of each browser', () => {
    for (const m of [
      'TypeError: Failed to fetch',
      'Load failed',
      'NetworkError when attempting to fetch resource.',
    ]) {
      expect(isNetworkErrorMessage(m)).toBe(true);
    }
  });
  it('ignores a server message', () => {
    expect(isNetworkErrorMessage('Session is full')).toBe(false);
    expect(isNetworkErrorMessage(null)).toBe(false);
  });
});
