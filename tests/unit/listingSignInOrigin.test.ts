// @vitest-environment jsdom
// Sign-in that starts on the Listing page keeps the screen the Guest came from (#824).
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { queryClient } from '../../src/lib/queryClient';
import { resolveAuthRedirect } from '../../shared/utils/navigation';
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
}));

import ListingDetailPage from '../../src/pages/ListingDetailPage';
import BookingDatePage from '../../src/pages/BookingDatePage';

const session: Session = {
  id: 's1',
  listingId: 'l1',
  startsAt: '2099-01-01T03:00:00.000Z',
  endsAt: '2099-01-01T05:00:00.000Z',
  dateIso: '2099-01-01',
  startTime: '10:00',
  endTime: '12:00',
  capacity: 4,
  bookedSeats: 0,
  remainingSeats: 4,
  status: 'open',
};

let auth: AuthFakeValue;
let container: HTMLDivElement;
let root: Root;
let path: string;
let returnUrl: string;

function Where() {
  const location = useLocation();
  path = `${location.pathname}${location.search}`;
  return null;
}

// Stands in for every sign-in method: each one keeps only the redirect path, never history state
function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  return createElement(
    'button',
    {
      id: 'sign-in',
      onClick: () => {
        returnUrl = resolveAuthRedirect(location.search, null)!;
        auth.user = { id: 'u1' } as AuthFakeValue['user'];
        navigate(returnUrl, { replace: true });
      },
    },
    'sign in',
  );
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function open(
  entry: string | { pathname: string; search?: string; state?: unknown },
) {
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
            { initialEntries: [entry] },
            createElement(Where),
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/listings/:slug',
                element: createElement(ListingDetailPage),
              }),
              createElement(Route, {
                path: '/listings/:slug/book',
                element: createElement(BookingDatePage),
              }),
              createElement(Route, {
                path: '/login',
                element: createElement(Login),
              }),
              createElement(Route, { path: '*', element: null }),
            ),
          ),
        ),
      ),
    ),
  );
  await flush();
}

const tap = async (selector: string) => {
  const element = container.querySelector<HTMLElement>(selector);
  expect(element, selector).not.toBeNull();
  await act(async () => element!.click());
  await flush();
};

const ENTRY_POINTS = [
  ['the book bar', 'a.gs-btn'],
  ['an upcoming Session link', 'section a'],
] as const;

const STUDIO = '/studios/clay-house';
const ORIGINS = [
  '/profile',
  '/bookings',
  '/host',
  STUDIO,
  `${STUDIO}?from=%2Fbookings`,
];

beforeEach(() => {
  queryClient.clear();
  mocks.fetchListing.mockReset();
  mocks.fetchListing.mockResolvedValue({
    listing: makeWorkshop({
      slug: 'pottery',
      sessions: [session],
      slots: { '2099-01-01': ['10:00'] },
      defaultDate: '2099-01-01',
      defaultTime: '10:00',
    }),
    error: null,
  });
  auth = { authLoading: false, user: null } as unknown as AuthFakeValue;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe.each(ENTRY_POINTS)('Sign-in from %s', (name, link) => {
  async function signInFrom(state: unknown) {
    await open({ pathname: '/listings/pottery', state });
    await tap(link);
    await tap('#sign-in');
  }

  const backFromDateStep = () => tap('header button');
  const backFromListing = () => tap('button[aria-label="Go back"]');

  it.each(ORIGINS)('keeps %s behind the Listing', async (from) => {
    await signInFrom({ from });

    await backFromDateStep();
    // As for a signed-in Guest, a Studio Schedule origin takes the date step straight back to the schedule
    if (from.startsWith(STUDIO)) {
      expect(path).toBe(STUDIO);
      return;
    }
    expect(path).toBe('/listings/pottery');
    await backFromListing();
    expect(path).toBe(from);
  });

  it.each([undefined, { from: '/listings/pottery/book' }, { from: '/admin' }])(
    'falls back to Discover for %j',
    async (state) => {
      await signInFrom(state);
      expect(returnUrl).not.toContain('from=');
      await backFromDateStep();
      await backFromListing();
      expect(path).toBe('/discover');
    },
  );

  it('keeps the chosen Session in the link', async () => {
    await signInFrom({ from: '/profile' });
    const query = new URLSearchParams(returnUrl.split('?')[1]);
    expect(query.get('date')).toBe(
      name === 'the book bar' ? null : '2099-01-01',
    );
    expect(query.get('time')).toBe(name === 'the book bar' ? null : '10:00');
    expect(query.get('from')).toBe('/profile');
  });
});
