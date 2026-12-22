// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import { createQueryClient } from '../../src/lib/queryClient';
import { connectivity } from '../../src/lib/connectivity';
import type { Listing, PromptPayQrConfig, Session } from '../../src/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  read: vi.fn(),
  createPaid: vi.fn(),
  compress: vi.fn(),
}));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => mocks.store,
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({ authLoading: false, user: { id: 'u1' } }),
  useAccount: () => ({ dbProfile: null, refreshProfileAndStudio: vi.fn() }),
}));
vi.mock('../../src/services/listingsService', () => ({
  fetchPublishedListingBySlug: mocks.read,
}));
vi.mock('../../src/services/listingPrefetch', () => ({
  invalidateListingCache: vi.fn(),
}));
vi.mock('../../src/services/analytics', () => ({ track: vi.fn() }));
vi.mock('../../src/services/slipCheckService', () => ({
  SLIP_GATE_MAX_TRIES: 2,
  isSlipCheckEnabled: async () => false,
  readSlipRef: async () => null,
  requestSlipCheck: async () => false,
  runSlipGate: vi.fn(),
}));
vi.mock('../../src/utils/transferSlipImage', () => ({
  compressSlipImage: mocks.compress,
}));

import BookingPayPage from '../../src/pages/BookingPayPage';

const session: Session = {
  id: 's1',
  listingId: 'l1',
  startsAt: '2099-08-20T11:00:00.000Z',
  endsAt: '2099-08-20T13:00:00.000Z',
  dateIso: '2099-08-20',
  startTime: '18:00',
  endTime: '20:00',
  capacity: 8,
  bookedSeats: 0,
  remainingSeats: 8,
  status: 'open',
};
const later: Session = {
  ...session,
  id: 's2',
  startsAt: '2099-08-27T11:00:00.000Z',
  dateIso: '2099-08-27',
};

const qr = (name: string): PromptPayQrConfig => ({
  id: `id-${name}`,
  qrImageUrl: `https://img.test/${name}.png`,
  accountName: `Account ${name}`,
});
const OLD = qr('old');
const NEW = qr('new');
const NOTICE = 'The Host changed their QR. Have you already paid?';
const SOLD_OUT = 'This session is no longer available for';

const listing = (overrides: Partial<Listing> = {}) =>
  makeWorkshop({
    sessions: [session, later],
    promptPayQr: OLD,
    ...overrides,
  });
const found = (value: Listing) => ({ listing: value, error: null });
const failed = { listing: null, error: 'TypeError: Failed to fetch' };
const refused = {
  booking: null,
  error: 'sold out',
  failedAt: 'create',
  slipCheckQueued: false,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let container: HTMLDivElement;
let root: Root;
let visibility: DocumentVisibilityState;

// React Query notifies on a timer
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function render(path = '/listings/clay-ari/pay?sessionId=s1&adults=2') {
  await act(async () =>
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
              path: '/listings/:slug/pay',
              element: createElement(BookingPayPage),
            }),
            createElement(Route, { path: '*', element: createElement('p') }),
          ),
        ),
      ),
    ),
  );
  await settle();
}

async function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await settle();
}

async function comeBack() {
  await setVisibility('hidden');
  await setVisibility('visible');
}

const button = (name: RegExp) =>
  [...container.querySelectorAll('button')].find((b) =>
    name.test(b.textContent ?? ''),
  )!;
const submitButton = () => button(/SUBMIT TRANSFER SLIP/);
const slipPreview = () =>
  container.querySelector('img[alt="Uploaded Transfer Slip preview"]');
const qrSrc = () =>
  container
    .querySelector('img[alt^="Static PromptPay QR"]')
    ?.getAttribute('src');
const contact = () =>
  container.querySelector('input:not([type="file"])') as HTMLInputElement;

async function startSlip() {
  const input = container.querySelector(
    'input[type="file"]',
  ) as HTMLInputElement;
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [new File(['x'], 'slip.png', { type: 'image/png' })],
  });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function typeContact(value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!;
  await act(async () => {
    setter.call(contact(), value);
    contact().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit() {
  await act(async () => submitButton().click());
  await settle();
}

const prepared = {
  blob: new Blob(['x']),
  filename: 'slip.png',
  previewUrl: 'blob:slip',
  sizeBytes: 1,
};

beforeEach(() => {
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.read.mockReset().mockResolvedValue(found(listing()));
  mocks.createPaid.mockReset().mockResolvedValue(refused);
  mocks.compress.mockReset().mockResolvedValue(prepared);
  mocks.store = {
    profile: { name: 'Guest', contact: '081-000-0000' },
    bookingActions: {
      createPaid: mocks.createPaid,
      findExisting: vi.fn(async () => ({ booking: null, error: null })),
    },
    updateProfile: vi.fn(),
    showToast: vi.fn(),
  };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('Pay page: the Guest returns to it (#638)', () => {
  it('shows the notice for a changed QR and keeps what the Guest entered', async () => {
    await render();
    await startSlip();
    await typeContact('line:somchai');
    mocks.read.mockResolvedValue(found(listing({ promptPayQr: NEW })));
    await comeBack();

    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain(NOTICE);
    expect(qrSrc()).toBe(OLD.qrImageUrl);
    expect(slipPreview()).not.toBeNull();
    expect(contact().value).toBe('line:somchai');
    expect(submitButton().textContent).toContain('1,800');
  });

  it('shows nothing for an unchanged QR and leaves focus alone', async () => {
    await render();
    await startSlip();
    contact().focus();
    await comeBack();

    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(container.textContent).not.toContain(NOTICE);
    expect(container.textContent).not.toContain(SOLD_OUT);
    expect(document.activeElement).toBe(contact());
    expect(slipPreview()).not.toBeNull();
  });

  it('changes nothing when the read fails, and reads again next time', async () => {
    await render();
    await startSlip();
    const before = container.innerHTML;
    mocks.read.mockResolvedValue(failed);
    await comeBack();
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(container.innerHTML).toBe(before);

    mocks.read.mockResolvedValue(found(listing({ promptPayQr: NEW })));
    await comeBack();
    expect(container.textContent).toContain(NOTICE);
  });

  it('does not read while offline or hidden', async () => {
    await render();
    await setVisibility('hidden');
    expect(mocks.read).toHaveBeenCalledTimes(1);

    vi.spyOn(connectivity, 'getSnapshot').mockReturnValue({
      online: false,
      backOnline: false,
    });
    await setVisibility('visible');
    expect(mocks.read).toHaveBeenCalledTimes(1);
  });

  it('runs one read at a time', async () => {
    await render();
    const read = deferred<ReturnType<typeof found>>();
    mocks.read.mockReturnValue(read.promise);
    await comeBack();
    await comeBack();
    expect(mocks.read).toHaveBeenCalledTimes(2);
    await act(async () => read.resolve(found(listing())));
  });

  it('reads when Safari restores the page from the back/forward cache', async () => {
    await render();
    for (const persisted of [false, true]) {
      const event = new Event('pageshow');
      Object.defineProperty(event, 'persisted', { value: persisted });
      await act(async () => {
        window.dispatchEvent(event);
      });
    }
    expect(mocks.read).toHaveBeenCalledTimes(2);
  });

  it('keeps a slip that is still being processed', async () => {
    await render();
    const slip = deferred<typeof prepared>();
    mocks.compress.mockReturnValue(slip.promise);
    await startSlip();
    mocks.read.mockResolvedValue(found(listing({ promptPayQr: NEW })));
    await comeBack();
    await act(async () => slip.resolve(prepared));

    expect(slipPreview()).not.toBeNull();
    expect(container.textContent).toContain(NOTICE);
  });
});

describe('Pay page: a return around a submit (#638)', () => {
  it('does not read during a submit, and drops a read still running', async () => {
    await render();
    await startSlip();
    const read = deferred<ReturnType<typeof found>>();
    mocks.read.mockReturnValue(read.promise);
    await comeBack();
    const booking = deferred<typeof refused>();
    mocks.createPaid.mockReturnValue(booking.promise);
    await submit();

    await act(async () =>
      read.resolve(found(listing({ promptPayQr: NEW, sessions: [] }))),
    );
    await comeBack();

    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(mocks.createPaid.mock.calls[0][0].promptPayQrId).toBe('id-old');
    expect(container.textContent).not.toContain(NOTICE);
    expect(container.textContent).not.toContain(SOLD_OUT);

    mocks.read.mockResolvedValue(found(listing()));
    await act(async () => booking.resolve(refused));
    await settle();
    await comeBack();
    // The refused Booking reads once, and returns read again after it
    expect(mocks.read).toHaveBeenCalledTimes(4);
  });
});

describe('Pay page: the Session on return (#638)', () => {
  const full = { ...session, bookedSeats: 8, remainingSeats: 0 };

  it('shows a Session that became Full as sold out', async () => {
    await render();
    await startSlip();
    mocks.read.mockResolvedValue(
      found(listing({ sessions: [{ ...full, status: 'full' }, later] })),
    );
    await comeBack();

    expect(container.textContent).toContain(SOLD_OUT);
    expect(submitButton().disabled).toBe(true);
    expect(slipPreview()).not.toBeNull();
  });

  it.each([
    ['is not returned any more', [later]],
    ['is returned as Cancelled', [{ ...session, status: 'cancelled' }, later]],
  ] as const)(
    'keeps a cancelled Session that %s, and shows it as sold out',
    async (_, sessions) => {
      await render();
      await startSlip();
      mocks.read.mockResolvedValue(found(listing({ sessions: [...sessions] })));
      await comeBack();
      await comeBack();

      expect(container.textContent).toContain(SOLD_OUT);
      expect(submitButton().disabled).toBe(true);
      expect(container.textContent).not.toContain('27 Aug');
    },
  );

  it('does not move a Guest with no Session ID to another Session', async () => {
    await render('/listings/clay-ari/pay?adults=1');
    await startSlip();
    mocks.read.mockResolvedValue(found(listing({ sessions: [full, later] })));
    await comeBack();

    expect(container.textContent).toContain(SOLD_OUT);
    expect(submitButton().disabled).toBe(true);
  });
});
