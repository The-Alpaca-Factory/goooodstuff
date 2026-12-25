// @vitest-environment jsdom
import { createElement, act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import {
  mapDbBookingToLiveBooking,
  type DbBookingRow,
  type LiveBooking,
} from '../../src/services/bookingsService';
import { makeBooking } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({ fetchBookingById: vi.fn() }));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/components/NavDrawer', () => ({ NavDrawer: () => null }));
vi.mock('../../src/components/notifications/NotificationBell', () => ({
  NotificationBell: () => null,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    showToast: vi.fn(),
    bookingActions: { cancel: vi.fn() },
  }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    authLoading: false,
    user: { id: 'u1' },
    offlineUserId: null,
  }),
}));
vi.mock('../../src/services/bookingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/bookingsService')>()),
  fetchBookingById: mocks.fetchBookingById,
  fetchBookingHostContact: vi.fn(async () => ({
    hostContact: null,
    error: null,
  })),
}));

import TicketConfirmationPage from '../../src/pages/TicketConfirmationPage';
import { BookingListCard } from '../../src/components/booking/BookingListCard';

function checkedIn(sessionStatus?: LiveBooking['sessionStatus']): LiveBooking {
  return {
    ...makeBooking({ id: 'b1', status: 'completed', checkedIn: true }),
    source: 'supabase',
    sessionId: 's1',
    listingId: 'l1',
    studioId: 'st1',
    startsAt: '2020-01-01T03:00:00.000Z',
    endsAt: '2020-01-01T05:00:00.000Z',
    dbStatus: 'checked_in',
    dbPaymentMethod: 'promptpay',
    cancellationPolicySnapshot: 'reschedule_48h',
    ...(sessionStatus ? { sessionStatus } : {}),
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.fetchBookingById.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(element: ReactElement, path: string) {
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: createQueryClient() },
        createElement(MemoryRouter, { initialEntries: [path] }, element),
      ),
    );
  });
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

const screens = {
  'My Bookings': (booking: LiveBooking) =>
    render(
      createElement(BookingListCard, { booking, onRequestCancel: vi.fn() }),
      '/bookings',
    ),
  'the Ticket': (booking: LiveBooking) => {
    mocks.fetchBookingById.mockResolvedValue({ booking, error: null });
    return render(
      createElement(
        Routes,
        null,
        createElement(Route, {
          path: '/booking/:id/ticket',
          element: createElement(TicketConfirmationPage),
        }),
      ),
      '/booking/b1/ticket',
    );
  },
};

const reviewLink = () =>
  [...container.querySelectorAll('a')].find((a) =>
    /leave a review/i.test(a.textContent ?? ''),
  );

describe.each(Object.entries(screens))('Leave a Review on %s', (_, mount) => {
  it('is not offered when the Session was cancelled', async () => {
    await mount(checkedIn('cancelled'));

    expect(container.textContent).toContain('Wheel Pottery');
    expect(reviewLink()).toBeUndefined();
  });

  it.each(['open', 'full', undefined] as const)(
    'is offered when the Session status is %s',
    async (status) => {
      await mount(checkedIn(status));

      expect(reviewLink()?.getAttribute('href')).toBe('/listings/pottery-ari');
    },
  );
});

describe('Booking Session status', () => {
  const row = {
    status: 'checked_in',
    created_at: '2026-12-01T00:00:00Z',
  } as DbBookingRow;

  it('comes from the joined Session', () => {
    const mapped = mapDbBookingToLiveBooking({
      ...row,
      session: { status: 'cancelled' } as DbBookingRow['session'],
    });

    expect(mapped.sessionStatus).toBe('cancelled');
  });

  it('is left out when the Session is not loaded', () => {
    expect('sessionStatus' in mapDbBookingToLiveBooking(row)).toBe(false);
  });
});
