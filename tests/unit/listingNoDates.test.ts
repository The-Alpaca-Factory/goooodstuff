// @vitest-environment jsdom
// A Listing with no upcoming Session offers no booking (#703).
import { createElement, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { queryClient } from '../../src/lib/queryClient';
import { changeAppLanguage } from '../../src/i18n/i18n';
import { mapDbListingToListing } from '../../shared/services/listingCardMapper';
import type { DbListingRow } from '../../shared/services/listingCardMapper';
import type { Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ fetchListing: vi.fn() }));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    isSaved: () => false,
    toggleSave: vi.fn(),
    showToast: vi.fn(),
  }),
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchPublishedListingBySlug: mocks.fetchListing,
}));
vi.mock('../../src/services/reviewsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/reviewsService')>()),
  fetchListingReviewsBySlug: async () => ({ reviews: [], error: null }),
  getReviewEligibility: async () => ({
    eligibility: { canSubmit: false, hasReviewed: false },
    error: null,
  }),
}));

import ListingDetailPage from '../../src/pages/ListingDetailPage';
import BookingDatePage from '../../src/pages/BookingDatePage';

// What the app builds from a row whose only Session has ended
const ended = () =>
  mapDbListingToListing({
    id: 'l1',
    slug: 'pottery',
    title: 'Pottery',
    tagline: 'Clay',
    meeting_point: 'Studio',
    meeting_note: '',
    category: 'Craft',
    neighborhood: 'Ari',
    price: 500,
    duration_hours: 2,
    max_group_size: 4,
    status: 'published',
    sessions: [
      {
        id: 's0',
        listing_id: 'l1',
        starts_at: '2020-01-01T03:00:00.000Z',
        ends_at: '2020-01-01T05:00:00.000Z',
        capacity: 4,
        booked_seats: 0,
        status: 'open',
        cancel_reason: null,
      },
    ],
  } as unknown as DbListingRow);

const session = (remainingSeats: number): Session => ({
  id: 's1',
  listingId: 'l1',
  startsAt: '2099-01-01T03:00:00.000Z',
  endsAt: '2099-01-01T05:00:00.000Z',
  dateIso: '2099-01-01',
  startTime: '10:00',
  endTime: '12:00',
  capacity: 4,
  bookedSeats: 4 - remainingSeats,
  remainingSeats,
  status: remainingSeats > 0 ? 'open' : 'full',
});

const upcoming = (seats: number) =>
  makeWorkshop({
    slug: 'pottery',
    sessions: [session(seats)],
    slots: seats > 0 ? { '2099-01-01': ['10:00'] } : {},
    defaultDate: '2099-01-01',
    defaultTime: '10:00',
    timeOfDay: 'Morning',
  });

let container: HTMLDivElement;
let root: Root;

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function open(path: string, userId: string | null = null) {
  const auth = {
    authLoading: false,
    user: userId ? { id: userId } : null,
  } as unknown as AuthFakeValue;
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
            createElement(
              Routes,
              null,
              ...[
                ['/listings/:slug', ListingDetailPage],
                ['/listings/:slug/book', BookingDatePage],
              ].map(([p, C]) =>
                createElement(Route, {
                  key: p as string,
                  path: p as string,
                  element: createElement(C as () => ReactNode),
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
const barText = () => text().toLowerCase();
const bookLinks = () =>
  [...container.querySelectorAll('a')].filter((a) =>
    a.getAttribute('href')?.includes('book'),
  );

beforeEach(() => {
  queryClient.clear();
  mocks.fetchListing.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  act(() => root.unmount());
  container.remove();
  await changeAppLanguage('en');
});

describe('A Listing whose Sessions have all ended', () => {
  beforeEach(() => {
    mocks.fetchListing.mockResolvedValue({ listing: ended(), error: null });
  });

  it.each([null, 'u1'])(
    'says so and offers no booking (User %s)',
    async (userId) => {
      await open('/listings/pottery', userId);
      expect(barText()).toContain('no upcoming dates');
      expect(bookLinks()).toEqual([]);
      expect(barText()).not.toContain('book now');
      expect(barText()).not.toContain('sign in to book');
      expect(text()).not.toContain('Afternoon');
    },
  );

  it.each([null, 'u1'])(
    'shows a message and a way back on the date step (User %s)',
    async (userId) => {
      await open('/listings/pottery/book', userId);
      expect(text()).toContain('No upcoming dates');
      expect(text()).not.toContain('Available times');
      expect(text()).not.toContain('Sign in');
      expect(text()).not.toContain('Continue');
      const back = [...container.querySelectorAll('a')].find(
        (a) => a.textContent === 'Back to the listing',
      );
      expect(back?.getAttribute('href')).toBe('/listings/pottery');
    },
  );

  it('says it in Thai', async () => {
    await changeAppLanguage('th');
    await open('/listings/pottery');
    expect(text()).toContain('ยังไม่มีรอบที่กำลังจะมาถึง');
  });
});

describe('A Listing with upcoming Sessions', () => {
  it.each([3, 0])('keeps its booking bar with %i seats left', async (seats) => {
    mocks.fetchListing.mockResolvedValue({
      listing: upcoming(seats),
      error: null,
    });
    await open('/listings/pottery', 'u1');
    expect(barText()).toContain('book now');
    expect(text()).toContain('Morning');
    expect(barText()).not.toContain('no upcoming dates');
    if (seats === 0) expect(text()).toContain('Sold out');
  });

  it('keeps the date step for an open Session', async () => {
    mocks.fetchListing.mockResolvedValue({
      listing: upcoming(3),
      error: null,
    });
    await open('/listings/pottery/book', 'u1');
    expect(text()).toContain('Available times');
    expect(barText()).not.toContain('no upcoming dates');
  });

  it('says nothing about dates while the Listing loads or after a failed load', async () => {
    mocks.fetchListing.mockReturnValue(new Promise(() => {}));
    await open('/listings/pottery');
    expect(barText()).not.toContain('no upcoming dates');
    queryClient.clear();
    mocks.fetchListing.mockResolvedValue({ listing: null, error: 'down' });
    act(() => root.unmount());
    root = createRoot(container);
    await open('/listings/pottery');
    expect(barText()).not.toContain('no upcoming dates');
  });
});
