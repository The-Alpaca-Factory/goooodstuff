// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';
import type {
  DbBookingStatus,
  LiveBooking,
} from '../../src/services/bookingsService';
import { makeBooking } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  user: { id: 'u1' } as { id: string } | null,
  guestCancelBooking: vi.fn(),
  fetchMyBookings: vi.fn(),
  fetchBookingById: vi.fn(),
  uploadTransferSlip: vi.fn(),
  replaceTransferSlip: vi.fn(),
  requestSlipCheck: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/components/NavDrawer', () => ({ NavDrawer: () => null }));
// The bell's unread count would hit the network, and a failed fetch marks the app offline
vi.mock('../../src/components/notifications/NotificationBell', () => ({
  NotificationBell: () => null,
}));
vi.mock('../../src/store/appStore', () => {
  const value = {
    showToast: vi.fn(),
    bookingActions: {
      cancel: async (id: string) => mocks.guestCancelBooking(id),
    },
  };
  return { useAppStore: () => value };
});
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    authLoading: false,
    user: mocks.user,
    getUserId: () => mocks.user?.id ?? null,
  }),
}));
vi.mock('../../src/services/bookingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/bookingsService')>()),
  fetchMyBookings: mocks.fetchMyBookings,
  fetchBookingById: mocks.fetchBookingById,
  fetchBookingHostContact: vi.fn(async () => ({
    hostContact: null,
    error: null,
  })),
  uploadTransferSlip: mocks.uploadTransferSlip,
  replaceTransferSlip: mocks.replaceTransferSlip,
}));
vi.mock('../../src/services/slipCheckService', () => ({
  readSlipRef: async () => null,
  requestSlipCheck: mocks.requestSlipCheck,
}));
vi.mock('../../src/utils/transferSlipImage', () => ({
  compressSlipImage: async () => ({ blob: new Blob(['x']), filename: 's.png' }),
}));

import { useUserQueryCleanup } from '../../src/store/useUserQueryCleanup';
import BookingsPage from '../../src/pages/BookingsPage';
import TicketConfirmationPage from '../../src/pages/TicketConfirmationPage';

const T0 = '2099-01-01T03:00:00.000Z';

function live(
  dbStatus: DbBookingStatus,
  over: Partial<LiveBooking> = {},
): LiveBooking {
  return {
    ...makeBooking({ id: 'b1', totalPrice: 0 }),
    source: 'supabase',
    sessionId: 's1',
    listingId: 'l1',
    studioId: 'st1',
    startsAt: T0,
    endsAt: '2099-01-01T05:00:00.000Z',
    status:
      dbStatus === 'cancelled' || dbStatus === 'cancelled_refund_pending'
        ? 'cancelled'
        : 'upcoming',
    dbStatus,
    dbPaymentMethod: 'promptpay',
    cancellationPolicySnapshot: 'free_24h',
    ...over,
  };
}

const failedCheck = {
  status: 'mismatch' as const,
  reason: null,
  providerRef: null,
  amount: null,
  checkedAt: '2026-01-01T10:00:10Z',
};
const passedCheck = { ...failedCheck, status: 'passed' as const };

const ok = (booking: LiveBooking | null) => ({ booking, error: null });

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

// Query hands its updates to React through a timer, so let a few zero-delay timers pass
async function settle() {
  for (let i = 0; i < 4; i++) await advance(0);
}

function CleanupProbe() {
  useUserQueryCleanup(mocks.user as never);
  return null;
}

async function mount(
  path: string,
  state?: unknown,
  withClient: QueryClient = client,
) {
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: withClient },
        createElement(CleanupProbe),
        createElement(
          MemoryRouter,
          { initialEntries: [{ pathname: path, state }] },
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: '/bookings',
              element: createElement(BookingsPage),
            }),
            createElement(Route, {
              path: '/booking/:id/ticket',
              element: createElement(TicketConfirmationPage),
            }),
          ),
        ),
      ),
    );
  });
  await settle();
}

const text = () => container.textContent ?? '';
const checking = () =>
  container.querySelector('[data-testid="slip-check-checking"]') !== null;

function button(label: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll('button')).find((b) =>
    (b.getAttribute('aria-label') ?? b.textContent ?? '')
      .trim()
      .includes(label),
  );
  if (!found) throw new Error(`No button: ${label}`);
  return found as HTMLButtonElement;
}

async function click(label: string) {
  await act(async () => button(label).click());
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mocks.user = { id: 'u1' };
  client = createQueryClient();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.fetchMyBookings.mockResolvedValue({ bookings: [], error: null });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  vi.useRealTimers();
});

const polls = () => mocks.fetchBookingById.mock.calls.length;

// A raw read error is never shown
const TICKET_LOAD_FAILED = 'We could not load your Ticket.';
const LIST_LOAD_FAILED = "Couldn't load your bookings";

describe('Slip Check polling on the Ticket', () => {
  it('does not poll when no Slip Check was queued', async () => {
    mocks.fetchBookingById.mockResolvedValue(ok(live('pending_verification')));
    await mount('/booking/b1/ticket');
    await advance(10_000);
    expect(polls()).toBe(1);
    expect(checking()).toBe(false);
  });

  it('polls after a queued check and keeps going after a pass until the status changes', async () => {
    mocks.fetchBookingById.mockResolvedValue(
      ok(live('pending_verification', { slipCheck: passedCheck })),
    );
    await mount('/booking/b1/ticket', { slipChecking: true });
    expect(checking()).toBe(true);
    await advance(2500 * 3);
    expect(polls()).toBe(4);
    expect(checking()).toBe(true);

    mocks.fetchBookingById.mockResolvedValue(
      ok(live('confirmed', { slipCheck: passedCheck })),
    );
    await advance(2500);
    expect(polls()).toBe(5);
    await advance(2500 * 4);
    expect(polls()).toBe(5);
    expect(text()).toContain("You're going!");
  });

  it('stops at a failed result', async () => {
    mocks.fetchBookingById.mockResolvedValue(ok(live('pending_verification')));
    await mount('/booking/b1/ticket', { slipChecking: true });
    mocks.fetchBookingById.mockResolvedValue(
      ok(live('pending_verification', { slipCheck: failedCheck })),
    );
    await advance(2500);
    await advance(2500 * 4);
    expect(polls()).toBe(2);
    expect(checking()).toBe(false);
  });

  it('keeps the Ticket and keeps polling after a failed poll', async () => {
    mocks.fetchBookingById.mockResolvedValueOnce(
      ok(live('pending_verification')),
    );
    await mount('/booking/b1/ticket', { slipChecking: true });
    mocks.fetchBookingById.mockResolvedValueOnce({
      booking: null,
      error: 'network down',
    });
    await advance(2500);
    expect(polls()).toBe(2);
    expect(text()).toContain('Wheel Pottery');
    expect(text()).not.toContain('Ticket not found');
    expect(checking()).toBe(true);

    mocks.fetchBookingById.mockResolvedValue(
      ok(live('pending_verification', { slipCheck: failedCheck })),
    );
    await advance(2500);
    await settle();
    expect(polls()).toBe(3);
    await advance(5000);
    expect(polls()).toBe(3);
    expect(checking()).toBe(false);
  });

  it('stops at the timeout, 45 s after checking starts', async () => {
    mocks.fetchBookingById.mockResolvedValue(ok(live('pending_verification')));
    await mount('/booking/b1/ticket', { slipChecking: true });
    await advance(44_000);
    expect(checking()).toBe(true);
    await advance(1000);
    await settle();
    expect(checking()).toBe(false);
    const after = polls();
    await advance(10_000);
    expect(polls()).toBe(after);
  });

  it('does not let a cached Booking end the check before the first read', async () => {
    mocks.fetchMyBookings.mockResolvedValue({ bookings: [], error: null });
    client.setQueryData(
      queryKeys.userBooking('u1', 'b1'),
      live('pending_verification', { slipCheck: failedCheck }),
    );
    await advance(1000);
    let release: (v: unknown) => void = () => undefined;
    mocks.fetchBookingById.mockReturnValueOnce(
      new Promise((r) => (release = r)),
    );
    await mount('/booking/b1/ticket', { slipChecking: true });
    expect(text()).toContain('Wheel Pottery');
    expect(checking()).toBe(true);
    await act(async () => release(ok(live('pending_verification'))));
    await settle();
    expect(checking()).toBe(true);
  });

  it('shows a cached Booking at once while the read runs', async () => {
    client.setQueryData(queryKeys.userBooking('u1', 'b1'), live('confirmed'));
    mocks.fetchBookingById.mockReturnValueOnce(new Promise(() => undefined));
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Wheel Pottery');
    expect(text()).not.toContain('Loading your Ticket');
    expect(polls()).toBe(1);
  });

  it('shows the loading screen with nothing cached, then the error', async () => {
    let fail: (v: unknown) => void = () => undefined;
    mocks.fetchBookingById.mockReturnValueOnce(new Promise((r) => (fail = r)));
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Loading your Ticket');
    await act(async () => fail({ booking: null, error: 'boom' }));
    await settle();
    expect(text()).toContain('Ticket not found');
    expect(text()).toContain(TICKET_LOAD_FAILED);
  });

  it('ignores a poll that answers after a newer read', async () => {
    mocks.fetchBookingById.mockResolvedValueOnce(
      ok(live('pending_verification')),
    );
    await mount('/booking/b1/ticket', { slipChecking: true });
    let late: (v: unknown) => void = () => undefined;
    mocks.fetchBookingById.mockReturnValueOnce(new Promise((r) => (late = r)));
    await advance(2500);
    mocks.guestCancelBooking.mockResolvedValue({
      booking: { status: 'cancelled' },
      error: null,
    });
    mocks.fetchBookingById.mockResolvedValue(ok(live('cancelled')));
    await click('Cancel Booking');
    await click('YES, CANCEL');
    expect(text()).toContain('Cancelled Ticket');
    await act(async () => late(ok(live('pending_verification'))));
    await settle();
    expect(text()).toContain('Cancelled Ticket');
  });
});

describe('Bookings cache', () => {
  it('shows the new Booking Status on My Bookings after a cancel on the Ticket', async () => {
    mocks.fetchMyBookings.mockResolvedValue({
      bookings: [live('confirmed')],
      error: null,
    });
    mocks.fetchBookingById.mockResolvedValue(ok(live('confirmed')));
    await mount('/bookings');
    expect(text()).toContain('Wheel Pottery');
    act(() => root.unmount());
    root = createRoot(container);

    mocks.guestCancelBooking.mockImplementation(async () => {
      mocks.fetchBookingById.mockResolvedValue(ok(live('cancelled')));
      mocks.fetchMyBookings.mockResolvedValue({
        bookings: [live('cancelled')],
        error: null,
      });
      return { booking: { status: 'cancelled' }, error: null };
    });
    await mount('/booking/b1/ticket');
    await click('Cancel Booking');
    await click('YES, CANCEL');
    expect(
      client.getQueryState(queryKeys.userBookings('u1'))?.isInvalidated,
    ).toBe(true);

    act(() => root.unmount());
    root = createRoot(container);
    await mount('/bookings');
    await click('Cancelled');
    expect(text()).toContain('Wheel Pottery');
    expect(text()).not.toContain('Loading your bookings');
  });

  it('shows the cached list at once on a later visit, then the fresh one', async () => {
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [live('confirmed')],
      error: null,
    });
    await mount('/bookings');
    act(() => root.unmount());
    root = createRoot(container);

    let release: (v: unknown) => void = () => undefined;
    mocks.fetchMyBookings.mockReturnValueOnce(
      new Promise((r) => (release = r)),
    );
    await mount('/bookings');
    expect(text()).toContain('Wheel Pottery');
    expect(text()).not.toContain('Loading your bookings');
    await act(async () => release({ bookings: [], error: null }));
    await settle();
    expect(text()).not.toContain('Wheel Pottery');
  });

  it('shows the error with nothing cached, and loads again on retry', async () => {
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [],
      error: 'offline',
    });
    await mount('/bookings');
    expect(text()).toContain(LIST_LOAD_FAILED);
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [live('confirmed')],
      error: null,
    });
    await click('Try again');
    expect(text()).toContain('Wheel Pottery');
  });

  it('never shows User A Bookings to User B', async () => {
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [live('confirmed')],
      error: null,
    });
    await mount('/bookings');
    expect(text()).toContain('Wheel Pottery');
    act(() => root.unmount());
    root = createRoot(container);

    mocks.user = null;
    await mount('/bookings');
    expect(text()).not.toContain('Wheel Pottery');

    mocks.user = { id: 'u2' };
    let release: (v: unknown) => void = () => undefined;
    mocks.fetchMyBookings.mockReturnValueOnce(
      new Promise((r) => (release = r)),
    );
    act(() => root.unmount());
    root = createRoot(container);
    await mount('/bookings');
    expect(text()).not.toContain('Wheel Pottery');
    expect(text()).toContain('Loading your bookings');
    await act(async () => release({ bookings: [], error: null }));
    await settle();
    expect(text()).not.toContain('Wheel Pottery');
  });

  it('follows a User change on a mounted page', async () => {
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [live('confirmed')],
      error: null,
    });
    await mount('/bookings');
    expect(text()).toContain('Wheel Pottery');
    mocks.user = { id: 'u2' };
    mocks.fetchMyBookings.mockReturnValueOnce(new Promise(() => undefined));
    await mount('/bookings');
    expect(text()).not.toContain('Wheel Pottery');
  });
});

const modalOpen = () =>
  container.querySelector('[aria-label="Cancel booking confirmation"]');

function holdNext(mock: ReturnType<typeof vi.fn>) {
  let release: (v: unknown) => void = () => undefined;
  mock.mockReturnValueOnce(new Promise((r) => (release = r)));
  return (v: unknown) => act(async () => release(v));
}

async function remount() {
  act(() => root.unmount());
  root = createRoot(container);
}

describe.each([
  ['My Bookings', '/bookings', 'Cancel Wheel Pottery', 'fetchMyBookings'],
  ['the Ticket', '/booking/b1/ticket', 'Cancel Booking', 'fetchBookingById'],
] as const)('cancel on %s', (_n, path, openLabel, reload) => {
  it('closes the modal at once and sends one cancel while the refresh is held', async () => {
    mocks.fetchMyBookings.mockResolvedValue({
      bookings: [live('confirmed')],
      error: null,
    });
    mocks.fetchBookingById.mockResolvedValue(ok(live('confirmed')));
    mocks.guestCancelBooking.mockResolvedValue({
      booking: { status: 'cancelled' },
      error: null,
    });
    await mount(path);
    holdNext(mocks[reload]);
    await click(openLabel);
    await click('YES, CANCEL');
    expect(modalOpen()).toBeNull();
    expect(mocks.guestCancelBooking).toHaveBeenCalledTimes(1);
  });
});

describe('Bookings cache races', () => {
  it('reads the list again when a read that began before a cancel is still running', async () => {
    mocks.fetchMyBookings.mockResolvedValue({
      bookings: [live('confirmed')],
      error: null,
    });
    const answerOld = holdNext(mocks.fetchMyBookings);
    await mount('/bookings');
    await remount();

    mocks.fetchBookingById.mockResolvedValue(ok(live('confirmed')));
    mocks.guestCancelBooking.mockImplementation(async () => {
      mocks.fetchMyBookings.mockResolvedValue({
        bookings: [live('cancelled')],
        error: null,
      });
      mocks.fetchBookingById.mockResolvedValue(ok(live('cancelled')));
      return { booking: { status: 'cancelled' }, error: null };
    });
    await mount('/booking/b1/ticket');
    await click('Cancel Booking');
    await click('YES, CANCEL');
    await remount();

    const before = mocks.fetchMyBookings.mock.calls.length;
    await mount('/bookings');
    expect(mocks.fetchMyBookings.mock.calls.length).toBe(before + 1);
    await answerOld({ bookings: [live('confirmed')], error: null });
    await settle();
    await click('Cancelled');
    expect(text()).toContain('Wheel Pottery');
  });

  it('does not show an older single Booking over a newer list', async () => {
    mocks.fetchBookingById.mockResolvedValue(ok(live('confirmed')));
    await mount('/booking/b1/ticket');
    expect(text()).toContain("You're going!");
    await remount();
    await advance(1000);

    mocks.fetchMyBookings.mockResolvedValue({
      bookings: [live('cancelled')],
      error: null,
    });
    await mount('/bookings');
    await remount();

    mocks.fetchBookingById.mockReturnValueOnce(new Promise(() => undefined));
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Cancelled Ticket');
    expect(text()).not.toContain("You're going!");
  });
});

describe('Ticket with a cached Booking and a failed read', () => {
  it('shows the error instead of the cached Ticket', async () => {
    client.setQueryData(queryKeys.userBooking('u1', 'b1'), live('confirmed'));
    await advance(1000);
    mocks.fetchBookingById.mockResolvedValue({
      booking: null,
      error: 'boom',
    });
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Ticket not found');
    expect(text()).toContain(TICKET_LOAD_FAILED);
    expect(text()).not.toContain("You're going!");
  });

  it('stops checking, and does not poll, when a cached finished check meets a failed first read', async () => {
    client.setQueryData(
      queryKeys.userBooking('u1', 'b1'),
      live('pending_verification'),
    );
    await advance(1000);
    mocks.fetchBookingById.mockResolvedValue({
      booking: null,
      error: 'boom',
    });
    await mount('/booking/b1/ticket', { slipChecking: true });
    expect(text()).toContain('Ticket not found');
    await advance(50_000);
    expect(polls()).toBe(1);
  });
});

describe('Transfer Slip replacement on the Ticket', () => {
  it('restarts polling, ignores the old failed result and stops at Confirmed', async () => {
    mocks.fetchBookingById.mockResolvedValue(
      ok(live('pending_verification', { slipCheck: failedCheck })),
    );
    await mount('/booking/b1/ticket');
    expect(
      container.querySelector('[data-testid="slip-check-failed"]'),
    ).not.toBeNull();
    const replacedAt = '2026-01-01T10:05:00Z';
    mocks.uploadTransferSlip.mockResolvedValue({ path: 'p.png', error: null });
    mocks.replaceTransferSlip.mockImplementation(async () => {
      mocks.fetchBookingById.mockResolvedValue(
        ok(
          live('pending_verification', {
            slipCheck: failedCheck,
            slipReplaced: true,
            slipReplacedAt: replacedAt,
          }),
        ),
      );
      return { error: null };
    });
    mocks.requestSlipCheck.mockResolvedValue(undefined);

    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    Object.defineProperty(input, 'files', {
      value: [new File(['x'], 's.png', { type: 'image/png' })],
    });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    expect(checking()).toBe(true);

    const before = polls();
    await advance(2500 * 2);
    expect(polls()).toBe(before + 2);
    expect(checking()).toBe(true);

    mocks.fetchBookingById.mockResolvedValue(
      ok(live('confirmed', { slipCheck: passedCheck })),
    );
    await advance(5000);
    await settle();
    expect(text()).toContain("You're going!");
    const after = polls();
    await advance(10_000);
    expect(polls()).toBe(after);
  });
});

describe('A User-wide invalidation', () => {
  it('keeps the Ticket and the polling going when it lands during a Slip Check', async () => {
    mocks.fetchBookingById.mockResolvedValue(ok(live('pending_verification')));
    await mount('/booking/b1/ticket', { slipChecking: true });
    await advance(2500);
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['user', 'u1'] });
    });
    await settle();
    expect(text()).toContain('Wheel Pottery');
    expect(checking()).toBe(true);
    mocks.fetchBookingById.mockResolvedValue(
      ok(live('pending_verification', { slipCheck: failedCheck })),
    );
    await advance(5000);
    await settle();
    expect(checking()).toBe(false);
  });

  it('leaves a cancel in progress to finish and close its modal', async () => {
    mocks.fetchBookingById.mockResolvedValue(ok(live('confirmed')));
    let finish: (v: unknown) => void = () => undefined;
    mocks.guestCancelBooking.mockReturnValue(new Promise((r) => (finish = r)));
    await mount('/booking/b1/ticket');
    await click('Cancel Booking');
    await click('YES, CANCEL');
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['user', 'u1'] });
    });
    expect(modalOpen()).not.toBeNull();
    await act(async () =>
      finish({ booking: { status: 'cancelled' }, error: null }),
    );
    await settle();
    expect(modalOpen()).toBeNull();
  });
});

describe('A list read that is no longer wanted', () => {
  const entriesOf = (id: string) =>
    client.getQueryCache().findAll({ queryKey: ['user', id] });

  it('leaves no entry for the old User after a sign-out', async () => {
    const answer = holdNext(mocks.fetchMyBookings);
    await mount('/bookings');
    client.removeQueries({ queryKey: ['user', 'u1'] });
    mocks.user = null;
    await remount();
    await mount('/bookings');
    await answer({ bookings: [live('confirmed')], error: null });
    await settle();
    expect(entriesOf('u1')).toHaveLength(0);
  });

  it('leaves no entry for the old User after a User change', async () => {
    const answer = holdNext(mocks.fetchMyBookings);
    await mount('/bookings');
    client.removeQueries({ queryKey: ['user', 'u1'] });
    mocks.user = { id: 'u2' };
    await remount();
    await mount('/bookings');
    await answer({ bookings: [live('confirmed')], error: null });
    await settle();
    expect(entriesOf('u1')).toHaveLength(0);
  });

  it('does not bring back the old status on a Ticket after a cancel', async () => {
    const answerOld = holdNext(mocks.fetchMyBookings);
    await mount('/bookings');
    await remount();

    mocks.fetchBookingById.mockResolvedValue(ok(live('confirmed')));
    mocks.guestCancelBooking.mockImplementation(async () => {
      mocks.fetchBookingById.mockResolvedValue(ok(live('cancelled')));
      return { booking: { status: 'cancelled' }, error: null };
    });
    await mount('/booking/b1/ticket');
    await click('Cancel Booking');
    await click('YES, CANCEL');
    expect(text()).toContain('Cancelled Ticket');
    await answerOld({ bookings: [live('confirmed')], error: null });
    await settle();
    expect(text()).toContain('Cancelled Ticket');
    expect(text()).not.toContain("You're going!");
  });

  it('shows a Booking from a loaded list at once on the Ticket', async () => {
    mocks.fetchMyBookings.mockResolvedValue({
      bookings: [live('confirmed')],
      error: null,
    });
    await mount('/bookings');
    await remount();
    mocks.fetchBookingById.mockReturnValueOnce(new Promise(() => undefined));
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Wheel Pottery');
    expect(text()).not.toContain('Loading your Ticket');
  });

  it('keeps the Ticket read of this visit when an older list read answers after it', async () => {
    const answerList = holdNext(mocks.fetchMyBookings);
    await mount('/bookings');
    await remount();
    mocks.fetchBookingById.mockResolvedValue(ok(live('confirmed')));
    await mount('/booking/b1/ticket');
    expect(text()).toContain("You're going!");
    await advance(1000);
    await answerList({
      bookings: [live('pending_verification')],
      error: null,
    });
    await settle();
    await mount('/booking/b1/ticket');
    expect(text()).toContain("You're going!");
    expect(text()).not.toContain('Pending Host Verification');
  });
});

describe('Tab return: a new User object with the same ID', () => {
  const sameUserAgain = () => {
    mocks.user = { id: 'u1' };
  };

  it('shows a changed Booking Status on My Bookings with no loading screen', async () => {
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [live('confirmed')],
      error: null,
    });
    await mount('/bookings');
    expect(text()).toContain('Wheel Pottery');
    mocks.fetchMyBookings.mockResolvedValue({
      bookings: [live('cancelled')],
      error: null,
    });
    sameUserAgain();
    await mount('/bookings');
    expect(text()).not.toContain('Loading your bookings');
    expect(mocks.fetchMyBookings).toHaveBeenCalledTimes(2);
    await click('Cancelled');
    expect(text()).toContain('Wheel Pottery');
  });

  it('shows a changed Booking Status on the Ticket with no loading screen', async () => {
    mocks.fetchBookingById.mockResolvedValueOnce(ok(live('confirmed')));
    await mount('/booking/b1/ticket');
    expect(text()).toContain("You're going!");
    mocks.fetchBookingById.mockResolvedValue(ok(live('cancelled')));
    sameUserAgain();
    await mount('/booking/b1/ticket');
    expect(text()).not.toContain('Loading your Ticket');
    expect(polls()).toBe(2);
    expect(text()).toContain('Cancelled Ticket');
  });
});

describe('A read that runs after a failed one shows loading', () => {
  it('My Bookings: reopen, then tab return', async () => {
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [],
      error: 'offline',
    });
    await mount('/bookings');
    expect(text()).toContain(LIST_LOAD_FAILED);
    await remount();
    const answer = holdNext(mocks.fetchMyBookings);
    await mount('/bookings');
    expect(text()).toContain('Loading your bookings');
    expect(text()).not.toContain(LIST_LOAD_FAILED);
    await answer({ bookings: [live('confirmed')], error: null });
    await settle();
    expect(text()).toContain('Wheel Pottery');
  });

  it('My Bookings: a tab return after a failed refresh', async () => {
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [live('confirmed')],
      error: null,
    });
    await mount('/bookings');
    mocks.fetchMyBookings.mockResolvedValueOnce({
      bookings: [],
      error: 'offline',
    });
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['user', 'u1'] });
    });
    await settle();
    expect(text()).toContain(LIST_LOAD_FAILED);
    const answer = holdNext(mocks.fetchMyBookings);
    mocks.user = { id: 'u1' };
    await mount('/bookings');
    expect(text()).toContain('Loading your bookings');
    await answer({ bookings: [live('confirmed')], error: null });
    await settle();
    expect(text()).toContain('Wheel Pottery');
    expect(text()).not.toContain(LIST_LOAD_FAILED);
  });

  it('Ticket: reopen after a failed first read', async () => {
    mocks.fetchBookingById.mockResolvedValueOnce({
      booking: null,
      error: 'boom',
    });
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Ticket not found');
    await remount();
    const answer = holdNext(mocks.fetchBookingById);
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Loading your Ticket');
    expect(text()).not.toContain('Ticket not found');
    await answer(ok(live('confirmed')));
    await settle();
    expect(text()).toContain("You're going!");
  });

  it('Ticket: reopen with a cached Booking and an old failure', async () => {
    client.setQueryData(queryKeys.userBooking('u1', 'b1'), live('confirmed'));
    await advance(1000);
    mocks.fetchBookingById.mockResolvedValueOnce({
      booking: null,
      error: 'boom',
    });
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Ticket not found');
    await remount();
    const answer = holdNext(mocks.fetchBookingById);
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Loading your Ticket');
    expect(text()).not.toContain('Ticket not found');
    expect(text()).not.toContain("You're going!");
    await answer(ok(live('cancelled')));
    await settle();
    expect(text()).toContain('Cancelled Ticket');
  });

  it('Ticket: a tab return while the error screen shows', async () => {
    mocks.fetchBookingById.mockResolvedValueOnce({
      booking: null,
      error: 'boom',
    });
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Ticket not found');
    const answer = holdNext(mocks.fetchBookingById);
    mocks.user = { id: 'u1' };
    await mount('/booking/b1/ticket');
    expect(text()).toContain('Loading your Ticket');
    await answer(ok(live('confirmed')));
    await settle();
    expect(text()).toContain("You're going!");
  });
});

describe('Back to a Ticket whose last poll failed', () => {
  it('waits for this visit read, then keeps polling until Confirmed', async () => {
    mocks.fetchBookingById.mockResolvedValue(ok(live('pending_verification')));
    mocks.fetchBookingById.mockResolvedValueOnce(
      ok(live('pending_verification')),
    );
    await mount('/booking/b1/ticket', { slipChecking: true });
    mocks.fetchBookingById.mockResolvedValueOnce({
      booking: null,
      error: 'network down',
    });
    await advance(2500);
    await remount();
    await advance(1000);

    const answer = holdNext(mocks.fetchBookingById);
    await mount('/booking/b1/ticket', { slipChecking: true });
    expect(text()).toContain('Loading your Ticket');
    await answer(ok(live('pending_verification')));
    await settle();
    expect(text()).toContain('Wheel Pottery');
    expect(checking()).toBe(true);

    const before = polls();
    await advance(2500);
    expect(polls()).toBe(before + 1);
    mocks.fetchBookingById.mockResolvedValue(
      ok(live('confirmed', { slipCheck: passedCheck })),
    );
    await advance(5000);
    await settle();
    expect(text()).toContain("You're going!");
    const after = polls();
    await advance(10_000);
    expect(polls()).toBe(after);
  });
});
