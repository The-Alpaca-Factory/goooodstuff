// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import { createQueryClient } from '../../src/lib/queryClient';
import { connectivity } from '../../src/lib/connectivity';
import type { Listing, PromptPayQrConfig, Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  read: vi.fn(),
  createPaid: vi.fn(),
  findExisting: vi.fn(),
  compress: vi.fn(),
}));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => mocks.store,
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    authLoading: false,
    user: { id: 'u1' },
    getUserId: () => 'u1',
  }),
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
const SOLD_OUT = 'This order cannot be booked now.';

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

// Nothing to pay with or send while the message is up
function expectHidden() {
  expect(qrSrc()).toBeUndefined();
  expect(slipPreview()).toBeNull();
  expect(submitButton()).toBeUndefined();
}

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
  mocks.findExisting
    .mockReset()
    .mockResolvedValue({ booking: null, error: null });
  // The health probe after a lost answer: the server is reachable
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response()),
  );
  mocks.store = {
    profile: { id: 'u1', name: 'Guest', contact: '081-000-0000' },
    bookingActions: {
      createPaid: mocks.createPaid,
      findExisting: mocks.findExisting,
    },
    updateProfile: vi.fn(),
    showToast: vi.fn(),
  };
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

  const signalOf = (call: number) =>
    mocks.read.mock.calls[call][2] as AbortSignal;

  it('replaces a read that never answers', async () => {
    await render();
    mocks.read.mockReturnValueOnce(new Promise(() => {}));
    await comeBack();
    mocks.read.mockResolvedValue(found(listing({ promptPayQr: NEW })));
    await comeBack();

    expect(mocks.read).toHaveBeenCalledTimes(3);
    expect(signalOf(1).aborted).toBe(true);
    expect(container.textContent).toContain(NOTICE);
  });

  it('ignores an old answer that arrives after a newer one', async () => {
    await render();
    const old = deferred<ReturnType<typeof found>>();
    mocks.read.mockReturnValueOnce(old.promise);
    await comeBack();
    mocks.read.mockResolvedValue(found(listing({ promptPayQr: NEW })));
    await comeBack();
    await act(async () => old.resolve(found(listing())));
    await settle();

    expect(container.textContent).toContain(NOTICE);
  });

  it('keeps one active read when a return fires two events', async () => {
    await render();
    mocks.read.mockReturnValue(new Promise(() => {}));
    await comeBack();
    const event = new Event('pageshow');
    Object.defineProperty(event, 'persisted', { value: true });
    await act(async () => {
      window.dispatchEvent(event);
    });
    await settle();

    expect(mocks.read).toHaveBeenCalledTimes(3);
    expect([signalOf(1).aborted, signalOf(2).aborted]).toEqual([true, false]);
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

    expect(container.textContent).toContain('This session is sold out');
    expectHidden();

    mocks.read.mockResolvedValue(found(listing()));
    await comeBack();
    expect(container.textContent).not.toContain(SOLD_OUT);
    expect(qrSrc()).toBe(OLD.qrImageUrl);
    expect(slipPreview()).not.toBeNull();
    expect(submitButton().disabled).toBe(false);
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

      expect(container.textContent).toContain('This session was cancelled');
      expectHidden();
      expect(container.textContent).not.toContain('27 Aug');
    },
  );

  it('does not move a Guest with no Session ID to another Session', async () => {
    await render('/listings/clay-ari/pay?adults=1');
    await startSlip();
    mocks.read.mockResolvedValue(found(listing({ sessions: [full, later] })));
    await comeBack();

    expect(container.textContent).toContain(SOLD_OUT);
    expectHidden();
  });
});

describe('Pay page: a return after a lost answer (#638)', () => {
  const full = { ...session, bookedSeats: 8, remainingSeats: 0 };
  const soldOut = () =>
    found(listing({ sessions: [{ ...full, status: 'full' }, later] }));
  const LOST = 'Tap the button again';
  const lost = async () => {
    connectivity.reportNetworkFailure();
    return { ...refused, error: 'TypeError: Failed to fetch' };
  };

  async function retryFindsTheBooking() {
    expect(container.textContent).toContain(LOST);
    expect(container.textContent).not.toContain(SOLD_OUT);
    expect(submitButton().disabled).toBe(false);
    mocks.findExisting.mockResolvedValue({
      booking: { id: 'b1' },
      error: null,
    });
    await submit();
    expect(mocks.findExisting).toHaveBeenCalledTimes(1);
    expect(mocks.createPaid).toHaveBeenCalledTimes(1);
  }

  it('does not read on return, so the Guest can still recover the Booking', async () => {
    await render();
    await startSlip();
    mocks.createPaid.mockImplementation(lost);
    await submit();
    const reads = mocks.read.mock.calls.length;
    mocks.read.mockResolvedValue(soldOut());
    await comeBack();

    expect(mocks.read).toHaveBeenCalledTimes(reads);
    await retryFindsTheBooking();
  });

  it('keeps submit on when the read after the failed submit shows no Seats', async () => {
    await render();
    await startSlip();
    mocks.createPaid.mockImplementation(lost);
    mocks.read.mockResolvedValue(soldOut());
    await submit();

    await retryFindsTheBooking();
  });

  it('checks for the Booking but never creates a changed order', async () => {
    mocks.read.mockResolvedValue(found(listing()));
    await render('/listings/clay-ari/pay?sessionId=s1&adults=1&youth=1');
    await startSlip();
    mocks.createPaid.mockImplementation(lost);
    mocks.read.mockResolvedValue(found(listing({ youthAllowed: false })));
    await submit();
    expect(container.textContent).not.toContain('Youth Seats');
    expect(submitButton().disabled).toBe(false);

    await submit();

    expect(mocks.findExisting).toHaveBeenCalledTimes(1);
    expect(mocks.createPaid).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain(LOST);
    expect(container.textContent).toContain('Youth Seats');
    expectHidden();
  });
});

describe('Pay page: the order on return (#638)', () => {
  const packageA = { id: 'a', name: 'Pack A', price: 500, seatsPerUnit: 1 };
  const packageB = { id: 'b', name: 'Pack B', price: 700, seatsPerUnit: 1 };
  const options = encodeURIComponent(
    JSON.stringify([
      { id: 'a', quantity: 1 },
      { id: 'b', quantity: 1 },
    ]),
  );
  const PACKAGES = 'The Host changed the Package Options';
  const YOUTH = 'The Host no longer takes Youth Seats';

  async function openPackages() {
    mocks.read.mockResolvedValue(
      found(listing({ pricingOptions: [packageA, packageB] })),
    );
    await render(`/listings/clay-ari/pay?sessionId=s1&options=${options}`);
    await startSlip();
    expect(submitButton().textContent).toContain('1,200');
  }

  async function expectBlocked(message: string, total: string) {
    expect(container.textContent).toContain(message);
    expect(container.textContent).toContain(total);
    expectHidden();
    await act(async () => {
      container.querySelector('form')!.requestSubmit();
    });
    expect(mocks.createPaid).not.toHaveBeenCalled();
  }

  it.each([
    ['one package is removed', [packageA]],
    ['all packages are replaced', [{ ...packageA, id: 'c' }]],
    ['all packages are removed', []],
    [
      'the Seats per unit of a package change',
      [packageA, { ...packageB, seatsPerUnit: 2 }],
    ],
  ])('turns submit off when %s', async (_, pricingOptions) => {
    await openPackages();
    mocks.read.mockResolvedValue(found(listing({ pricingOptions })));
    await comeBack();

    await expectBlocked(PACKAGES, '1,200');
  });

  it('turns submit on again when the Host puts the package back', async () => {
    await openPackages();
    mocks.read.mockResolvedValueOnce(
      found(listing({ pricingOptions: [packageA] })),
    );
    await comeBack();
    await comeBack();

    expect(container.textContent).not.toContain(PACKAGES);
    expect(submitButton().disabled).toBe(false);
  });

  it('turns submit off when youth Seats are turned off', async () => {
    await render('/listings/clay-ari/pay?sessionId=s1&adults=1&youth=1');
    await startSlip();
    mocks.read.mockResolvedValue(found(listing({ youthAllowed: false })));
    await comeBack();

    await expectBlocked(YOUTH, '1,350');
  });

  it('holds the order after a refused Booking too', async () => {
    await openPackages();
    mocks.read.mockResolvedValue(
      found(listing({ pricingOptions: [packageA] })),
    );
    await submit();

    expect(container.textContent).toContain(PACKAGES);
    expect(container.textContent).toContain('1,200');
    expectHidden();
  });

  it('shows the old and new price, and keeps submit on', async () => {
    await render();
    await startSlip();
    contact().focus();
    expect(container.textContent).not.toContain('The price changed');
    mocks.read.mockResolvedValue(found(listing({ price: 1000 })));
    await comeBack();

    expect(container.textContent).toContain(
      'The price changed from ฿1,800 to ฿2,000.',
    );
    expect(submitButton().disabled).toBe(false);
    expect(slipPreview()).not.toBeNull();
    expect(document.activeElement).toBe(contact());
  });

  it('does not pick a Session that appears after the page opened', async () => {
    mocks.read.mockResolvedValue(found(listing({ sessions: [] })));
    await render('/listings/clay-ari/pay?adults=1');
    mocks.read.mockResolvedValue(found(listing()));
    await comeBack();
    await act(async () => {
      container.querySelector('form')!.requestSubmit();
    });

    expect(mocks.createPaid).not.toHaveBeenCalled();
    expect(container.textContent).toContain('This session is no longer open');
    expectHidden();
  });
});
