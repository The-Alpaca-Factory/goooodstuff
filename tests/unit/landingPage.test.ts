// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  auth: { authLoading: false, user: null as { id: string } | null },
  storedUserId: null as string | null,
}));

vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
}));
vi.mock('../../src/lib/storedAuthUser', () => ({
  readStoredAuthUserId: () => mocks.storedUserId,
}));
vi.mock('../../src/services/listingCardQueries', () => ({
  discoverListingsQueryOptions: () => ({
    queryKey: ['discover'],
    queryFn: async () => ({ listings: [] }),
  }),
}));

import { LandingPage } from '../../src/pages/LandingPage';

let host: HTMLElement;
let root: Root | null = null;
let location = '';

function Probe() {
  const { pathname, search, hash } = useLocation();
  location = `${pathname}${search}${hash}`;
  return pathname === '/' ? createElement(LandingPage) : null;
}

async function open() {
  host = document.createElement('div');
  root = createRoot(host);
  await act(async () =>
    root!.render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(MemoryRouter, null, createElement(Probe)),
      ),
    ),
  );
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const gustav = () => host.textContent?.includes('Just a moment…');

beforeEach(() => {
  vi.useFakeTimers();
  mocks.auth = { authLoading: false, user: null };
  mocks.storedUserId = null;
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  act(() => root?.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('LandingPage', () => {
  it('shows Gustav for 1 second, then opens Discover', async () => {
    await open();
    await wait(999);
    expect(gustav()).toBe(true);
    await wait(1);
    expect(location).toBe('/discover');
  });

  it('goes straight to Discover on a second visit in the session', async () => {
    await open();
    await wait(1_000);
    act(() => root!.unmount());
    await open();
    expect(location).toBe('/discover');
  });

  it('does not wait more than 1 second for a Visitor still being checked', async () => {
    mocks.auth = { authLoading: true, user: null };
    await open();
    await wait(1_000);
    expect(location).toBe('/discover');
  });

  it('keeps Gustav while a saved session is checked, up to the time limit', async () => {
    mocks.auth = { authLoading: true, user: null };
    mocks.storedUserId = 'u1';
    await open();
    await wait(2_999);
    expect(gustav()).toBe(true);
    await wait(1);
    expect(location).toBe('/discover');
  });

  it('keeps the tokens of a sign-in link in the address', async () => {
    window.history.replaceState(null, '', '/?a=1#access_token=t');
    await open();
    await wait(1_000);
    expect(location).toBe('/discover?a=1#access_token=t');
  });

  it('works when browser storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    await open();
    expect(gustav()).toBe(true);
    await wait(1_000);
    expect(location).toBe('/discover');
  });
});
