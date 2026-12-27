// @vitest-environment jsdom
// What the Listing page, its early requests and the Pay step show while their reads run, settle or fail.
import { createElement, act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
  type NavigateFunction,
} from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { queryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';
import { invalidateListingData } from '../../src/lib/listingInvalidation';
import type { Session } from '../../shared/types';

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
import BookingPayPage from '../../src/pages/BookingPayPage';
import { useGuestCancel } from '../../src/components/booking/useGuestCancel';
import { useSessionFull } from '../../src/components/host/useSessionFull';
import {
  invalidateListingCache,
  listingQueryOptions,
  listingReviewsQueryOptions,
  prefetchListing,
} from '../../src/services/listingPrefetch';
import { startBootListingFetch } from '../../src/services/listingQuery';

const raw = globalThis.setTimeout;
const tick = () => new Promise((r) => raw(r, 0));
const flush = () =>
  act(async () => {
    for (let i = 0; i < 8; i += 1) await tick();
  });

function deferred<T = unknown>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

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
  getUserId: () => 'u1',
  dbProfile: null,
  dbStudio: null,
  refreshProfileAndStudio: vi.fn(),
} as unknown as AuthFakeValue;

let navigate: NavigateFunction;
function NavCapture() {
  navigate = useNavigate();
  return null;
}

let container: HTMLDivElement;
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
              { initialEntries: [path] },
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
const go = async (path: string) => {
  await act(async () => void navigate(path));
  await flush();
};
const text = () => container.textContent ?? '';

beforeEach(() => {
  for (const fn of Object.values(m)) {
    if (typeof fn === 'function' && 'mockReset' in fn) fn.mockReset();
  }
  queryClient.clear();
  window.__bootListing = null;
  m.store = {
    isSaved: () => false,
    toggleSave: vi.fn(),
    showToast: m.showToast,
    updateProfile: vi.fn(),
    profile: { name: '' },
    bookingActions: { createPaid: m.createPaid },
  };
  m.fetchListing.mockImplementation(async (slug: string) => ({
    listing: makeWorkshop({ id: 'l1', slug, title: `Signed ${slug}` }),
    error: null,
  }));
  m.fetchReviews.mockResolvedValue({ reviews: [], error: null });
  m.fetchReviewsById.mockResolvedValue({ reviews: [], error: null });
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

const stale = () => vi.setSystemTime(Date.now() + 31_000);

describe('Listing page: a visit waits for its own read when data is stale', () => {
  it('shows the skeleton, not "not found", while a retry after a failed refresh runs', async () => {
    await open('/listings/pottery');
    await go('/away');
    stale();
    m.fetchListing.mockResolvedValueOnce({ listing: null, error: 'boom' });
    await go('/listings/pottery');
    expect(text()).toContain("Couldn't connect");
    await go('/away');
    const gate = deferred();
    m.fetchListing.mockReturnValueOnce(gate.promise);
    await go('/listings/pottery');
    expect(text()).not.toContain("Couldn't connect");
    expect(text()).not.toContain('Signed pottery');
    gate.resolve(listingOf('Retried'));
    await flush();
    expect(text()).toContain('Retried');
  });

  it('shows no old Listing on the visit after an invalidation, then the new one', async () => {
    await open('/listings/pottery');
    expect(text()).toContain('Signed pottery');
    await go('/away');
    invalidateListingCache('pottery');
    const gate = deferred();
    m.fetchListing.mockReturnValueOnce(gate.promise);
    await go('/listings/pottery');
    expect(text()).not.toContain('Signed pottery');
    gate.resolve({ listing: null, error: null });
    await flush();
    expect(text()).toContain('Listing not found');
  });

  it('shows the Reviews of a stale visit only after its own read', async () => {
    m.fetchReviews.mockResolvedValue({
      reviews: [
        {
          id: 'r1',
          listingId: 'l1',
          bookingId: 'b1',
          userId: 'u9',
          reviewerName: 'Old Reviewer',
          initials: 'OR',
          rating: 5,
          comment: 'Old comment',
          createdAt: '2026-01-01T00:00:00Z',
        },
      ],
      error: null,
    });
    await open('/listings/pottery?tab=review');
    expect(text()).toContain('Old comment');
    await go('/away');
    stale();
    const gate = deferred();
    m.fetchReviews.mockReturnValueOnce(gate.promise);
    await go('/listings/pottery?tab=review');
    expect(text()).not.toContain('Old comment');
    gate.resolve({ reviews: [], error: null });
    await flush();
    expect(text()).not.toContain('Old comment');
  });

  it('cannot lose an open Review form to a failed refresh, because the form is not shown during the read', async () => {
    m.eligibility.mockResolvedValue({
      eligibility: { canSubmit: true, hasReviewed: false },
      error: null,
    });
    await open('/listings/pottery?tab=review');
    expect(container.querySelector('textarea')).not.toBeNull();
    await go('/away');
    stale();
    const gate = deferred();
    m.fetchListing.mockReturnValueOnce(gate.promise);
    await go('/listings/pottery?tab=review');
    expect(container.querySelector('textarea')).toBeNull();
    gate.resolve({ listing: null, error: 'boom' });
    await flush();
    expect(text()).toContain("Couldn't connect");
  });

  it('shows fresh data at once with no request', async () => {
    await open('/listings/pottery');
    await go('/away');
    await go('/listings/pottery');
    expect(text()).toContain('Signed pottery');
    expect(m.fetchListing).toHaveBeenCalledTimes(1);
    expect(m.fetchReviews).toHaveBeenCalledTimes(1);
  });

  it('follows a slug change without a remount', async () => {
    await open('/listings/pottery');
    expect(text()).toContain('Signed pottery');
    const gate = deferred();
    m.fetchListing.mockReturnValueOnce(gate.promise);
    await go('/listings/weaving');
    expect(text()).not.toContain('Signed pottery');
    gate.resolve(listingOf('Weaving Night', { slug: 'weaving' }));
    await flush();
    expect(text()).toContain('Weaving Night');
  });

  it('joins a prefetch that is still running and sends one request each', async () => {
    const gate = deferred();
    m.fetchListing.mockReturnValueOnce(gate.promise);
    prefetchListing('pottery');
    await flush();
    await open('/listings/pottery');
    expect(text()).not.toContain('Signed');
    gate.resolve(listingOf('Prefetched'));
    await flush();
    expect(text()).toContain('Prefetched');
    expect(m.fetchListing).toHaveBeenCalledTimes(1);
    expect(m.fetchReviews).toHaveBeenCalledTimes(1);
  });

  it('keeps the page while a User change refreshes it', async () => {
    await open('/listings/pottery');
    const gate = deferred();
    m.fetchListing.mockReturnValueOnce(gate.promise);
    await act(async () =>
      invalidateListingData(queryClient, { refetchActive: true }),
    );
    await flush();
    expect(text()).toContain('Signed pottery');
    gate.resolve(listingOf('Owner view'));
    await flush();
    expect(text()).toContain('Owner view');
  });

  it('restarts a first read that a User change overtakes, and keeps only the new answer', async () => {
    const first = deferred();
    const second = deferred();
    m.fetchListing
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await open('/listings/pottery');
    await act(async () =>
      invalidateListingData(queryClient, { refetchActive: true }),
    );
    await flush();
    expect(m.fetchListing).toHaveBeenCalledTimes(2);
    first.resolve(listingOf('Visitor view'));
    await flush();
    expect(text()).not.toContain('Visitor view');
    second.resolve(listingOf('Owner view'));
    await flush();
    expect(text()).toContain('Owner view');
  });
});

describe('Listing page: why a Guest cannot write a Review yet', () => {
  afterEach(() => {
    auth.dbStudio = null;
  });

  it.each([
    ['session_not_ended', 'The review opens after the Session ends.'],
    ['not_checked_in', 'The Host has to check you in'],
  ])(
    '%s shows a note, but not to the Host of the Listing',
    async (reason, note) => {
      m.eligibility.mockResolvedValue({
        eligibility: { canSubmit: false, hasReviewed: false, reason },
        error: null,
      });
      await open('/listings/pottery?tab=review');
      expect(text()).toContain(note);

      auth.dbStudio = {
        id: makeWorkshop().studioId!,
        owner_id: 'u1',
      } as AuthFakeValue['dbStudio'];
      await go('/away');
      await go('/listings/pottery?tab=review');
      expect(text()).toContain('0 reviews');
      expect(text()).not.toContain(note);
    },
  );
});

describe('Listing page: a Review submit', () => {
  const newReview = {
    id: 'r2',
    listingId: 'l1',
    bookingId: 'b2',
    userId: 'u1',
    reviewerName: 'New Reviewer',
    initials: 'NR',
    rating: 4,
    comment: 'Brand new',
    createdAt: '2026-01-02T00:00:00Z',
  };

  async function submit() {
    const star = container.querySelector(
      '[aria-label="Rate 4 out of 5 stars"]',
    ) as HTMLElement;
    await act(async () => star.click());
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    await flush();
  }

  beforeEach(() => {
    m.eligibility.mockResolvedValue({
      eligibility: { canSubmit: true, hasReviewed: false },
      error: null,
    });
    m.submitReview.mockResolvedValue({ review: newReview, error: null });
    m.fetchReviewsById.mockResolvedValue({ reviews: [newReview], error: null });
  });

  it('is not overwritten by a read that started before it', async () => {
    await open('/listings/pottery?tab=review');
    const older = deferred();
    m.fetchReviews.mockReturnValueOnce(older.promise);
    await act(async () =>
      invalidateListingData(queryClient, { refetchActive: true }),
    );
    await flush();
    await submit();
    expect(text()).toContain('New Reviewer');
    older.resolve({ reviews: [], error: null });
    await flush();
    expect(text()).toContain('New Reviewer');
  });

  const listingRead = (price: number) => ({
    listing: makeWorkshop({ id: 'l1', slug: 'pottery', price }),
    error: null,
  });

  it('is not overwritten by an older Listing read that is still running', async () => {
    await open('/listings/pottery?tab=review');
    const older = deferred();
    m.fetchListing.mockReturnValueOnce(older.promise);
    await act(async () =>
      invalidateListingData(queryClient, { refetchActive: true }),
    );
    await flush();
    m.fetchListing.mockResolvedValueOnce(listingRead(1111));
    await submit();
    expect(text()).toContain('1,111');
    older.resolve(listingRead(2222));
    await flush();
    expect(text()).toContain('1,111');
    expect(text()).not.toContain('2,222');
  });

  it('leaves a running Listing read alone when the reload finds no Listing', async () => {
    await open('/listings/pottery?tab=review');
    const running = deferred();
    m.fetchListing.mockReturnValueOnce(running.promise);
    await act(async () =>
      invalidateListingData(queryClient, { refetchActive: true }),
    );
    await flush();
    m.fetchListing.mockResolvedValueOnce({ listing: null, error: 'boom' });
    await submit();
    running.resolve(listingRead(3333));
    await flush();
    expect(text()).toContain('3,333');
  });

  it('marks the Listing and Reviews stale, so the next visit reads again', async () => {
    await open('/listings/pottery?tab=review');
    await submit();
    expect(m.fetchListing).toHaveBeenCalledTimes(2);
    await go('/away');
    await go('/listings/pottery?tab=review');
    expect(m.fetchListing).toHaveBeenCalledTimes(3);
    expect(m.fetchReviews).toHaveBeenCalledTimes(2);
  });
});

const withProviders = (Probe: () => null) =>
  createElement(
    QueryClientProvider,
    { client: queryClient },
    createElement(AuthFake, { value: auth }, createElement(Probe)),
  );

describe('Seat changes that fail refresh nothing', () => {
  let guest: ReturnType<typeof useGuestCancel>;
  let host: ReturnType<typeof useSessionFull>;
  const cancel = vi.fn();
  function GuestProbe() {
    guest = useGuestCancel(() => undefined, 'pottery');
    return null;
  }
  function HostProbe() {
    host = useSessionFull({
      listingSlug: 'pottery',
      applySessionUpdate: async () => undefined,
      reload: async () => undefined,
    });
    return null;
  }
  beforeEach(() => {
    cancel.mockReset();
    m.store = {
      showToast: m.showToast,
      bookingActions: { cancel },
    };
  });

  it('a failed Guest cancel', async () => {
    await queryClient.fetchQuery(listingQueryOptions('pottery'));
    m.fetchListing.mockClear();
    cancel.mockResolvedValue({ booking: null, error: 'Too late' });
    await act(async () => root.render(withProviders(GuestProbe)));
    await act(async () => guest.confirmCancel('b1'));
    await queryClient.fetchQuery(listingQueryOptions('pottery'));
    expect(m.fetchListing).not.toHaveBeenCalled();
  });

  it('a failed Mark as Full', async () => {
    await queryClient.fetchQuery(listingQueryOptions('pottery'));
    m.fetchListing.mockClear();
    const service = await import('../../src/services/hostListingsService');
    vi.spyOn(service, 'setSessionMarkedFull').mockResolvedValue({
      session: null,
      error: 'No',
    });
    await act(async () => root.render(withProviders(HostProbe)));
    await act(async () => host.toggle({ id: 's1' } as Session));
    await queryClient.fetchQuery(listingQueryOptions('pottery'));
    expect(m.fetchListing).not.toHaveBeenCalled();
  });
});

const row = (slug: string, title: string) => ({
  id: 'l1',
  studio_id: 's1',
  slug,
  title,
  tagline: '',
  category: 'Craft',
  custom_category_label: null,
  neighborhood: 'Ari',
  meeting_point: 'Ari',
  price: 900,
  youth_allowed: false,
  youth_price: null,
  duration_hours: 2,
  max_group_size: 6,
  images: [],
  status: 'published',
  rating_avg: 0,
  review_count: 1,
  created_at: '2026-01-01T00:00:00Z',
  studio: { id: 's1', name: 'Ari', verification_status: 'approved' },
  sessions: [],
});
const reviewRow = {
  id: 'r1',
  listing_id: 'l1',
  booking_id: 'b1',
  user_id: 'u9',
  reviewer_name: 'Early Reviewer',
  rating: 5,
  comment: 'Early comment',
  created_at: '2026-01-01T00:00:00Z',
};

describe('direct link: early requests', () => {
  let early: {
    listing: ReturnType<typeof deferred<unknown[] | null>>;
    reviews: ReturnType<typeof deferred<unknown[] | null>>;
  };

  beforeEach(() => {
    early = { listing: deferred(), reviews: deferred() };
    window.__bootListing = {
      slug: 'pottery',
      listing: early.listing.promise,
      reviews: early.reviews.promise,
    };
    expect(startBootListingFetch).toBeTypeOf('function');
  });

  const noSignedInReads = () => {
    expect(m.fetchListing).not.toHaveBeenCalled();
    expect(m.fetchReviews).not.toHaveBeenCalled();
  };

  it('uses both when they succeed after the page mounted', async () => {
    await open('/listings/pottery?tab=review');
    early.listing.resolve([row('pottery', 'Early Pottery')]);
    early.reviews.resolve([reviewRow]);
    await flush();
    expect(text()).toContain('Early Reviewer');
    noSignedInReads();
  });

  it('uses both when they were already settled at mount', async () => {
    early.listing.resolve([row('pottery', 'Early Pottery')]);
    early.reviews.resolve([reviewRow]);
    await flush();
    await open('/listings/pottery?tab=review');
    expect(text()).toContain('Early Reviewer');
    noSignedInReads();
  });

  it('falls back to both signed-in requests when both fail', async () => {
    await open('/listings/pottery');
    early.listing.resolve(null);
    early.reviews.resolve(null);
    await flush();
    expect(text()).toContain('Signed pottery');
    expect(m.fetchListing).toHaveBeenCalledTimes(1);
    expect(m.fetchReviews).toHaveBeenCalledTimes(1);
  });

  it('falls back when the early Listing is empty, and drops the early Reviews', async () => {
    await open('/listings/pottery?tab=review');
    early.listing.resolve([]);
    early.reviews.resolve([reviewRow]);
    await flush();
    expect(text()).not.toContain('Early Reviewer');
    expect(m.fetchListing).toHaveBeenCalledTimes(1);
    expect(m.fetchReviews).toHaveBeenCalledTimes(1);
  });

  it('sends the signed-in Reviews request at once when the early Listing failed, without waiting for the early Reviews', async () => {
    await open('/listings/pottery');
    early.listing.resolve(null);
    await flush();
    expect(m.fetchReviews).toHaveBeenCalledTimes(1);
    early.reviews.resolve([reviewRow]);
    await flush();
    expect(m.fetchReviews).toHaveBeenCalledTimes(1);
  });

  it('reads only the Reviews again when only they failed', async () => {
    await open('/listings/pottery?tab=review');
    early.listing.resolve([row('pottery', 'Early Pottery')]);
    early.reviews.resolve(null);
    await flush();
    expect(text()).toContain('0.0 · 1 review');
    expect(m.fetchListing).not.toHaveBeenCalled();
    expect(m.fetchReviews).toHaveBeenCalledTimes(1);
  });

  it('does not use them for another slug, even when the slug changes while they are pending', async () => {
    await open('/listings/pottery');
    await go('/listings/weaving');
    early.listing.resolve([row('pottery', 'Early Pottery')]);
    early.reviews.resolve([reviewRow]);
    await flush();
    expect(text()).toContain('Signed weaving');
    expect(text()).not.toContain('Early Pottery');
  });
});

describe('Pay step: a failed Transfer Slip submit', () => {
  const session = (remainingSeats: number): Session => ({
    id: 's1',
    listingId: 'l1',
    startsAt: '2099-01-01T03:00:00.000Z',
    endsAt: '2099-01-01T05:00:00.000Z',
    dateIso: '2099-01-01',
    startTime: '10:00',
    endTime: '12:00',
    capacity: 8,
    bookedSeats: 8 - remainingSeats,
    remainingSeats,
    status: 'open',
  });
  const paid = (seats: number) => ({
    listing: makeWorkshop({
      id: 'l1',
      slug: 'pottery',
      title: 'Pottery Paid',
      price: 500,
      youthPrice: 250,
      sessions: [session(seats)],
      promptPayQr: {
        qrImageUrl: 'https://x.test/qr.png',
        promptPayId: '0812345678',
      },
    }),
    error: null,
  });

  async function fill() {
    const contact = container.querySelector(
      '#pay-guest-contact',
    ) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(contact, '0812345678');
      contact.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const file = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    Object.defineProperty(file, 'files', {
      value: [new File(['x'], 'slip.jpg', { type: 'image/jpeg' })],
      configurable: true,
    });
    await act(async () => {
      file.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flush();
  }

  async function submit() {
    await act(async () => {
      container
        .querySelector('form')!
        .dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
    });
    await flush();
  }

  beforeEach(() => {
    m.createPaid.mockResolvedValue({
      booking: null,
      error: 'Seats gone',
      failedAt: 'create',
    });
  });

  it('refreshes the Seats, keeps the slip and contact, and marks the Listing stale', async () => {
    await queryClient.fetchQuery(listingQueryOptions('pottery'));
    expect(
      queryClient.getQueryState(queryKeys.listing('pottery'))?.isInvalidated,
    ).toBe(false);
    m.fetchListing.mockResolvedValueOnce(paid(8));
    await open(
      '/listings/pottery/pay?sessionId=s1&adults=2',
      BookingPayPage,
      '/listings/:slug/pay',
    );
    await fill();
    expect(text()).toContain('slip-466.jpg');
    m.fetchListing.mockResolvedValueOnce(paid(1));
    await submit();
    expect(m.createPaid).toHaveBeenCalledTimes(1);
    expect(m.fetchListing).toHaveBeenCalledTimes(3);
    expect(text()).toContain('Not enough seats left');
    expect(text()).not.toContain('Seats gone');
    expect(
      queryClient.getQueryState(queryKeys.listing('pottery'))?.isInvalidated,
    ).toBe(true);

    // The Seats come back, with the slip and contact the Guest had entered
    m.fetchListing.mockResolvedValueOnce(paid(8));
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await flush();
    expect(text()).toContain('slip-466.jpg');
    expect(
      (container.querySelector('#pay-guest-contact') as HTMLInputElement).value,
    ).toBe('0812345678');
  });
});

describe('reads that are not for a page', () => {
  it('keeps both prefetch reads under the keys of the Listing page', async () => {
    prefetchListing('pottery');
    await flush();
    expect(
      queryClient.getQueryData(queryKeys.listing('pottery')),
    ).toBeDefined();
    expect(
      queryClient.getQueryData(queryKeys.listingReviews('pottery')),
    ).toBeDefined();
    expect(listingReviewsQueryOptions('pottery').queryKey).toEqual(
      queryKeys.listingReviews('pottery'),
    );
  });
});
