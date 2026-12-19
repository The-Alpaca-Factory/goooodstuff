// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import type {
  DbBookingStatus,
  LiveBooking,
} from '../../src/services/bookingsService';
import { makeBooking } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  fetchBookingById: vi.fn(),
  fetchBookingHostContact: vi.fn(),
  showToast: vi.fn(),
  copyText: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/components/NavDrawer', () => ({ NavDrawer: () => null }));
vi.mock('../../src/components/notifications/NotificationBell', () => ({
  NotificationBell: () => null,
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    showToast: mocks.showToast,
    refreshLoadedListings: vi.fn(),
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
  fetchBookingHostContact: mocks.fetchBookingHostContact,
}));
vi.mock('../../src/utils/browserActions', () => ({
  copyTextToClipboard: mocks.copyText,
}));

import TicketConfirmationPage from '../../src/pages/TicketConfirmationPage';

function makeLive(
  dbStatus: DbBookingStatus,
  overrides: Partial<LiveBooking> = {},
): LiveBooking {
  return {
    ...makeBooking({ id: 'b1', totalPrice: 900 }),
    source: 'supabase',
    sessionId: 's1',
    listingId: 'l1',
    studioId: 'st1',
    startsAt: '2099-01-01T03:00:00.000Z',
    endsAt: '2099-01-01T05:00:00.000Z',
    status: dbStatus === 'rejected' ? 'cancelled' : 'upcoming',
    dbStatus,
    dbPaymentMethod: 'promptpay',
    cancellationPolicySnapshot: 'reschedule_48h',
    mapUrl: 'https://maps.app.goo.gl/ari-studio',
    ...overrides,
  };
}

let container: HTMLDivElement;
let root: Root;

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.fetchBookingById.mockReset();
  mocks.fetchBookingHostContact.mockReset();
  mocks.showToast.mockReset();
  mocks.copyText.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mountTicket() {
  const client = createQueryClient();
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          MemoryRouter,
          { initialEntries: ['/booking/b1/ticket'] },
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: '/booking/:id/ticket',
              element: createElement(TicketConfirmationPage),
            }),
          ),
        ),
      ),
    );
  });
  await flush();
}

describe('TicketConfirmationPage Host Contact, Google Maps, and reschedule/non-refundable guidance', () => {
  it('shows Host Contact with 1-tap copy, Open in Google Maps link, and reschedule_48h guidance for non-rejected Bookings', async () => {
    mocks.fetchBookingById.mockResolvedValue({
      booking: makeLive('confirmed', {
        cancellationPolicySnapshot: 'reschedule_48h',
      }),
      error: null,
    });
    mocks.fetchBookingHostContact.mockResolvedValue({
      hostContact: 'LINE @aristudio · IG @aristudio.bkk',
      error: null,
    });

    await mountTicket();

    expect(mocks.fetchBookingHostContact).toHaveBeenCalledWith('b1');
    expect(container.textContent).toContain('Contact Host');
    expect(container.textContent).toContain(
      'LINE @aristudio · IG @aristudio.bkk',
    );
    expect(container.textContent).toContain(
      'No refund · Message your host at least 48 hours before the session to reschedule',
    );
    expect(container.textContent).not.toContain('Cancel Booking');

    const mapLink = container.querySelector(
      'a[href="https://maps.app.goo.gl/ari-studio"]',
    ) as HTMLAnchorElement;
    expect(mapLink).not.toBeNull();
    expect(mapLink.getAttribute('target')).toBe('_blank');
    expect(mapLink.getAttribute('rel')).toBe('noopener noreferrer');

    const copyBtn = container.querySelector(
      'button[aria-label="Copy Host Contact"]',
    ) as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
    });
    await flush();

    expect(mocks.copyText).toHaveBeenCalledWith(
      'LINE @aristudio · IG @aristudio.bkk',
    );
    expect(mocks.showToast).toHaveBeenCalledWith('Host contact copied');
    expect(copyBtn.textContent).toContain('Copied');
  });

  it('shows Non-refundable direct-contact guidance for non_refundable Bookings', async () => {
    mocks.fetchBookingById.mockResolvedValue({
      booking: makeLive('confirmed', {
        cancellationPolicySnapshot: 'non_refundable',
      }),
      error: null,
    });
    mocks.fetchBookingHostContact.mockResolvedValue({
      hostContact: 'LINE @aristudio',
      error: null,
    });

    await mountTicket();

    expect(container.textContent).toContain(
      'Non-refundable · contact your host directly via social media / Host Contact to arrange any cancellation or reschedule',
    );
    expect(container.textContent).not.toContain('Cancel Booking');
  });

  it('never fetches or displays Host Contact on rejected Bookings', async () => {
    mocks.fetchBookingById.mockResolvedValue({
      booking: makeLive('rejected', {
        rejectionReason: 'Amount mismatch',
      }),
      error: null,
    });
    mocks.fetchBookingHostContact.mockResolvedValue({
      hostContact: 'SECRET LINE @aristudio',
      error: null,
    });

    await mountTicket();

    expect(mocks.fetchBookingHostContact).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('Contact Host');
    expect(container.textContent).not.toContain('SECRET LINE');
  });
});
