// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  cancel: vi.fn(),
  refreshLoadedListings: vi.fn(),
  hostCancelSession: vi.fn(),
  fetchListing: vi.fn(),
  fetchReviews: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    showToast: mocks.showToast,
    refreshLoadedListings: mocks.refreshLoadedListings,
    bookingActions: { cancel: mocks.cancel },
  }),
}));
vi.mock('../../src/services/cancellationService', () => ({
  hostCancelSession: mocks.hostCancelSession,
}));
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchPublishedListingBySlug: mocks.fetchListing,
}));
vi.mock('../../src/services/reviewsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/reviewsService')>()),
  fetchListingReviewsBySlug: mocks.fetchReviews,
}));

import { useGuestCancel } from '../../src/components/booking/useGuestCancel';
import { useSessionCancel } from '../../src/components/host/useSessionCancel';
import {
  clearListingCacheForTests,
  fetchListingCached,
} from '../../src/services/listingPrefetch';
import type { Session } from '../../src/types';

type GuestHook = ReturnType<typeof useGuestCancel>;
type SessionHook = ReturnType<typeof useSessionCancel>;
let guest: GuestHook;
let host: SessionHook;
let root: Root;

function GuestProbe({ slug }: { slug?: string }) {
  guest = useGuestCancel(() => undefined, slug);
  return null;
}
function HostProbe({ slug }: { slug?: string }) {
  host = useSessionCancel(() => undefined, slug);
  return null;
}

async function cancelAsGuest(slug?: string) {
  await act(async () => root.render(createElement(GuestProbe, { slug })));
  await act(async () => guest.confirmCancel('b1'));
}

async function cancelAsHost(slug?: string) {
  await act(async () => root.render(createElement(HostProbe, { slug })));
  act(() => host.request({ id: 's1' } as Session));
  act(() => host.changeReason('Sick'));
  await act(async () => host.confirm());
}

const loaded = (slug: string) => ({
  listing: { slug },
  error: null as string | null,
});

async function prime(...slugs: string[]) {
  for (const slug of slugs) await fetchListingCached(slug);
  mocks.fetchListing.mockClear();
}

beforeEach(() => {
  vi.clearAllMocks();
  clearListingCacheForTests();
  root = createRoot(document.createElement('div'));
  mocks.fetchListing.mockImplementation((slug: string) =>
    Promise.resolve(loaded(slug)),
  );
  mocks.fetchReviews.mockResolvedValue({ reviews: [], error: null });
  mocks.cancel.mockResolvedValue({
    booking: { status: 'cancelled' },
    error: null,
  });
  mocks.hostCancelSession.mockResolvedValue({ bookings: [], error: null });
});

afterEach(() => {
  act(() => root.unmount());
});

describe.each([
  ['Guest cancel', cancelAsGuest],
  ['Session Cancellation', cancelAsHost],
])('%s refreshes seat data', (_name, run) => {
  it('refreshes Discover in the background and drops that Listing from the cache', async () => {
    await prime('pottery', 'weaving');
    await run('pottery');

    expect(mocks.refreshLoadedListings).toHaveBeenCalledTimes(1);
    await fetchListingCached('pottery');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
    await fetchListingCached('weaving');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
  });

  it('clears the whole Listing cache when the slug is not known', async () => {
    await prime('pottery', 'weaving');
    await run(undefined);

    await fetchListingCached('pottery');
    await fetchListingCached('weaving');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(2);
  });

  it('does not wait for the refresh before the toast', async () => {
    mocks.refreshLoadedListings.mockReturnValue(new Promise(() => undefined));
    await run('pottery');
    expect(mocks.showToast).toHaveBeenCalledTimes(1);
  });
});

describe('a failed cancel refreshes nothing', () => {
  it('guest', async () => {
    await prime('pottery');
    mocks.cancel.mockResolvedValue({ booking: null, error: 'Too late' });
    await cancelAsGuest('pottery');
    expect(mocks.refreshLoadedListings).not.toHaveBeenCalled();
    await fetchListingCached('pottery');
    expect(mocks.fetchListing).not.toHaveBeenCalled();
  });

  it('host', async () => {
    await prime('pottery');
    mocks.hostCancelSession.mockResolvedValue({ bookings: [], error: 'No' });
    await cancelAsHost('pottery');
    expect(mocks.refreshLoadedListings).not.toHaveBeenCalled();
    await fetchListingCached('pottery');
    expect(mocks.fetchListing).not.toHaveBeenCalled();
  });
});

describe('Host Listing actions drop the cached copy after success', () => {
  const dashboard = readFileSync(
    'src/pages/host/HostDashboardPage.tsx',
    'utf8',
  );
  const form = readFileSync('src/pages/host/HostListingFormPage.tsx', 'utf8');
  const after = (source: string, call: string, mark: string) => {
    const at = source.indexOf(call);
    expect(at).toBeGreaterThan(-1);
    return source.indexOf(mark, at);
  };

  it('pause or publish', () => {
    const failed = after(dashboard, 'await toggleListingStatus(', 'return;');
    const dropped = after(
      dashboard,
      'await toggleListingStatus(',
      'invalidateListingCache(listing.slug)',
    );
    expect(dropped).toBeGreaterThan(failed);
  });

  it('delete', () => {
    const failed = after(dashboard, 'await deleteListing(', 'return;');
    const dropped = after(
      dashboard,
      'await deleteListing(',
      'invalidateListingCache(slug)',
    );
    expect(dropped).toBeGreaterThan(failed);
  });

  it('edit', () => {
    const failed = after(form, 'await updateListingWithSessions(', 'return;');
    const dropped = after(
      form,
      'await updateListingWithSessions(',
      'invalidateListingCache(',
    );
    expect(dropped).toBeGreaterThan(failed);
  });
});
