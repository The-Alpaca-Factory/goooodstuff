// @vitest-environment jsdom
// A failed Listing read, its recovery and a missing Listing are three states (#727).
import { createElement, act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../src/i18n/i18n';
import { makeWorkshop } from './fixtures';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { queryClient } from '../../src/lib/queryClient';
import { invalidateListingData } from '../../src/lib/listingInvalidation';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
});

const m = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  fetchListing: vi.fn(),
  fetchReviews: vi.fn(),
  fetchReviewsById: vi.fn(),
  eligibility: vi.fn(),
  submitReview: vi.fn(),
  createPaid: vi.fn(),
  showToast: vi.fn(),
  retryConnection: vi.fn(),
}));

vi.mock('../../src/store/appStore', () => ({ useAppStore: () => m.store }));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchPublishedListingBySlug: m.fetchListing,
}));
vi.mock('../../src/services/paymentQrService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/paymentQrService')>()),
  fetchPayerQr: async () => ({
    qr: { qrImageUrl: 'https://x.test/qr.png', promptPayId: '0812345678' },
    error: null,
  }),
}));
vi.mock('../../src/services/reviewsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/reviewsService')>()),
  fetchListingReviewsBySlug: m.fetchReviews,
  fetchListingReviews: m.fetchReviewsById,
  getReviewEligibility: m.eligibility,
  submitListingReview: m.submitReview,
}));
vi.mock('../../src/utils/transferSlipImage', () => ({
  compressSlipImage: async () => ({
    blob: new Blob(['x']),
    filename: 'slip-466.jpg',
    previewUrl: 'blob:x',
    sizeBytes: 1,
  }),
}));
vi.mock('../../src/services/slipCheckService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/slipCheckService')>()),
  isSlipCheckEnabled: async () => false,
  readSlipRef: async () => null,
}));

import ListingDetailPage from '../../src/pages/ListingDetailPage';
import BookingDatePage from '../../src/pages/BookingDatePage';
import BookingReviewPage from '../../src/pages/BookingReviewPage';
import BookingPayPage from '../../src/pages/BookingPayPage';

const raw = globalThis.setTimeout;
const tick = () => new Promise((r) => raw(r, 0));
const flush = () =>
  act(async () => {
    for (let i = 0; i < 8; i += 1) await tick();
  });

const listingOf = (title: string, extra = {}) => ({
  listing: makeWorkshop({ id: 'l1', slug: 'pottery', title, ...extra }),
  error: null,
});

const auth = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  session: null,
  user: { id: 'u1' },
  dbProfile: null,
  dbStudio: null,
  refreshProfileAndStudio: vi.fn(),
  connectionFailed: false,
  retryConnection: async () => m.retryConnection(),
} as unknown as AuthFakeValue;

let navState: unknown;
function NavCapture() {
  navState = useLocation().state;
  return null;
}

let container: HTMLDivElement;
let history: unknown = null;
function parse(path: string) {
  const [pathname, search] = path.split('?');
  return { pathname, search: search ? `?${search}` : '' };
}
let root: Root;

async function open(
  path: string,
  page = ListingDetailPage,
  route = '/listings/:slug',
) {
  await act(async () =>
    root.render(
      createElement(
        StrictMode,
        null,
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(
            AuthFake,
            { value: auth },
            createElement(
              MemoryRouter,
              {
                initialEntries: [{ ...parse(path), state: history }],
              },
              createElement(NavCapture),
              createElement(
                Routes,
                null,
                createElement(Route, {
                  path: route,
                  element: createElement(page),
                }),
                createElement(Route, {
                  path: '*',
                  element: createElement('p', null, 'elsewhere'),
                }),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  await flush();
}
const text = () => container.textContent ?? '';

beforeEach(() => {
  for (const fn of Object.values(m)) {
    if (typeof fn === 'function' && 'mockReset' in fn) fn.mockReset();
  }
  queryClient.clear();
  window.__bootListing = null;
  history = null;
  m.store = {
    isSaved: () => false,
    toggleSave: vi.fn(),
    showToast: m.showToast,
    updateProfile: vi.fn(),
    profile: { name: '', contact: '' },
    bookingActions: { createPaid: m.createPaid },
  };
  m.fetchListing.mockResolvedValue(listingOf('Pottery night'));
  m.fetchReviews.mockResolvedValue({ reviews: [], error: null });
  m.eligibility.mockResolvedValue({
    eligibility: { canSubmit: false, hasReviewed: false },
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

const failed = { listing: null, error: 'Failed to fetch' };
const missing = { listing: null, error: null };
const cameOnline = async () => {
  await act(async () => void window.dispatchEvent(new Event('online')));
  await flush();
};
const tryAgain = async () => {
  await act(async () =>
    [...container.querySelectorAll('button')]
      .find((b) => b.textContent === 'Try again')!
      .click(),
  );
  await flush();
};
const reads = () => m.fetchListing.mock.calls.length;

const STEPS = [
  ['Listing page', ListingDetailPage, '/listings/:slug', '/listings/pottery'],
  [
    'date step',
    BookingDatePage,
    '/listings/:slug/book',
    '/listings/pottery/book',
  ],
  [
    'Review',
    BookingReviewPage,
    '/listings/:slug/review',
    '/listings/pottery/review?adults=1',
  ],
  [
    'Pay',
    BookingPayPage,
    '/listings/:slug/pay',
    '/listings/pottery/pay?adults=1',
  ],
] as const;

describe.each(STEPS)('%s', (_name, page, route, path) => {
  it('says it could not connect, not "Listing not found", after a failed read', async () => {
    m.fetchListing.mockResolvedValue(failed);
    await open(path, page, route);
    expect(text()).toContain("Couldn't connect");
    expect(text()).not.toContain('Listing not found');
  });

  it('loads by itself on a recovery signal, and keeps the Checkout details', async () => {
    history = { guest: { name: 'Nok', contact: '089-555-0142' } };
    m.fetchListing.mockResolvedValue(failed);
    await open(path, page, route);
    const before = reads();
    m.fetchListing.mockResolvedValue(listingOf('Pottery night'));
    await cameOnline();
    expect(reads()).toBe(before + 1);
    expect(text()).not.toContain("Couldn't connect");
    expect(text()).not.toContain('Listing not found');
    expect(navState).toEqual(history);
  });

  it('reads once per signal or tap while the read still fails', async () => {
    m.fetchListing.mockResolvedValue(failed);
    await open(path, page, route);
    const before = reads();
    await flush();
    expect(reads()).toBe(before);
    await cameOnline();
    expect(reads()).toBe(before + 1);
    await tryAgain();
    expect(reads()).toBe(before + 2);
    expect(m.retryConnection).toHaveBeenCalledTimes(1);
    expect(text()).toContain("Couldn't connect");
  });

  it('shows "Listing not found" for a Listing that does not exist, and reads no more', async () => {
    m.fetchListing.mockResolvedValue(missing);
    await open(path, page, route);
    expect(text()).toContain('Listing not found');
    const before = reads();
    await cameOnline();
    expect(reads()).toBe(before);
  });
});

describe('a Listing that already shows', () => {
  it('stays on the Listing page when a background read fails', async () => {
    await open('/listings/pottery');
    m.fetchListing.mockResolvedValue(failed);
    await act(
      async () =>
        void invalidateListingData(queryClient, {
          slug: 'pottery',
          refetchActive: true,
        }),
    );
    await flush();
    expect(text()).toContain('Pottery night');
  });

  it('gives way to "Listing not found" when a later read finds it deleted', async () => {
    await open('/listings/pottery');
    m.fetchListing.mockResolvedValue(missing);
    await act(
      async () =>
        void invalidateListingData(queryClient, {
          slug: 'pottery',
          refetchActive: true,
        }),
    );
    await flush();
    expect(text()).toContain('Listing not found');
  });
});

describe('Listing page: a failed Reviews read (#727)', () => {
  const review = {
    id: 'r1',
    listingId: 'l1',
    bookingId: 'b1',
    userId: 'u9',
    reviewerName: 'Nok',
    initials: 'N',
    rating: 5,
    comment: 'Lovely class',
    createdAt: '2026-01-01T00:00:00Z',
  };
  const read = { reviews: [review], error: null };
  const down = { reviews: [], error: 'Failed to fetch' };
  const path = '/listings/pottery?tab=review';

  beforeEach(() => {
    m.fetchListing.mockResolvedValue(
      listingOf('Pottery night', { rating: 5, reviewCount: 1 }),
    );
  });

  it('does not say there are no reviews, and reads again on a recovery signal', async () => {
    m.fetchReviews.mockResolvedValue(down);
    await open(path);
    expect(text()).not.toContain('No reviews yet');
    expect(text()).toContain("Couldn't connect");
    m.fetchReviews.mockResolvedValue(read);
    await cameOnline();
    expect(text()).toContain('Lovely class');
  });

  it('reads again on Try again', async () => {
    m.fetchReviews.mockResolvedValue(down);
    await open(path);
    m.fetchReviews.mockResolvedValue(read);
    await tryAgain();
    expect(text()).toContain('Lovely class');
  });

  it('reads again with the Listing when both failed and the User taps Try again', async () => {
    m.fetchListing.mockResolvedValue(failed);
    m.fetchReviews.mockResolvedValue(down);
    await open(path);
    m.fetchListing.mockResolvedValue(listingOf('Pottery night'));
    m.fetchReviews.mockResolvedValue(read);
    await tryAgain();
    expect(text()).toContain('Lovely class');
  });

  it('keeps the reviews that show when a background read fails', async () => {
    m.fetchReviews.mockResolvedValue(read);
    await open(path);
    m.fetchReviews.mockResolvedValue(down);
    await act(
      async () =>
        void invalidateListingData(queryClient, {
          slug: 'pottery',
          refetchActive: true,
        }),
    );
    await flush();
    expect(text()).toContain('Lovely class');
  });
});

it('stores no review eligibility from another User’s session (#801)', async () => {
  localStorage.setItem('sb-x-auth-token', '{"user":{"id":"u2"}}');
  await open('/listings/pottery');
  expect(m.eligibility).toHaveBeenCalled();
  expect(
    queryClient.getQueryData(['user', 'u1', 'reviewEligibility', 'l1']),
  ).toBeUndefined();
  localStorage.clear();
});
