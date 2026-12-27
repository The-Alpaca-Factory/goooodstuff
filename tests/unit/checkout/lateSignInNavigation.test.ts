// @vitest-environment jsdom
import '../../../src/i18n/i18n';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  BrowserRouter,
  Route,
  Routes,
  useNavigate,
  type NavigateFunction,
} from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../../src/lib/queryClient';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  auth: { authLoading: false, user: { id: 'u1' } },
  account: { dbProfile: null },
  store: {
    profile: { name: '', contact: '' },
    bookingActions: {},
    updateProfile: () => {},
    showToast: () => {},
  },
}));
vi.mock('../../../src/store/auth', () => ({
  useAuthSession: () => mocks.auth,
  useAccount: () => mocks.account,
}));
vi.mock('../../../src/store/appStore', () => ({
  useAppStore: () => mocks.store,
}));
vi.mock('../../../src/components/booking/useLiveListing', () => ({
  useLiveListing: () => ({ fetchingListing: true }),
}));
vi.mock('../../../src/services/analytics', () => ({ track: vi.fn() }));

import { getGuestDetails } from '../../../shared/utils/navigation';
import BookingPayPage from '../../../src/pages/BookingPayPage';
import BookingReviewPage from '../../../src/pages/BookingReviewPage';

const GUEST = { name: 'Nok', contact: '089-555-0142', note: 'Vegetarian' };

let container: HTMLDivElement;
let root: Root;
let navigate: NavigateFunction;

function CaptureNavigate() {
  navigate = useNavigate();
  return null;
}

beforeEach(() => {
  localStorage.clear();
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe.each([
  ['review', BookingReviewPage],
  ['pay', BookingPayPage],
])('a second sign-in navigation on %s (#677)', (step, Page) => {
  it('does not leave handoff in the URL, and keeps the details', async () => {
    const path = `/listings/pottery/${step}`;
    const clean = `${path}?sessionId=s1`;
    const withCode = `${clean}&handoff=abc`;
    localStorage.setItem(
      'goooodstuff_guest_handoff_v2',
      JSON.stringify({
        path,
        nonce: 'abc',
        savedAt: Date.now(),
        guest: GUEST,
      }),
    );
    window.history.replaceState(null, '', '/login');

    // Login navigates twice; the second one lands after the page drops the code and before React renders that
    const replaceState = window.history.replaceState.bind(window.history);
    const urls: string[] = [];
    vi.spyOn(window.history, 'replaceState').mockImplementation(
      (data, unused, url) => {
        replaceState(data, unused, url);
        // The router's first call only stamps its index, with no URL
        if (url === undefined) return;
        urls.push(String(url));
        if (urls.length === 2) navigate(withCode, { replace: true });
      },
    );

    await act(async () =>
      root.render(
        createElement(
          QueryClientProvider,
          { client: createQueryClient() },
          createElement(
            BrowserRouter,
            null,
            createElement(CaptureNavigate),
            createElement(
              Routes,
              null,
              createElement(Route, {
                path: '/login',
                element: null,
              }),
              createElement(Route, {
                path: `/listings/:slug/${step}`,
                element: createElement(Page),
              }),
            ),
          ),
        ),
      ),
    );
    await act(async () => navigate(withCode, { replace: true }));

    // Proves the order happened: the code, the clean URL, then the code again
    expect(urls.slice(0, 3)).toEqual([withCode, clean, withCode]);
    expect(window.location.pathname + window.location.search).toBe(clean);
    expect(getGuestDetails(window.history.state.usr)).toEqual({
      ...GUEST,
      ownerId: 'u1',
    });
  });
});
