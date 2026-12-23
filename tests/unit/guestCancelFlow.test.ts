// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../../src/lib/queryClient';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveBooking } from '../../src/services/bookingsService';
import { makeBooking } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  track: vi.fn(),
  guestCancelBooking: vi.fn(),
  fetchMyBookings: vi.fn(),
  fetchBookingById: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/components/NavDrawer', () => ({ NavDrawer: () => null }));
// The bell's unread count would hit the network, and a failed fetch marks the app offline
vi.mock('../../src/components/notifications/NotificationBell', () => ({
  NotificationBell: () => null,
}));
vi.mock('../../src/store/appStore', () => {
  const value = {
    bookings: [],
    profile: { isAuthenticated: false },
    showToast: mocks.showToast,
    getBookingById: () => undefined,
    bookingActions: {
      cancel: async (id: string) => {
        const res = await mocks.guestCancelBooking(id);
        return { booking: res.booking, error: res.error };
      },
    },
  };
  return { useAppStore: () => value };
});
vi.mock('../../src/store/auth', () => {
  const value = {
    authLoading: false,
    user: { id: 'u1' },
  };
  return { useAuthSession: () => value };
});
vi.mock('../../src/services/cancellationService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/cancellationService')>()),
  guestCancelBooking: mocks.guestCancelBooking,
}));
vi.mock('../../src/services/bookingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/bookingsService')>()),
  fetchMyBookings: mocks.fetchMyBookings,
  fetchBookingById: mocks.fetchBookingById,
  fetchBookingHostContact: vi.fn(async () => ({
    hostContact: null,
    error: null,
  })),
}));

import BookingsPage from '../../src/pages/BookingsPage';
import TicketConfirmationPage from '../../src/pages/TicketConfirmationPage';

function liveBooking(): LiveBooking {
  return {
    ...makeBooking({ id: 'b1', totalPrice: 0 }),
    source: 'supabase',
    sessionId: 's1',
    listingId: 'l1',
    studioId: 'st1',
    startsAt: '2099-01-01T03:00:00.000Z',
    endsAt: '2099-01-01T05:00:00.000Z',
    dbStatus: 'confirmed',
    dbPaymentMethod: 'promptpay',
    cancellationPolicySnapshot: 'free_24h',
  };
}

let container: HTMLDivElement;
let root: Root;

// Query hands its updates to React through a timer, so let a few zero-delay timers pass
async function settle() {
  for (let i = 0; i < 4; i++) {
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
  }
}

async function mount(path: string) {
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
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

function button(label: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll('button')).find((b) =>
    (b.getAttribute('aria-label') ?? b.textContent ?? '')
      .trim()
      .includes(label),
  );
  if (!found) throw new Error(`No button: ${label}`);
  return found as HTMLButtonElement;
}

async function click(el: HTMLElement) {
  await act(async () => {
    el.click();
  });
  await settle();
}

function modalOpen() {
  return container.querySelector('[aria-label="Cancel booking confirmation"]');
}

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.fetchMyBookings.mockResolvedValue({
    bookings: [liveBooking()],
    error: null,
  });
  mocks.fetchBookingById.mockResolvedValue({
    booking: liveBooking(),
    error: null,
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe.each([
  ['My Bookings', '/bookings', 'Cancel Wheel Pottery', 'Cancel booking'],
  ['Ticket', '/booking/b1/ticket', 'Cancel Booking', 'Cancel booking'],
])('guest cancel on %s', (_name, path, openLabel) => {
  async function openAndConfirm() {
    await mount(path);
    await click(button(openLabel));
    expect(modalOpen()).not.toBeNull();
    await click(button('YES, CANCEL'));
  }

  it('closes the modal and toasts a released-seats message', async () => {
    mocks.guestCancelBooking.mockResolvedValue({
      booking: { status: 'cancelled' },
      error: null,
    });
    await openAndConfirm();

    expect(mocks.guestCancelBooking).toHaveBeenCalledWith('b1');
    expect(mocks.track).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith(
      'Booking cancelled · Seats released',
    );
    expect(modalOpen()).toBeNull();
  });

  it('toasts the refund message when a refund is pending', async () => {
    mocks.guestCancelBooking.mockResolvedValue({
      booking: { status: 'cancelled_refund_pending' },
      error: null,
    });
    await openAndConfirm();

    expect(mocks.showToast).toHaveBeenCalledWith(
      'Booking cancelled · Host notified to transfer your PromptPay refund',
    );
  });

  it('reloads the booking after a cancel', async () => {
    mocks.guestCancelBooking.mockResolvedValue({
      booking: { status: 'cancelled' },
      error: null,
    });
    await mount(path);
    const reload =
      path === '/bookings' ? mocks.fetchMyBookings : mocks.fetchBookingById;
    const before = reload.mock.calls.length;
    await click(button(openLabel));
    await click(button('YES, CANCEL'));
    expect(reload.mock.calls.length).toBe(before + 1);
  });

  it('shows the server error and keeps the modal open', async () => {
    mocks.guestCancelBooking.mockResolvedValue({
      booking: null,
      error: 'This booking is non-refundable under its cancellation policy',
    });
    await openAndConfirm();

    expect(container.textContent).toContain(
      'This booking is non-refundable under its cancellation policy',
    );
    expect(modalOpen()).not.toBeNull();
    expect(mocks.track).not.toHaveBeenCalled();
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it('shows a generic error when the server returns nothing', async () => {
    mocks.guestCancelBooking.mockResolvedValue({ booking: null, error: null });
    await openAndConfirm();

    expect(container.textContent).toContain('Could not cancel this booking.');
    expect(mocks.track).not.toHaveBeenCalled();
  });
});

describe('guest cancel on My Bookings', () => {
  it('switches to the Cancelled tab after a cancel', async () => {
    mocks.guestCancelBooking.mockResolvedValue({
      booking: { status: 'cancelled' },
      error: null,
    });
    await mount('/bookings');
    await click(button('Cancel Wheel Pottery'));
    await click(button('YES, CANCEL'));

    const selected = container.querySelector(
      '[role="tab"][aria-selected="true"]',
    );
    expect(selected?.textContent).toContain('Cancelled');
  });
});
