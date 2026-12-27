// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Listener = (event: string, session: Session | null) => void;

const mocks = vi.hoisted(() => ({
  listener: null as null | ((event: string, s: Session | null) => void),
  session: null as unknown,
  showToast: vi.fn(),
  cancel: vi.fn(),
  setSessionMarkedFull: vi.fn(),
  fetchListing: vi.fn(),
  fetchPublished: vi.fn(),
  fetchReviews: vi.fn(),
}));

vi.mock('../../src/lib/supabase', () => {
  const client = {
    auth: {
      onAuthStateChange: (cb: Listener) => {
        mocks.listener = cb;
        return { data: { subscription: { unsubscribe: () => {} } } };
      },
      getSession: async () => ({ data: { session: mocks.session } }),
      getUser: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
    },
  };
  return { supabase: client, getSupabase: async () => client };
});
vi.mock('../../src/services/accountService', () => ({
  fetchAccount: async () => ({}),
  updateProfile: async () => ({ profile: null, error: null }),
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    showToast: mocks.showToast,
    bookingActions: { cancel: mocks.cancel },
  }),
}));
vi.mock('../../src/services/hostListingsService', () => ({
  setSessionMarkedFull: mocks.setSessionMarkedFull,
}));
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchPublishedListingBySlug: mocks.fetchListing,
  fetchPublishedListings: mocks.fetchPublished,
}));
vi.mock('../../src/services/reviewsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/reviewsService')>()),
  fetchListingReviewsBySlug: mocks.fetchReviews,
}));

const { AuthProvider } = await import('../../src/store/AuthContext');
const { useGuestCancel } =
  await import('../../src/components/booking/useGuestCancel');
const { useSessionFull } =
  await import('../../src/components/host/useSessionFull');
const {
  invalidateListingCache,
  listingQueryOptions,
  listingReviewsQueryOptions,
} = await import('../../src/services/listingPrefetch');
const { discoverListingsQueryOptions } =
  await import('../../src/services/listingCardQueries');
import type { Session as AppSession } from '../../shared/types';

const sessionOf = (id: string) => ({ user: { id } }) as unknown as Session;
const flush = () =>
  act(async () => {
    for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
const loaded = (slug: string) => ({ listing: { slug }, error: null });

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  for (const fn of Object.values(mocks)) {
    if (typeof fn === 'function' && 'mockReset' in fn) fn.mockReset();
  }
  queryClient.clear();
  mocks.listener = null;
  mocks.session = null;
  mocks.fetchListing.mockImplementation((slug: string) =>
    Promise.resolve(loaded(slug)),
  );
  mocks.fetchReviews.mockResolvedValue({ reviews: [], error: null });
  mocks.cancel.mockResolvedValue({
    booking: { status: 'cancelled' },
    error: null,
  });
  mocks.setSessionMarkedFull.mockResolvedValue({
    session: { id: 's1', status: 'full', hostMarkedFull: true },
    error: null,
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const prime = async (...slugs: string[]) => {
  for (const slug of slugs) {
    await queryClient.fetchQuery(listingQueryOptions(slug));
    await queryClient.fetchQuery(listingReviewsQueryOptions(slug));
  }
  mocks.fetchListing.mockClear();
  mocks.fetchReviews.mockClear();
};

const reads = async (...slugs: string[]) => {
  for (const slug of slugs) {
    await queryClient.fetchQuery(listingQueryOptions(slug));
    await queryClient.fetchQuery(listingReviewsQueryOptions(slug));
  }
  return mocks.fetchListing.mock.calls.length;
};

describe('invalidateListingCache', () => {
  it('drops the Listing and its Reviews for one slug only', async () => {
    await prime('pottery', 'weaving');
    invalidateListingCache('pottery');
    expect(await reads('pottery')).toBe(1);
    expect(mocks.fetchReviews).toHaveBeenCalledTimes(1);
    expect(await reads('weaving')).toBe(1);
  });

  it('clears every cached Listing when the slug is not known', async () => {
    await prime('pottery', 'weaving');
    invalidateListingCache(undefined);
    expect(await reads('pottery', 'weaving')).toBe(2);
    expect(mocks.fetchReviews).toHaveBeenCalledTimes(2);
  });

  it('does not store an answer that was still in flight when it was called', async () => {
    let finish: (value: unknown) => void = () => undefined;
    mocks.fetchListing.mockReturnValueOnce(new Promise((r) => (finish = r)));
    void queryClient.prefetchQuery(listingQueryOptions('pottery'));
    await flush();
    invalidateListingCache('pottery');
    finish(loaded('old'));
    await flush();
    expect(
      queryClient.getQueryData(queryKeys.listing('pottery')),
    ).toBeUndefined();
    expect(await reads('pottery')).toBe(2);
  });
});

const withProviders = (Probe: () => null) =>
  createElement(
    QueryClientProvider,
    { client: queryClient },
    createElement(AuthProvider, null, createElement(Probe)),
  );

describe('seat changes', () => {
  let guest: ReturnType<typeof useGuestCancel>;
  let host: ReturnType<typeof useSessionFull>;
  // Discover is open and its refresh never answers
  async function openDiscoverWithSlowRefresh() {
    mocks.fetchPublished.mockResolvedValueOnce({ listings: [], error: null });
    await queryClient.fetchQuery(discoverListingsQueryOptions());
    mocks.fetchPublished.mockReturnValue(new Promise(() => undefined));
  }
  function GuestProbe() {
    useQuery(discoverListingsQueryOptions());
    guest = useGuestCancel(() => undefined, undefined);
    return null;
  }
  function HostProbe() {
    useQuery(discoverListingsQueryOptions());
    host = useSessionFull({
      listingSlug: undefined,
      applySessionUpdate: async () => undefined,
      reload: async () => undefined,
    });
    return null;
  }

  it('a Guest cancel does not wait for the Discover refresh before the toast', async () => {
    await openDiscoverWithSlowRefresh();
    await act(async () => root.render(withProviders(GuestProbe)));
    await act(async () => guest.confirmCancel('b1'));
    expect(mocks.fetchPublished).toHaveBeenCalledTimes(2);
    expect(mocks.showToast).toHaveBeenCalledTimes(1);
  });

  it('Mark as Full does not wait for the Discover refresh before the toast', async () => {
    await openDiscoverWithSlowRefresh();
    await act(async () => root.render(withProviders(HostProbe)));
    await act(async () => host.toggle({ id: 's1' } as AppSession));
    expect(mocks.fetchPublished).toHaveBeenCalledTimes(2);
    expect(mocks.showToast).toHaveBeenCalledTimes(1);
  });

  it('an unknown slug clears every cached Listing', async () => {
    await prime('pottery', 'weaving');
    await act(async () => root.render(withProviders(GuestProbe)));
    await act(async () => guest.confirmCancel('b1'));
    expect(await reads('pottery', 'weaving')).toBe(2);
  });
});

describe('User change', () => {
  function Page() {
    useQuery(listingQueryOptions('pottery'));
    return null;
  }

  async function mount() {
    act(() =>
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(AuthProvider, null, createElement(Page)),
        ),
      ),
    );
    await flush();
  }

  it('sends no extra request on a direct link while the saved session is restored', async () => {
    mocks.session = sessionOf('A');
    await mount();
    await flush();
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
  });

  it('reads the open Listing again when a Visitor signs in', async () => {
    await mount();
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
    await act(async () => mocks.listener?.('SIGNED_IN', sessionOf('A')));
    await flush();
    expect(mocks.fetchListing).toHaveBeenCalledTimes(2);
  });

  it('reads it again when another User signs in or the User signs out', async () => {
    mocks.session = sessionOf('A');
    await mount();
    await act(async () => mocks.listener?.('SIGNED_IN', sessionOf('B')));
    await flush();
    expect(mocks.fetchListing).toHaveBeenCalledTimes(2);
    await act(async () => mocks.listener?.('SIGNED_OUT', null));
    await flush();
    expect(mocks.fetchListing).toHaveBeenCalledTimes(3);
  });

  it('keeps the Listing on a token refresh for the same User', async () => {
    mocks.session = sessionOf('A');
    await mount();
    await act(async () => mocks.listener?.('TOKEN_REFRESHED', sessionOf('A')));
    await flush();
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
  });

  it('marks a Listing that no page shows as stale for its next visit', async () => {
    await mount();
    await prime('weaving');
    await act(async () => mocks.listener?.('SIGNED_IN', sessionOf('A')));
    await flush();
    await reads('weaving');
    const slugs = mocks.fetchListing.mock.calls.map(([slug]) => slug);
    expect(slugs.filter((slug) => slug === 'weaving')).toHaveLength(1);
  });
});
