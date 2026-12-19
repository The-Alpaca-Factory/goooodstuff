// Joined-test harness for "Seats and Listings stay fresh after an action".
// The provider setup and the "open this Listing" step live here, so a change of data layer
// (#466, #467) touches this file and not the tests. Service fakes are in listingRefreshBackend.ts.
import { createElement, act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
  type NavigateFunction,
} from 'react-router-dom';
import { vi } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../../../src/lib/queryClient';
import { AppStoreProvider } from '../../../src/store/AppStoreContext';
import { ToastProvider } from '../../../src/store/ToastContext';
import { DiscoverPage } from '../../../src/pages/DiscoverPage';
import ListingDetailPage from '../../../src/pages/ListingDetailPage';
import BookingsPage from '../../../src/pages/BookingsPage';
import TicketConfirmationPage from '../../../src/pages/TicketConfirmationPage';
import HostDashboardPage from '../../../src/pages/host/HostDashboardPage';
import HostGuestsPage from '../../../src/pages/host/HostGuestsPage';
import HostListingFormPage from '../../../src/pages/host/HostListingFormPage';
import { AuthFake, type AuthFakeValue } from '../fakes/authFake';
import { resetBackend, studio } from './listingRefreshBackend';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const auth = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  session: null,
  user: { id: 'u1' },
  dbProfile: null,
  dbStudio: studio,
  refreshProfileAndStudio: vi.fn(),
} as unknown as AuthFakeValue;

let navigate: NavigateFunction;

function NavCapture() {
  navigate = useNavigate();
  return null;
}

function Shell({ path, children }: { path: string; children?: ReactNode }) {
  return createElement(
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
            createElement(NavCapture),
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/discover',
                element: createElement(DiscoverPage),
              }),
              createElement(Route, {
                path: '/listings/:slug',
                element: createElement(ListingDetailPage),
              }),
              createElement(Route, {
                path: '/bookings',
                element: createElement(BookingsPage),
              }),
              createElement(Route, {
                path: '/booking/:id/ticket',
                element: createElement(TicketConfirmationPage),
              }),
              createElement(Route, {
                path: '/host',
                element: createElement(HostDashboardPage),
              }),
              createElement(Route, {
                path: '/host/:slug/edit',
                element: createElement(HostListingFormPage),
              }),
              createElement(Route, {
                path: '/host/:slug/guests',
                element: createElement(HostGuestsPage),
              }),
            ),
            children,
          ),
        ),
      ),
    ),
  );
}

// The query library sends its updates through a zero-delay timer, so wait a few after each step
async function settle() {
  await act(async () => {
    for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

export interface App {
  container: HTMLDivElement;
  text(): string;
  go(path: string): Promise<void>;
  click(label: string): Promise<void>;
  clickElement(el: HTMLElement): Promise<void>;
  unmount(): void;
}

let mounted: { root: Root; container: HTMLDivElement } | null = null;

// An unfaked network call fails in jsdom and would turn the connectivity store offline, which disables Host buttons
const realFetch = globalThis.fetch;
function keepOnline() {
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).includes('/api/health')
      ? Promise.resolve(new Response('{}'))
      : realFetch(input, init),
  );
}

export async function startApp(path: string): Promise<App> {
  keepOnline();
  resetBackend();
  queryClient.clear();
  window.localStorage.clear();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted = { root, container };
  await act(async () => root.render(createElement(Shell, { path })));
  await settle();

  const clickElement = async (el: HTMLElement) => {
    await act(async () => el.click());
    await settle();
  };
  return {
    container,
    text: () => container.textContent ?? '',
    go: async (to) => {
      await act(async () => void navigate(to));
      await settle();
    },
    clickElement,
    click: async (label) => {
      const found = Array.from(container.querySelectorAll('button')).find((b) =>
        (b.getAttribute('aria-label') ?? b.textContent ?? '')
          .trim()
          .includes(label),
      );
      if (!found) throw new Error(`No button: ${label}`);
      await clickElement(found);
    },
    unmount: stopApp,
  };
}

export function stopApp() {
  if (!mounted) return;
  const { root, container } = mounted;
  mounted = null;
  act(() => root.unmount());
  container.remove();
}

// The one place that knows how a Listing is read: open its page
export async function openListing(app: App, slug: string) {
  await app.go(`/listings/${slug}`);
}
