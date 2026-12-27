// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import type { Listing, Session } from '../../shared/types';
import { makeBooking, makeWorkshop } from './fixtures';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  user: { id: 'u1' } as { id: string } | null,
  listing: null as Listing | null,
  createFree: vi.fn(),
  createPaid: vi.fn(),
  addWalkIn: vi.fn(),
  findExisting: vi.fn(),
  showToast: vi.fn(),
  track: vi.fn(),
}));

vi.mock('../../src/services/analytics', () => ({ track: mocks.track }));
vi.mock('../../src/components/NavDrawer', () => ({ NavDrawer: () => null }));
vi.mock('../../src/components/notifications/NotificationBell', () => ({
  NotificationBell: () => null,
}));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: vi.fn(),
  listingQueryOptions: (slug: string) => ({
    queryKey: ['listings', 'detail', slug],
    queryFn: async () => ({ listing: mocks.listing, error: null }),
  }),
  listingReviewsQueryOptions: (slug: string) => ({
    queryKey: ['listings', 'reviews', slug],
    queryFn: async () => ({ reviews: [], error: null }),
  }),
}));
vi.mock('../../src/services/listingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingsService')>()),
  fetchPublishedListingBySlug: async () => ({
    listing: mocks.listing,
    error: null,
  }),
}));
vi.mock('../../src/services/paymentQrService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/paymentQrService')>()),
  fetchPayerQr: async () => ({ qr: mocks.listing?.promptPayQr, error: null }),
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    authLoading: false,
    user: mocks.user,
    getUserId: () => mocks.user?.id ?? null,
  }),
  useAccount: () => ({
    dbProfile: {
      id: 'u1',
      display_name: 'Mint',
      contact_phone_or_line: '089-111-2222',
    },
    refreshProfileAndStudio: vi.fn(),
  }),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    profile: { name: 'Mint', contact: '089-111-2222', isAuthenticated: true },
    bookingActions: {
      createFree: mocks.createFree,
      createPaid: mocks.createPaid,
      addWalkIn: mocks.addWalkIn,
      findExisting: mocks.findExisting,
    },
    updateProfile: vi.fn(),
    showToast: mocks.showToast,
  }),
}));
vi.mock('../../src/services/slipCheckService', () => ({
  isSlipCheckEnabled: async () => false,
  readSlipRef: async () => null,
  runSlipGate: async () => ({ ok: true, transRef: null }),
  requestSlipCheck: async () => false,
  SLIP_GATE_MAX_TRIES: 2,
}));
vi.mock('../../src/utils/transferSlipImage', () => ({
  compressSlipImage: async () => ({
    blob: new Blob(['slip'], { type: 'image/png' }),
    filename: 'slip.png',
    previewUrl: 'data:image/png;base64,AA==',
    sizeBytes: 4,
  }),
}));

import BookingDatePage from '../../src/pages/BookingDatePage';
import BookingReviewPage from '../../src/pages/BookingReviewPage';
import BookingPayPage from '../../src/pages/BookingPayPage';
import { TicketCard } from '../../src/components/booking/TicketCard';
import { GuestRowCard } from '../../src/components/host/GuestRowCard';
import { AddWalkInModal } from '../../src/components/host/AddWalkInModal';

const session = (remainingSeats: number): Session => ({
  id: 's1',
  listingId: 'l1',
  startsAt: '2099-01-01T03:00:00.000Z',
  endsAt: '2099-01-01T05:00:00.000Z',
  dateIso: '2099-01-01',
  startTime: '10:00',
  endTime: '12:00',
  capacity: 6,
  bookedSeats: 6 - remainingSeats,
  remainingSeats,
  status: 'open',
});

function packagedListing(remainingSeats = 4): Listing {
  return makeWorkshop({
    id: 'l1',
    slug: 'perfume-lab',
    title: 'Perfume Lab',
    price: 1290,
    maxGroupSize: 6,
    cancellationPolicyCode: 'non_refundable',
    promptPayQr: {
      qrImageUrl: 'https://img.test/qr.png',
      accountName: 'Ari Studio',
      promptPayId: '089-999-8888',
    },
    pricingOptions: [
      { id: 'opt-30', name: '30 ml Perfume', price: 1290, seatsPerUnit: 1 },
      { id: 'opt-buddy', name: 'Buddy Pack', price: 2400, seatsPerUnit: 2 },
    ],
    sessions: [session(remainingSeats)],
    slots: { '2099-01-01': ['10:00'] },
    defaultDate: '2099-01-01',
    defaultTime: '10:00',
  });
}

let container: HTMLDivElement;
let root: Root;
let lastLocation = '';

function LocationSpy() {
  const loc = useLocation();
  lastLocation = `${loc.pathname}${loc.search}`;
  return null;
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  lastLocation = '';
  mocks.listing = packagedListing(4);
  mocks.createFree.mockReset();
  mocks.createPaid.mockReset();
  mocks.addWalkIn.mockReset();
  mocks.findExisting.mockReset();
  mocks.showToast.mockReset();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mountRoute(initialPath: string) {
  const client = createQueryClient();
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(
          MemoryRouter,
          { initialEntries: [initialPath] },
          createElement(LocationSpy),
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: '/listings/:slug/book',
              element: createElement(BookingDatePage),
            }),
            createElement(Route, {
              path: '/listings/:slug/review',
              element: createElement(BookingReviewPage),
            }),
            createElement(Route, {
              path: '/listings/:slug/pay',
              element: createElement(BookingPayPage),
            }),
            createElement(Route, {
              path: '/booking/:id/ticket',
              element: createElement('div', null, 'Ticket View'),
            }),
          ),
        ),
      ),
    );
  });
  await flush();
}

describe('Package Options checkout flow', () => {
  it('mixes multiple Package Options on BookingDatePage, locks combined seats, and passes selectedOptions to Review & Pay', async () => {
    await mountRoute('/listings/perfume-lab/book');
    expect(container.textContent).toContain('30 ml Perfume');
    expect(container.textContent).toContain('Buddy Pack');
    expect(container.textContent).toContain('2 seats');
    expect(container.textContent).toContain('1 / 4 seats left');

    // Add 1 Buddy Pack (2 seats) -> total 3 / 4 seats left
    const addBuddy = container.querySelector(
      'button[aria-label="Increase Buddy Pack"]',
    ) as HTMLButtonElement;
    await act(async () => {
      addBuddy.click();
    });
    expect(container.textContent).toContain('3 / 4 seats left');
    // Total: 1290 + 2400 = ฿3,690
    expect(container.textContent).toContain('฿3,690');
    // Adding another Buddy Pack (+2 seats = 5) exceeds 4 remaining seats, so its + button is disabled
    expect(addBuddy.disabled).toBe(true);

    const continueBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('CONTINUE'),
    ) as HTMLButtonElement;
    await act(async () => {
      continueBtn.click();
    });
    await flush();

    expect(lastLocation).toContain('/listings/perfume-lab/review');
    expect(lastLocation).toContain('adults=3');
    expect(lastLocation).toContain('options=');
    expect(container.textContent).toContain('30 ml Perfume × 1');
    expect(container.textContent).toContain('Buddy Pack × 1');
    expect(container.textContent).toContain('฿3,690');
    expect(container.textContent).toContain(
      'Non-refundable · contact your host directly via social media / Host Contact to arrange any cancellation or reschedule',
    );

    const proceedBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('PROCEED TO PAYMENT'),
    ) as HTMLButtonElement;
    await act(async () => {
      proceedBtn.click();
    });
    await flush();

    expect(lastLocation).toContain('/listings/perfume-lab/pay');
    expect(container.textContent).toContain('฿3,690');
    expect(container.textContent).toContain(
      '1 × 30 ml Perfume, 1 × Buddy Pack',
    );

    // Upload transfer slip and submit paid booking
    mocks.createPaid.mockResolvedValue({
      booking: { id: 'b-paid-1', status: 'pending_verification' },
      error: null,
      failedAt: null,
      slipCheckQueued: false,
    });
    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const file = new File(['slip'], 'slip.png', { type: 'image/png' });
    Object.defineProperty(fileInput, 'files', {
      value: [file],
      configurable: true,
    });
    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await flush();

    const submitBtn = container.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    await act(async () => {
      submitBtn.click();
    });
    await flush();

    expect(mocks.createPaid).toHaveBeenCalledTimes(1);
    expect(mocks.createPaid).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 's1',
        adults: 3,
        youths: 0,
        selectedOptions: [
          { id: 'opt-30', quantity: 1 },
          { id: 'opt-buddy', quantity: 1 },
        ],
      }),
    );
  });

  it('routes a ฿0 package selection on Review directly to createFree with selectedOptions', async () => {
    mocks.listing = makeWorkshop({
      id: 'l2',
      slug: 'free-package-lab',
      title: 'Free & Paid Lab',
      price: 0,
      pricingOptions: [
        { id: 'free-obs', name: 'Free Observer', price: 0, seatsPerUnit: 1 },
        { id: 'paid-kit', name: 'Full Kit', price: 500, seatsPerUnit: 1 },
      ],
      sessions: [session(4)],
      slots: { '2099-01-01': ['10:00'] },
      defaultDate: '2099-01-01',
      defaultTime: '10:00',
    });
    mocks.createFree.mockResolvedValue({
      booking: { id: 'b-free-1', status: 'confirmed' },
      error: null,
    });

    await mountRoute(
      `/listings/free-package-lab/review?date=2099-01-01&time=10:00&sessionId=s1&options=${encodeURIComponent(JSON.stringify([{ id: 'free-obs', quantity: 2 }]))}`,
    );

    const confirmBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('CONFIRM FREE BOOKING'),
    ) as HTMLButtonElement;
    expect(confirmBtn).toBeDefined();

    await act(async () => {
      confirmBtn.click();
    });
    await flush();

    expect(mocks.createFree).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 's1',
        adults: 2,
        youths: 0,
        selectedOptions: [{ id: 'free-obs', quantity: 2 }],
      }),
    );
  });
});

describe('TicketCard, GuestRowCard, and AddWalkInModal package option breakdown', () => {
  it('displays selectedOptions breakdown and seat count on TicketCard and GuestRowCard', async () => {
    const booking = makeBooking({
      adults: 3,
      youths: 0,
      totalPrice: 3690,
      selectedOptions: [
        {
          id: 'opt-30',
          name: '30 ml Perfume',
          unitPrice: 1290,
          seatsPerUnit: 1,
          quantity: 1,
        },
        {
          id: 'opt-buddy',
          name: 'Buddy Pack',
          unitPrice: 2400,
          seatsPerUnit: 2,
          quantity: 1,
        },
      ],
    });

    await act(async () => {
      root.render(
        createElement(
          'div',
          null,
          createElement(TicketCard, { booking }),
          createElement(GuestRowCard, { booking, onCheckIn: vi.fn() }),
        ),
      );
    });

    expect(container.textContent).toContain(
      '1 × 30 ml Perfume, 1 × Buddy Pack',
    );
    expect(container.textContent).toContain('3 seats');
  });

  it('supports selecting Package Options in AddWalkInModal and passes selectedOptions to addWalkIn', async () => {
    const listing = packagedListing(3);
    mocks.addWalkIn.mockResolvedValue({
      booking: { id: 'walk-1' },
      error: null,
    });

    await act(async () => {
      root.render(
        createElement(AddWalkInModal, {
          open: true,
          listing,
          onClose: vi.fn(),
        }),
      );
    });
    await flush();

    const nameInput = container.querySelector(
      '#walkin-guest-name',
    ) as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(nameInput, 'Somchai');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const addBuddy = container.querySelector(
      'button[aria-label="Increase Buddy Pack"]',
    ) as HTMLButtonElement;
    await act(async () => {
      addBuddy.click();
    });
    expect(container.textContent).toContain('3 / 3 left');
    expect(container.textContent).toContain('฿3,690');

    const submitBtn = container.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;
    await act(async () => {
      submitBtn.click();
    });
    await flush();

    expect(mocks.addWalkIn).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 's1',
        guestName: 'Somchai',
        adults: 3,
        youths: 0,
        selectedOptions: [
          { id: 'opt-30', quantity: 1 },
          { id: 'opt-buddy', quantity: 1 },
        ],
      }),
    );
  });
});
