// @vitest-environment jsdom
// What one User opened or typed must not stay on screen for the next User (#787).
import { createElement, act, useContext, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { AppStoreProvider } from '../../src/store/AppStoreContext';
import { ToastProvider } from '../../src/store/ToastContext';
import { ToastMessageContext } from '../../src/store/toast';
import { STORAGE_KEY } from '../../src/store/persistedState';
import type { BookingActions } from '../../src/services/bookingActions';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { makeBooking, makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  userId: null as string | null,
  cancel: vi.fn(),
  deleteListing: vi.fn(),
  approveStudio: vi.fn(),
  rejectStudio: vi.fn(),
}));

vi.mock('../../src/pwa/useInstall', () => ({
  useInstall: () => ({ offer: null }),
}));
vi.mock('../../src/components/notifications/NotificationBell', () => ({
  NotificationBell: () => null,
}));
vi.mock('../../src/hooks/useNotifications', () => ({
  useUnreadNotificationCount: () => ({ data: 0 }),
}));
vi.mock('../../src/services/bookingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/bookingsService')>()),
  fetchMyBookings: async () => ({
    bookings:
      mocks.userId === 'a'
        ? [
            {
              ...makeBooking({ id: 'b1', totalPrice: 0 }),
              source: 'supabase',
              startsAt: '2099-01-01T03:00:00.000Z',
              endsAt: '2099-01-01T05:00:00.000Z',
              dbStatus: 'confirmed',
              cancellationPolicySnapshot: 'free_24h',
            },
          ]
        : [],
    error: null,
  }),
  fetchBookingCounts: async () => ({ counts: null, error: null }),
}));
vi.mock('../../src/services/hostListingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/hostListingsService')>()),
  fetchMyStudioListings: async () => ({
    studio: {
      id: `studio-${mocks.userId}`,
      name: 'Studio',
      verification_status: 'approved',
    },
    listings:
      mocks.userId === 'a'
        ? [makeWorkshop({ id: 'l1', title: 'Listing of A', status: 'paused' })]
        : [],
    error: null,
  }),
  deleteListing: mocks.deleteListing,
}));
vi.mock('../../src/services/hostGuestsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/hostGuestsService')>()),
  fetchHostStudioBookingSummaries: async () => ({
    summariesByListingId: {},
    error: null,
  }),
}));
vi.mock('../../src/services/studioService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/studioService')>()),
  listStudioApplications: async () => ({
    applications: [
      {
        id: 's1',
        name: 'Lotus',
        verification_status: 'pending',
        owner: { id: 'o', display_name: 'Owner', email: 'o@example.com' },
        bio: 'Bio',
        primary_neighborhood: 'Ari',
        draftListingCount: 0,
        teaching_categories: [],
        custom_categories: [],
        created_at: '2026-12-01T00:00:00Z',
      },
    ],
    error: null,
  }),
  approveStudio: mocks.approveStudio,
  rejectStudio: mocks.rejectStudio,
}));

import BookingsPage from '../../src/pages/BookingsPage';
import HostDashboardPage from '../../src/pages/host/HostDashboardPage';
import AdminVerificationPage from '../../src/pages/AdminVerificationPage';
import ProfilePage from '../../src/pages/ProfilePage';
import { NavDrawer } from '../../src/components/NavDrawer';

const SUPABASE_URL = 'http://127.0.0.1:54321';
const SESSION_KEY = 'sb-127-auth-token';

function auth(userId: string | null, patch: Record<string, unknown> = {}) {
  mocks.userId = userId;
  return {
    authLoading: false,
    forcedSignOutCount: 0,
    offlineUserId: null,
    session: null,
    user: userId ? { id: userId, email: `${userId}@example.com` } : null,
    getUserId: () => mocks.userId,
    dbProfile: userId ? { id: userId, is_admin: true, display_name: '' } : null,
    dbStudio: null,
    profileStatus: 'ready',
    saveProfileToDb: vi.fn(),
    refreshProfileAndStudio: vi.fn(),
    retryProfile: vi.fn(),
    signOutAuth: vi.fn(),
    ...patch,
  } as unknown as AuthFakeValue;
}

function saveSession(userId: string) {
  window.localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ user: { id: userId } }),
  );
}

let container: HTMLDivElement;
let root: Root;
let queryClient: ReturnType<typeof createQueryClient>;
let page: ComponentType;
let toast: string | null;
let path: string;

function Probe() {
  toast = useContext(ToastMessageContext);
  path = useLocation().pathname;
  return null;
}

const bookingActions = {
  cancel: mocks.cancel,
} as unknown as BookingActions;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

async function render(value: AuthFakeValue) {
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthFake,
          { value },
          createElement(
            ToastProvider,
            null,
            createElement(
              QueryClientProvider,
              { client: queryClient },
              createElement(AppStoreProvider, {
                bookingActions,
                children: createElement(page),
              }),
              createElement(Probe),
            ),
          ),
        ),
      ),
    ),
  );
  await settle();
}

const find = <T extends Element>(selector: string) =>
  document.body.querySelector<T>(selector);
const text = () => document.body.textContent ?? '';

function button(label: string): HTMLButtonElement {
  const found = [...document.body.querySelectorAll('button')].find((b) =>
    (b.getAttribute('aria-label') ?? b.textContent ?? '')
      .trim()
      .includes(label),
  );
  if (!found) throw new Error(`No button: ${label}`);
  return found;
}

// The status tabs also contain "Approve" and "Reject"
const exactButton = (label: string) =>
  [...document.body.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label,
  )!;

async function click(el: HTMLElement) {
  await act(async () => el.click());
  await settle();
}

async function type(el: HTMLTextAreaElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    'value',
  )!.set!;
  await act(async () => {
    set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

async function answer<T>(held: ReturnType<typeof deferred<T>>, value: T) {
  await act(async () => held.resolve(value));
  await settle();
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('VITE_SUPABASE_URL', SUPABASE_URL);
  window.localStorage.clear();
  queryClient = createQueryClient();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  toast = null;
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllEnvs();
});

const CHANGES: Array<[string, string | null]> = [
  ['another User signs in', 'b'],
  ['the User signs out', null],
];

describe('My Bookings', () => {
  const dialog = () => find('[aria-label="Cancel booking confirmation"]');

  async function openDialog() {
    page = BookingsPage;
    await render(auth('a'));
    await click(button('Cancel Wheel Pottery'));
    expect(dialog()).not.toBeNull();
  }

  it.each(CHANGES)('closes the cancel dialog when %s', async (_name, next) => {
    await openDialog();
    await render(auth(next));
    expect(dialog()).toBeNull();
  });

  it('keeps the dialog through a token refresh and a slow session', async () => {
    saveSession('a');
    await openDialog();
    await render(auth('a'));
    await render(
      auth(null, { offlineUserId: 'a', getUserId: () => null as null }),
    );
    expect(dialog()).not.toBeNull();
  });

  it.each([
    ['a success', { booking: { status: 'cancelled' }, error: null }],
    ['an error', { booking: null, error: 'Nope' }],
  ])('shows the next User nothing of %s that arrives late', async (_n, res) => {
    const held = deferred<unknown>();
    mocks.cancel.mockReturnValue(held.promise);
    await openDialog();
    await click(button('YES, CANCEL'));
    await render(auth('b'));
    await answer(held, res);
    expect(toast).toBeNull();
    expect(dialog()).toBeNull();
  });
});

describe('Host dashboard', () => {
  const dialog = () => find('[role="dialog"]');

  async function openDialog() {
    page = HostDashboardPage;
    await render(auth('a'));
    await click(button('More options'));
    await click(button('Delete Listing of A'));
    expect(dialog()?.textContent).toContain('Listing of A');
  }

  it.each(CHANGES)('closes the delete dialog when %s', async (_name, next) => {
    await openDialog();
    await render(auth(next));
    expect(dialog()).toBeNull();
    expect(text()).not.toContain('Listing of A');
  });

  it.each([
    ['a success', { error: null }],
    ['an error', { error: 'Delete failed for A' }],
  ])('shows the next User nothing of %s that arrives late', async (_n, res) => {
    const held = deferred<unknown>();
    mocks.deleteListing.mockReturnValue(held.promise);
    await openDialog();
    const confirm = [...dialog()!.querySelectorAll('button')].find((b) =>
      /delete/i.test(b.textContent ?? ''),
    )!;
    await click(confirm);
    expect(mocks.deleteListing).toHaveBeenCalled();
    await render(auth('b'));
    await answer(held, res);
    expect(toast).toBeNull();
    expect(find('[role="alert"]')).toBeNull();
    expect(path).toBe('/');
  });
});

describe('Admin verification', () => {
  const draft = () => find<HTMLTextAreaElement>('textarea');

  async function openReject() {
    page = AdminVerificationPage;
    await render(auth('a'));
    await click(exactButton('Reject'));
    await type(draft()!, 'draft of admin A');
  }

  it.each(CHANGES)('drops the rejection note when %s', async (_name, next) => {
    await openReject();
    await render(auth(next));
    expect(draft()).toBeNull();
    expect(text()).not.toContain('draft of admin A');
  });

  it('keeps the note for the same User', async () => {
    await openReject();
    await render(auth('a'));
    expect(draft()?.value).toBe('draft of admin A');
  });

  it.each([
    ['a success', { studio: { id: 's1', name: 'Lotus' }, error: null }],
    ['an error', { studio: null, error: 'Nope' }],
  ])('shows the next User nothing of %s that arrives late', async (_n, res) => {
    const held = deferred<unknown>();
    mocks.approveStudio.mockReturnValue(held.promise);
    page = AdminVerificationPage;
    await render(auth('a'));
    await click(exactButton('Approve'));
    expect(mocks.approveStudio).toHaveBeenCalled();
    await render(auth('b'));
    await answer(held, { ...res, notification: { error: null } });
    expect(toast).toBeNull();
  });
});

describe('feedback sheet', () => {
  const message = () => find<HTMLTextAreaElement>('#feedback-message');
  const Menu = () =>
    createElement(NavDrawer, { open: true, onClose: () => {} });

  async function write(userId: string | null) {
    page = Menu;
    await render(auth(userId));
    await click(button('Something to tell us?'));
    await type(message()!, 'private words');
  }

  it.each(CHANGES)('closes and drops the text when %s', async (_n, next) => {
    await write('a');
    await render(auth(next));
    expect(message()).toBeNull();
    await click(button('Something to tell us?'));
    expect(message()?.value).toBe('');
  });

  it('keeps the text of a visitor who signs in', async () => {
    await write(null);
    await render(auth('b'));
    expect(message()?.value).toBe('private words');
  });

  it('keeps the text while the saved session cannot be refreshed', async () => {
    saveSession('a');
    await write('a');
    await render(auth(null, { offlineUserId: 'a' }));
    await render(auth('a'));
    expect(message()?.value).toBe('private words');
  });

  it('keeps the text when a saved session that never loaded turns out dead', async () => {
    saveSession('a');
    await write(null);
    window.localStorage.removeItem(SESSION_KEY);
    await render(auth(null));
    expect(message()?.value).toBe('private words');
  });
});

describe('Profile before the saved session is known', () => {
  const reading = (patch: Record<string, unknown> = {}) =>
    auth(null, { authLoading: true, ...patch });

  async function mountStoredProfileOfA() {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        savedSlugs: [],
        profile: { id: 'a', name: 'Stored Name of A', email: 'a@example.com' },
      }),
    );
    page = ProfilePage;
    await render(reading());
  }

  it('hides the stored profile when the saved session is another User', async () => {
    saveSession('b');
    await mountStoredProfileOfA();
    expect(text()).not.toContain('Stored Name of A');
    expect(find('form')).toBeNull();
  });

  it('hides the stored profile when no session is saved', async () => {
    await mountStoredProfileOfA();
    expect(text()).not.toContain('Stored Name of A');
  });

  it('shows the stored profile of the User of the saved session', async () => {
    saveSession('a');
    await mountStoredProfileOfA();
    expect(text()).toContain('Stored Name of A');
  });
});
