// @vitest-environment jsdom
// My Profile and the menu count the same Bookings as the tabs in My Bookings (#696).
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProfileRow } from '../../src/lib/supabase';
import { createQueryClient } from '../../src/lib/queryClient';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { ToastProvider } from '../../src/store/ToastContext';
import ProfilePage from '../../src/pages/ProfilePage';
import { NavDrawer } from '../../src/components/NavDrawer';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { makeBooking } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ fetchMyBookings: vi.fn() }));

vi.mock('../../src/services/bookingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/bookingsService')>()),
  fetchMyBookings: mocks.fetchMyBookings,
}));
vi.mock('../../src/services/notificationsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/notificationsService')>()),
  fetchUnreadNotificationCount: async () => ({ count: 0, error: null }),
}));

const signedIn = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  user: { id: 'u1', email: 'a@example.com' },
  dbProfile: {
    id: 'u1',
    display_name: 'Ann',
    email: 'a@example.com',
  } as unknown as ProfileRow,
  dbStudio: null,
  profileStatus: 'ready',
} as unknown as AuthFakeValue;
const visitor = {
  ...signedIn,
  user: null,
  dbProfile: null,
} as AuthFakeValue;

const bookings = [
  makeBooking({ id: 'b1', status: 'upcoming' }),
  makeBooking({ id: 'b2', status: 'completed' }),
  makeBooking({ id: 'b3', status: 'completed' }),
  makeBooking({ id: 'b4', status: 'cancelled' }),
];
const loaded = { bookings, error: null };

let container: HTMLDivElement;
let root: Root;

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

async function mount(
  element: ReturnType<typeof createElement>,
  auth = signedIn,
) {
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthFake,
          { value: auth },
          createElement(
            ToastProvider,
            null,
            createElement(
              QueryClientProvider,
              { client: createQueryClient() },
              createElement(AppStoreProvider, null, element),
            ),
          ),
        ),
      ),
    ),
  );
  await flush();
}

const profile = createElement(ProfilePage);
const menu = (open: boolean) =>
  createElement(NavDrawer, { open, onClose: () => {} });
const stat = (label: string) =>
  [...container.querySelectorAll('p')].find((p) => p.textContent === label)
    ?.previousElementSibling?.textContent;
const menuRow = () =>
  container.querySelector('a[href="/bookings"]')?.textContent;

beforeEach(() => {
  window.localStorage.clear();
  mocks.fetchMyBookings.mockReset().mockResolvedValue(loaded);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Booking counts on My Profile', () => {
  it('match the tabs in My Bookings', async () => {
    await mount(profile);
    expect(stat('Upcoming')).toBe('1');
    expect(stat('Completed')).toBe('2');
  });

  it.each([
    ['loading', () => new Promise(() => {})],
    ['failed', async () => ({ bookings: [], error: 'down' })],
  ])('show a placeholder, not 0, when %s', async (_, read) => {
    mocks.fetchMyBookings.mockImplementation(read);
    await mount(profile);
    expect(stat('Upcoming')).toBe('–');
    expect(stat('Completed')).toBe('–');
  });

  it('start no request for a Visitor', async () => {
    await mount(profile, visitor);
    expect(stat('Upcoming')).toBe('0');
    expect(mocks.fetchMyBookings).not.toHaveBeenCalled();
  });
});

describe('Booking count in the menu', () => {
  it('matches the Upcoming tab', async () => {
    await mount(menu(true));
    expect(menuRow()).toBe('My Bookings1');
  });

  it.each([
    ['loading', () => new Promise(() => {})],
    ['failed', async () => ({ bookings: [], error: 'down' })],
  ])('shows no count when %s', async (_, read) => {
    mocks.fetchMyBookings.mockImplementation(read);
    await mount(menu(true));
    expect(menuRow()).toBe('My Bookings');
  });

  it('starts no request while closed', async () => {
    await mount(menu(false));
    expect(mocks.fetchMyBookings).not.toHaveBeenCalled();
  });

  it('starts no request for a Visitor', async () => {
    await mount(menu(true), visitor);
    expect(menuRow()).toBe('My Bookings');
    expect(mocks.fetchMyBookings).not.toHaveBeenCalled();
  });
});
