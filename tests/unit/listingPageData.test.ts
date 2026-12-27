// @vitest-environment jsdom
// Behaviour of the Listing page and the Checkout steps as Guests see it, whatever loads the data.
import { createElement, act, type ReactNode } from 'react';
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
import type { Listing, Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

// Faked before the app modules load, so a clock read at load time is the fake one too
vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
});

const mocks = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  fetchListing: vi.fn(),
  fetchReviewsBySlug: vi.fn(),
  fetchReviewsById: vi.fn(),
  eligibility: vi.fn(),
  submitReview: vi.fn(),
  createFree: vi.fn(),
  track: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => mocks.store,
}));
vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchPublishedListingBySlug: mocks.fetchListing,
}));
vi.mock('../../src/services/reviewsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/reviewsService')>()),
  fetchListingReviewsBySlug: mocks.fetchReviewsBySlug,
  fetchListingReviews: mocks.fetchReviewsById,
  getReviewEligibility: mocks.eligibility,
  submitListingReview: mocks.submitReview,
}));

import { NOT_OWNER_ERROR } from '../../src/services/serviceHelpers';
import ListingDetailPage from '../../src/pages/ListingDetailPage';
import BookingDatePage from '../../src/pages/BookingDatePage';
import BookingReviewPage from '../../src/pages/BookingReviewPage';
import BookingPayPage from '../../src/pages/BookingPayPage';
import { prefetchListing } from '../../src/services/listingPrefetch';
import {
  mapDbReviewRow,
  type DbReviewRow,
} from '../../src/services/reviewsService';

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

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

const pottery = (title: string, seats: number, extra: Partial<Listing> = {}) =>
  makeWorkshop({
    id: 'l1',
    slug: 'pottery',
    title,
    price: 0,
    youthPrice: 0,
    sessions: [session(seats)],
    ...extra,
  });

const found = (listing: Listing) => ({ listing, error: null });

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

async function open(path: string) {
  await act(async () =>
    root.render(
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
              ...[
                ['/listings/:slug', ListingDetailPage],
                ['/listings/:slug/book', BookingDatePage],
                ['/listings/:slug/review', BookingReviewPage],
                ['/listings/:slug/pay', BookingPayPage],
              ].map(([p, C]) =>
                createElement(Route, {
                  key: p as string,
                  path: p as string,
                  element: createElement(C as () => ReactNode),
                }),
              ),
              createElement(Route, {
                path: '*',
                element: createElement('p', null, 'elsewhere'),
              }),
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

function resetCaches() {
  queryClient.clear();
}

beforeEach(() => {
  for (const fn of Object.values(mocks)) {
    if (typeof fn === 'function' && 'mockReset' in fn) fn.mockReset();
  }
  resetCaches();
  window.__bootListing = null;
  mocks.store = {
    isSaved: () => false,
    toggleSave: vi.fn(),
    showToast: mocks.showToast,
    updateProfile: vi.fn(),
    profile: { name: '' },
    bookingActions: { createFree: mocks.createFree },
  };
  mocks.fetchListing.mockResolvedValue(found(pottery('Pottery Night', 3)));
  mocks.fetchReviewsBySlug.mockResolvedValue({ reviews: [], error: null });
  mocks.fetchReviewsById.mockResolvedValue({ reviews: [], error: null });
  mocks.eligibility.mockResolvedValue({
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

describe('Listing page: 30-second window', () => {
  it('opening a Listing again within 30 seconds sends no request; after 30 seconds it does', async () => {
    await open('/listings/pottery');
    expect(text()).toContain('Pottery Night');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
    expect(mocks.fetchReviewsBySlug).toHaveBeenCalledTimes(1);

    await go('/away');
    vi.setSystemTime(Date.now() + 20_000);
    await go('/listings/pottery');
    expect(text()).toContain('Pottery Night');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
    expect(mocks.fetchReviewsBySlug).toHaveBeenCalledTimes(1);

    await go('/away');
    vi.setSystemTime(Date.now() + 20_000);
    await go('/listings/pottery');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(2);
    expect(mocks.fetchReviewsBySlug).toHaveBeenCalledTimes(2);
  });

  it('keeps a missing Listing like any result, and tries a failed read again', async () => {
    mocks.fetchListing.mockResolvedValueOnce({ listing: null, error: null });
    await open('/listings/pottery');
    expect(text()).toContain('Listing not found');
    await go('/away');
    await go('/listings/pottery');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);

    await go('/away');
    resetCaches();
    mocks.fetchListing.mockResolvedValueOnce({ listing: null, error: 'boom' });
    await go('/listings/pottery');
    expect(text()).toContain("Couldn't connect");
    await go('/away');
    await go('/listings/pottery');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(3);
    expect(text()).toContain('Pottery Night');
  });

  it('says it could not connect, without the old Listing, when a read after the 30 seconds fails', async () => {
    await open('/listings/pottery');
    await go('/away');
    vi.setSystemTime(Date.now() + 31_000);
    mocks.fetchListing.mockResolvedValueOnce({ listing: null, error: 'boom' });
    await go('/listings/pottery');
    expect(text()).toContain("Couldn't connect");
  });

  it('tracks listing_opened once per opened Listing', async () => {
    await open('/listings/pottery');
    expect(
      mocks.track.mock.calls.filter(([n]) => n === 'listing_opened'),
    ).toHaveLength(1);
  });
});

describe('Listing page: prefetch', () => {
  it('press and focus prefetch once, and opening the page then sends one request each', async () => {
    const gate = deferred<ReturnType<typeof found>>();
    mocks.fetchListing.mockReturnValueOnce(gate.promise);
    prefetchListing('pottery');
    prefetchListing('pottery');
    await flush();
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
    expect(mocks.fetchReviewsBySlug).toHaveBeenCalledTimes(1);
    await open('/listings/pottery');
    gate.resolve(found(pottery('Pottery Night', 3)));
    await flush();
    expect(text()).toContain('Pottery Night');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
    expect(mocks.fetchReviewsBySlug).toHaveBeenCalledTimes(1);
  });
});

const row = {
  id: 'l1',
  studio_id: 's1',
  slug: 'pottery',
  title: 'Early Pottery',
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
};
const reviewRow: DbReviewRow = {
  id: 'r1',
  listing_id: 'l1',
  booking_id: 'b1',
  user_id: 'u9',
  reviewer_name: 'Early Reviewer',
  rating: 5,
  comment: 'Early comment',
  created_at: '2026-01-01T00:00:00Z',
};

describe('Listing page: direct link', () => {
  it('uses the early requests and sends nothing twice', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    window.__bootListing = {
      slug: 'pottery',
      listing: Promise.resolve([row]),
      reviews: Promise.resolve([reviewRow]),
    };
    await open('/listings/pottery');
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    expect(text()).toContain('Early Pottery');
    expect(mocks.fetchListing).not.toHaveBeenCalled();
    expect(mocks.fetchReviewsBySlug).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mapDbReviewRow(reviewRow).reviewerName).toBe('Early Reviewer');
    fetchSpy.mockRestore();
  });

  it('falls back to the signed-in request when the early Listing is missing, and drops the early reviews', async () => {
    window.__bootListing = {
      slug: 'pottery',
      listing: Promise.resolve(null),
      reviews: Promise.resolve([reviewRow]),
    };
    await open('/listings/pottery');
    expect(text()).toContain('Pottery Night');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
    expect(mocks.fetchReviewsBySlug).toHaveBeenCalledTimes(1);
  });
});

describe.each([
  ['Date', '/listings/pottery/book', 'Loading upcoming sessions…'],
  [
    'Review',
    '/listings/pottery/review?sessionId=s1',
    'Loading booking details…',
  ],
  ['Pay', '/listings/pottery/pay?sessionId=s1', 'Loading PromptPay checkout…'],
])('Checkout %s step', (_step, path, loading) => {
  it('waits for a read made after it opened and never shows cached Seats first', async () => {
    await open('/listings/pottery');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(1);
    await go('/away');

    const gate = deferred<ReturnType<typeof found>>();
    mocks.fetchListing.mockReturnValueOnce(gate.promise);
    await go(path);
    expect(text()).toContain(loading);
    expect(text()).not.toContain('Pottery Night');
    expect(mocks.fetchListing).toHaveBeenCalledTimes(2);

    gate.resolve(found(pottery('Pottery Fresh', 2)));
    await flush();
    expect(text()).not.toContain(loading);
    expect(text()).toContain('Pottery Fresh');
  });

  it('is not satisfied by a read that started before the step opened', async () => {
    const older = deferred<ReturnType<typeof found>>();
    const newer = deferred<ReturnType<typeof found>>();
    mocks.fetchListing
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);
    prefetchListing('pottery');
    await flush();
    await open(path);
    expect(text()).toContain(loading);

    older.resolve(found(pottery('Pottery Older', 3)));
    await flush();
    expect(text()).toContain(loading);
    expect(text()).not.toContain('Pottery Older');

    newer.resolve(found(pottery('Pottery Newer', 2)));
    await flush();
    expect(text()).not.toContain(loading);
    expect(text()).toContain('Pottery Newer');
  });

  it('says it could not connect when the read fails', async () => {
    mocks.fetchListing.mockResolvedValue({ listing: null, error: 'boom' });
    await open(path);
    expect(text()).toContain("Couldn't connect");
  });
});

describe('Checkout: reads of the other screens', () => {
  it('a step is not satisfied by the read of the step before it', async () => {
    const first = deferred<ReturnType<typeof found>>();
    const second = deferred<ReturnType<typeof found>>();
    mocks.fetchListing
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    await open('/listings/pottery/book');
    await go('/listings/pottery/review?sessionId=s1');
    expect(text()).toContain('Loading booking details…');

    first.resolve(found(pottery('Pottery First', 3)));
    await flush();
    expect(text()).toContain('Loading booking details…');

    second.resolve(found(pottery('Pottery Second', 2)));
    await flush();
    expect(text()).toContain('Pottery Second');
  });
});

describe('Checkout: failed Booking submit', () => {
  async function openAndConfirm(refresh: unknown) {
    mocks.createFree.mockResolvedValue({
      booking: null,
      error: 'This session is sold out or no longer open',
    });
    mocks.fetchListing.mockResolvedValueOnce(found(pottery('Pottery', 3)));
    await open('/listings/pottery/review?sessionId=s1');
    expect(text()).toContain('3 seats left');

    mocks.fetchListing.mockResolvedValueOnce(refresh);
    const contact = container.querySelector(
      '#booking-guest-contact',
    ) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )!.set!.call(contact, '0812345678');
      contact.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const confirm = Array.from(container.querySelectorAll('button')).find((b) =>
      /CONFIRM FREE BOOKING/.test(b.textContent ?? ''),
    )!;
    await act(async () => confirm.click());
    await flush();
  }

  it('refreshes the Seats on screen', async () => {
    await openAndConfirm(found(pottery('Pottery', 0)));
    expect(mocks.createFree).toHaveBeenCalledTimes(1);
    expect(text()).toContain('This session is sold out or no longer open');
    expect(text()).not.toContain('3 seats left');
  });

  it('keeps the form mounted while the refresh runs', async () => {
    const gate = deferred<ReturnType<typeof found>>();
    await openAndConfirm(gate.promise);
    expect(container.querySelector('#booking-guest-contact')).not.toBeNull();
    expect(text()).toContain('This session is sold out or no longer open');
    gate.resolve(found(pottery('Pottery', 0)));
    await flush();
    expect(container.querySelector('#booking-guest-contact')).not.toBeNull();
  });

  it('keeps the old Listing when that refresh fails', async () => {
    await openAndConfirm({ listing: null, error: 'down' });
    expect(mocks.createFree).toHaveBeenCalledTimes(1);
    expect(mocks.fetchListing).toHaveBeenCalledTimes(2);
    expect(text()).toContain('3 seats left');
  });
});

describe('Listing page: Review', () => {
  const newReview = mapDbReviewRow({
    ...reviewRow,
    id: 'r2',
    reviewer_name: 'New Reviewer',
    comment: 'Brand new',
    rating: 4,
  });

  async function submit() {
    mocks.eligibility.mockResolvedValue({
      eligibility: { canSubmit: true, hasReviewed: false },
      error: null,
    });
    mocks.submitReview.mockResolvedValue({ review: newReview, error: null });
    await open('/listings/pottery?tab=review');
    const star = container.querySelector(
      '[aria-label="Rate 4 out of 5 stars"]',
    ) as HTMLElement;
    await act(async () => star.click());
    const form = container.querySelector('form')!;
    await act(async () => {
      form.dispatchEvent(
        new Event('submit', { bubbles: true, cancelable: true }),
      );
    });
    await flush();
  }

  it('updates the Reviews and the rating from the refresh', async () => {
    mocks.fetchReviewsById.mockResolvedValue({
      reviews: [newReview],
      error: null,
    });
    mocks.fetchListing
      .mockResolvedValueOnce(found(pottery('Pottery Night', 3)))
      .mockResolvedValueOnce(
        found(pottery('Pottery Night', 3, { rating: 4, reviewCount: 1 })),
      );
    await submit();
    expect(text()).toContain('New Reviewer');
    expect(text()).toContain('4.0 · 1 review');
    expect(text()).toContain('You reviewed this listing');
    expect(mocks.showToast).toHaveBeenCalledWith('Thank you for your review!');
  });

  it('adds the new Review locally when the Reviews refresh fails', async () => {
    mocks.fetchReviewsById.mockResolvedValue({ reviews: [], error: 'down' });
    await submit();
    expect(text()).toContain('New Reviewer');
  });

  it('averages the Reviews when the Listing refresh finds nothing', async () => {
    mocks.fetchReviewsById.mockResolvedValue({
      reviews: [newReview],
      error: null,
    });
    mocks.fetchListing
      .mockResolvedValueOnce(found(pottery('Pottery Night', 3)))
      .mockResolvedValueOnce({ listing: null, error: 'down' });
    await submit();
    expect(text()).toContain('4.0 · 1 review');
  });

  it('writes no User data back when the User signs out while the submit is pending', async () => {
    const gate = deferred<{ review: typeof newReview; error: null }>();
    mocks.eligibility.mockResolvedValue({
      eligibility: { canSubmit: true, hasReviewed: false },
      error: null,
    });
    mocks.submitReview.mockReturnValue(gate.promise);
    await open('/listings/pottery?tab=review');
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
    const signedIn = auth.user;
    (auth as { user: unknown }).user = null;
    queryClient.removeQueries({ queryKey: ['user', 'u1'] });
    await go('/listings/pottery?tab=review&again=1');
    gate.resolve({ review: newReview, error: null });
    await flush();
    (auth as { user: unknown }).user = signedIn;
    expect(
      queryClient.getQueryCache().findAll({ queryKey: ['user', 'u1'] }),
    ).toHaveLength(0);
  });

  it('shows no toast when the submit is refused for another User', async () => {
    mocks.submitReview.mockResolvedValue({
      review: null,
      error: NOT_OWNER_ERROR,
    });
    mocks.eligibility.mockResolvedValue({
      eligibility: { canSubmit: true, hasReviewed: false },
      error: null,
    });
    await open('/listings/pottery?tab=review');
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
    expect(mocks.submitReview).toHaveBeenCalledWith('u1', 'l1', 4, '');
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it('keeps the form when the submit fails', async () => {
    mocks.submitReview.mockResolvedValue({
      review: null,
      error: 'You have already reviewed this listing',
    });
    mocks.eligibility.mockResolvedValue({
      eligibility: { canSubmit: true, hasReviewed: false },
      error: null,
    });
    await open('/listings/pottery?tab=review');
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
    expect(text()).toContain('You have already reviewed this listing');
    expect(mocks.showToast).toHaveBeenCalledWith(
      'You have already reviewed this listing',
    );
  });
});
