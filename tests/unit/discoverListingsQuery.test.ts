// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
  type NavigateFunction,
} from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';

const m = vi.hoisted(() => ({
  fetchPublished: vi.fn(),
  fetchBySlugs: vi.fn(),
  takeEarly: vi.fn(),
  readInjected: vi.fn(),
  reconnect: null as null | (() => void),
}));
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchPublishedListings: () => m.fetchPublished(),
  fetchListingsBySlugs: (slugs: string[]) => m.fetchBySlugs(slugs),
}));
vi.mock('../../src/services/prefetchedListings', () => ({
  readInjectedListings: () => m.readInjected(),
  takeEarlyListings: () => m.takeEarly(),
}));
vi.mock('../../src/services/analytics', async (orig) => ({
  ...(await orig<typeof import('../../src/services/analytics')>()),
  track: vi.fn(),
}));

import { queryClient } from '../../src/lib/queryClient';
import { connectivity } from '../../src/lib/connectivity';
import { invalidateListingCache } from '../../src/lib/listingInvalidation';
import { ConnectivityEffects } from '../../src/components/ConnectivityEffects';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { ToastProvider } from '../../src/store/ToastContext';
import { DiscoverPage } from '../../src/pages/DiscoverPage';
import ProfilePage from '../../src/pages/ProfilePage';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const auth = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  session: null,
  user: null,
  dbProfile: null,
  dbStudio: null,
  profileStatus: 'idle',
} as unknown as AuthFakeValue;

const oldCard = makeWorkshop({ slug: 'a', title: 'Old Card' });
const newCard = makeWorkshop({ slug: 'a', title: 'New Card' });
const ok = (listings: unknown[]) => ({ listings, error: null });
const failed = { listings: [], error: 'boom' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

let root: Root;
let container: HTMLDivElement;
let navigate: NavigateFunction;

function Nav() {
  navigate = useNavigate();
  return null;
}

const settle = () =>
  act(async () => {
    for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

function render(path: string) {
  act(() =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(
          AuthFake,
          { value: auth },
          createElement(
            ToastProvider,
            null,
            createElement(
              AppStoreProvider,
              null,
              createElement(
                MemoryRouter,
                { initialEntries: [path] },
                createElement(Nav),
                createElement(ConnectivityEffects),
                createElement(
                  Routes,
                  null,
                  createElement(Route, {
                    path: '/discover',
                    element: createElement(DiscoverPage),
                  }),
                  createElement(Route, {
                    path: '/profile',
                    element: createElement(ProfilePage),
                  }),
                  createElement(Route, { path: '*', element: 'Other' }),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

async function open(path: string) {
  render(path);
  await settle();
}
async function go(path: string) {
  await act(async () => void navigate(path));
  await settle();
}
const text = () => container.textContent ?? '';

beforeEach(() => {
  queryClient.clear();
  window.localStorage.clear();
  vi.spyOn(connectivity, 'start').mockImplementation(() => undefined);
  vi.spyOn(connectivity, 'onReconnect').mockImplementation((listener) => {
    m.reconnect = listener;
    return () => undefined;
  });
  m.readInjected.mockReset().mockReturnValue(null);
  m.takeEarly.mockReset().mockReturnValue(null);
  m.fetchPublished.mockReset().mockResolvedValue(ok([oldCard]));
  m.fetchBySlugs.mockReset().mockResolvedValue(ok([]));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('Discover: first load', () => {
  it('shows the rows from the HTML on the first render and sends no request', async () => {
    m.readInjected.mockReturnValue([oldCard]);
    render('/discover');
    expect(text()).toContain('Old Card');
    await settle();
    expect(m.takeEarly).not.toHaveBeenCalled();
    expect(m.fetchPublished).not.toHaveBeenCalled();
  });

  it('uses the early request once and sends no other', async () => {
    m.takeEarly.mockReturnValueOnce(Promise.resolve([oldCard]));
    await open('/discover');
    expect(text()).toContain('Old Card');
    await go('/other');
    await go('/discover');
    expect(m.takeEarly).toHaveBeenCalledTimes(1);
    expect(m.fetchPublished).not.toHaveBeenCalled();
  });

  it('shows the early rows without waiting for a timer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      m.takeEarly.mockReturnValueOnce(Promise.resolve([oldCard]));
      render('/discover');
      await act(async () => {
        for (let i = 0; i < 20; i += 1) await Promise.resolve();
      });
      expect(text()).toContain('Old Card');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['answers nothing', () => Promise.resolve(null)],
    ['returns rows that cannot be read', () => Promise.reject(new Error('x'))],
  ])('sends one normal request when the early one %s', async (_name, early) => {
    m.takeEarly.mockImplementationOnce(early);
    await open('/discover');
    expect(text()).toContain('Old Card');
    expect(m.fetchPublished).toHaveBeenCalledTimes(1);
  });

  it('shows the error, then loading and the cards after Retry', async () => {
    m.fetchPublished.mockResolvedValueOnce(failed);
    await open('/discover');
    expect(text()).toContain('Something went wrong. Please try again.');
    const gate = deferred<unknown>();
    m.fetchPublished.mockReturnValueOnce(gate.promise);
    const retry = [...container.querySelectorAll('button')].find((b) =>
      /try again|retry/i.test(b.textContent ?? ''),
    )!;
    await act(async () => retry.click());
    await settle();
    expect(text()).toContain('Loading live Bangkok listings');
    await act(async () => gate.resolve(ok([newCard])));
    await settle();
    expect(text()).toContain('New Card');
  });

  it('is not requested by another screen, also not after an invalidation', async () => {
    window.localStorage.setItem(
      'goooodstuff_poc_v1',
      JSON.stringify({ savedSlugs: ['a'] }),
    );
    await open('/profile');
    act(() => invalidateListingCache('a'));
    await settle();
    expect(m.takeEarly).not.toHaveBeenCalled();
    expect(m.fetchPublished).not.toHaveBeenCalled();
  });
});

describe('Discover: refresh', () => {
  it('waits for the next visit when closed, and shows the old cards meanwhile', async () => {
    await open('/discover');
    await go('/other');
    act(() => invalidateListingCache('a'));
    await settle();
    expect(m.fetchPublished).toHaveBeenCalledTimes(1);

    const gate = deferred<unknown>();
    m.fetchPublished.mockReturnValueOnce(gate.promise);
    await go('/discover');
    expect(text()).toContain('Old Card');
    await act(async () => gate.resolve(ok([newCard])));
    await settle();
    expect(text()).toContain('New Card');
    expect(m.fetchPublished).toHaveBeenCalledTimes(2);
  });

  it('reads at once when Discover is open', async () => {
    await open('/discover');
    m.fetchPublished.mockResolvedValue(ok([newCard]));
    act(() => invalidateListingCache('a'));
    await settle();
    expect(text()).toContain('New Card');
  });

  it('keeps the cards when it fails, and tries again on the next visit', async () => {
    await open('/discover');
    m.fetchPublished.mockResolvedValueOnce(failed);
    act(() => invalidateListingCache('a'));
    await settle();
    expect(text()).toContain('Old Card');
    expect(text()).not.toContain('Something went wrong.');

    m.fetchPublished.mockResolvedValue(ok([newCard]));
    await go('/other');
    await go('/discover');
    expect(text()).toContain('New Card');
  });

  it.each([
    ['a change to a Listing', () => invalidateListingCache('a')],
    ['a reconnect', () => m.reconnect!()],
  ])(
    'drops a first load that was in flight before %s',
    async (_name, refresh) => {
      const first = deferred<unknown>();
      m.fetchPublished.mockReturnValueOnce(first.promise);
      await open('/discover');
      m.fetchPublished.mockResolvedValue(ok([newCard]));
      act(refresh);
      await settle();
      expect(text()).toContain('New Card');
      await act(async () => first.resolve(ok([oldCard])));
      await settle();
      expect(text()).toContain('New Card');
      expect(m.fetchPublished).toHaveBeenCalledTimes(2);
    },
  );

  it('never starts again from the rows in the HTML', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      m.readInjected.mockReturnValue([oldCard]);
      m.fetchPublished.mockResolvedValue(ok([newCard]));
      render('/discover');
      act(() => invalidateListingCache('a'));
      await act(() => vi.advanceTimersByTimeAsync(10));
      expect(text()).toContain('New Card');
      await act(async () => void navigate('/other'));
      await act(() => vi.advanceTimersByTimeAsync(60 * 60_000));
      await act(async () => void navigate('/discover'));
      expect(text()).toContain('New Card');
    } finally {
      vi.useRealTimers();
    }
  });
});
