// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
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
  save: vi.fn(),
  user: null as { id: string } | null,
}));

vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => mocks.store,
}));
vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({
    authLoading: false,
    user: mocks.user,
    getUserId: () => mocks.user?.id ?? null,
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

vi.mock('../../src/utils/promptpayQrDownload', () => ({
  savePromptPayQr: mocks.save,
}));

import {
  findUnavailableReason,
  refusalReason,
  resolveWithin,
} from '../../src/utils/checkoutAvailability';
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
const full: Session = {
  ...session,
  bookedSeats: 8,
  remainingSeats: 0,
  status: 'full',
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
const CANNOT = 'This order cannot be booked now.';
const WHOLE_MESSAGE = `${CANNOT} If you already sent a Transfer Slip, check My Bookings first. If you have not paid yet, please do not pay.`;
const DO_NOT_PAY = 'please do not pay';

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

// Stands in for every other screen and says where the Guest went
function Elsewhere() {
  const location = useLocation();
  return createElement('p', null, location.pathname + location.search);
}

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
            createElement(Route, {
              path: '*',
              element: createElement(Elsewhere),
            }),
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
  mocks.save.mockReset().mockResolvedValue(true);
  mocks.user = { id: 'u1' };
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
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const text = () => container.textContent;
const title = () =>
  container.querySelector('#unavailable-title')?.textContent ?? null;
const message = () =>
  container.querySelector<HTMLElement>('[aria-labelledby="unavailable-title"]');
const listingWithFull = () => found(listing({ sessions: [full, later] }));

async function tap(name: RegExp) {
  await act(async () => button(name).click());
  await settle();
}

function expectHidden() {
  expect(qrSrc()).toBeUndefined();
  expect(button(/Save QR/)).toBeUndefined();
  expect(button(/Copy ID/)).toBeUndefined();
  expect(container.querySelector('input[type="file"]')).toBeNull();
  expect(submitButton()).toBeUndefined();
}

const withId = { ...OLD, promptPayId: '081-111-1111' };
const writeText = vi.fn(async () => {});

beforeEach(() => {
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
});

describe('findUnavailableReason (#648)', () => {
  const now = new Date('2099-08-01T00:00:00.000Z');
  const reason = (
    changes: Partial<Session> | null,
    seats = 2,
    orderProblem: string | null = null,
  ) =>
    findUnavailableReason({
      session: changes && { ...session, ...changes },
      seats,
      orderProblem,
      now,
    });

  it.each([
    ['gone', null],
    ['started', { startsAt: '2099-08-01T00:00:00.000Z' }],
    ['cancelled', { status: 'cancelled' }],
    ['full', { status: 'full' }],
    ['full', { remainingSeats: 0 }],
    ['short', { remainingSeats: 1 }],
    [null, {}],
  ] as const)('answers %s', (expected, changes) => {
    expect(reason(changes)).toBe(expected);
  });

  it('calls a started Session started, also when it dropped out as cancelled', () => {
    expect(
      reason({ startsAt: '2099-07-31T23:00:00.000Z', status: 'cancelled' }),
    ).toBe('started');
  });

  it('puts the Session ahead of the order', () => {
    expect(reason({}, 2, 'changed')).toBe('order');
    expect(reason({ status: 'full' }, 2, 'changed')).toBe('full');
  });

  it.each([
    ['This session is sold out or no longer open', 'full'],
    ['This session has already started', 'started'],
    ['Not enough seats left for this session (1 remaining)', 'short'],
    ['This listing does not allow youth guests', 'order'],
    ['Too many attempts. Please try again in a few minutes.', null],
  ])('reads the refusal "%s"', (error, expected) => {
    expect(refusalReason(error)).toBe(expected);
  });

  it('gives up on a slow or failed answer', async () => {
    vi.useFakeTimers();
    expect(await resolveWithin(Promise.resolve(1), 2000)).toBe(1);
    expect(
      await resolveWithin(Promise.reject(new Error('x')), 2000),
    ).toBeNull();
    const slow = resolveWithin(new Promise(() => {}), 2000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await slow).toBeNull();
  });
});

describe('Pay page: an order that cannot be booked (#648)', () => {
  it.each([
    ['This session is sold out', [full]],
    ['Not enough seats left', [{ ...session, remainingSeats: 1 }]],
    ['This session was cancelled', []],
  ])(
    'says "%s" at the top and hides the ways to pay',
    async (says, sessions) => {
      await render();
      await startSlip();
      mocks.read.mockResolvedValue(found(listing({ sessions })));
      await comeBack();

      expect(title()).toBe(says);
      expect(text()).toContain(WHOLE_MESSAGE);
      expect(text()).not.toContain('You do not have a Booking');
      expect(message()!.querySelector('a[href="/bookings"]')?.textContent).toBe(
        'My Bookings',
      );
      expect(container.querySelector('form > div')!.firstElementChild).toBe(
        message(),
      );
      expect(document.activeElement).toBe(message());
      expectHidden();
    },
  );

  it('does not move a Guest who opens a Session that is not there', async () => {
    mocks.read.mockResolvedValue(found(listing({ sessions: [later] })));
    await render();

    expect(title()).toBe('This session is no longer open');
    expect(text()).toContain('2 Adults');
    expect(text()).not.toContain('27 Aug');
    expectHidden();
  });

  it('notices a Session that starts while the page is open', async () => {
    const startsAt = new Date(Date.now() + 60_000).toISOString();
    mocks.read.mockResolvedValue(
      found(listing({ sessions: [{ ...session, startsAt }] })),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await render();
    expect(title()).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(61_000);
    });

    expect(title()).toBe('This session has already started');
    expectHidden();
  });

  it('brings the QR and the slip back with the Session, and keeps focus', async () => {
    await render();
    await startSlip();
    mocks.read.mockResolvedValue(listingWithFull());
    await comeBack();
    mocks.read.mockResolvedValue(found(listing()));
    await comeBack();

    expect(title()).toBeNull();
    expect(qrSrc()).toBe(OLD.qrImageUrl);
    expect(slipPreview()).not.toBeNull();
    expect(document.activeElement).toBe(
      container.querySelector('[aria-label="Payment method"]'),
    );
  });

  it('wins over the changed QR notice and the price notice', async () => {
    await render();
    mocks.read.mockResolvedValue(
      found(listing({ sessions: [full], promptPayQr: NEW, price: 1000 })),
    );
    await comeBack();

    expect(title()).toBe('This session is sold out');
    expect(text()).not.toContain(NOTICE);
    expect(text()).not.toContain('The price changed');
  });

  it('shows the account of the QR the Guest was shown after "I already paid"', async () => {
    mocks.read.mockResolvedValue(found(listing({ promptPayQr: withId })));
    await render();
    mocks.read.mockResolvedValue(
      found(listing({ sessions: [full], promptPayQr: NEW })),
    );
    await comeBack();
    expect(text()).not.toContain('Account old');
    await tap(/I already paid/);

    expect(button(/I already paid/).getAttribute('aria-expanded')).toBe('true');
    expect(message()!.textContent).toContain('Account old');
    expect(message()!.textContent).toContain('081-111-1111');
    expect(message()!.textContent).toContain('1,800');
    expect(text()).not.toContain('Account new');
    expectHidden();
  });

  it('says nothing about paying when there is no QR', async () => {
    mocks.read.mockResolvedValue(
      found(listing({ sessions: [full], promptPayQr: undefined })),
    );
    await render();

    expect(text()).toContain(CANNOT);
    expect(text()).not.toContain(DO_NOT_PAY);
    expect(button(/I already paid/)).toBeUndefined();
  });

  it('offers a signed-out Guest no sign-in to submit', async () => {
    mocks.user = null;
    mocks.read.mockResolvedValue(listingWithFull());
    await render();

    expect(title()).toBe('This session is sold out');
    expect(text()).not.toContain('SIGN IN TO SUBMIT');
  });

  it('says nothing about paying for a Free Listing', async () => {
    mocks.read.mockResolvedValue(
      found(listing({ price: 0, youthPrice: 0, sessions: [full] })),
    );
    await render();

    expect(text()).toContain(CANNOT);
    expect(text()).not.toContain(DO_NOT_PAY);
    expect(text()).not.toContain('GO TO FREE CONFIRMATION');
  });

  it('offers to change the order when only the order is the problem', async () => {
    await render('/listings/clay-ari/pay?sessionId=s1&adults=1&youth=1');
    mocks.read.mockResolvedValue(found(listing({ youthAllowed: false })));
    await comeBack();

    expect(title()).toBe('This order is no longer sold');
    expect(button(/Change your order/)).toBeDefined();
    expect(button(/Choose another session/)).toBeUndefined();
  });
});

describe('Pay page: a refused submit (#648)', () => {
  const refusal = {
    ...refused,
    error: 'This session is sold out or no longer open',
  };

  it.each([
    ['the read shows it', listingWithFull()],
    ['the read fails', failed],
  ])('ends in the message at the top when %s', async (_, read) => {
    await render();
    await startSlip();
    mocks.createPaid.mockResolvedValue(refusal);
    mocks.read.mockResolvedValue(read);
    await submit();

    expect(title()).toBe('This session is sold out');
    expect(text()).not.toContain('or no longer open');
    expectHidden();
  });

  it('drops a refusal that a newer read does not bear out', async () => {
    await render();
    await startSlip();
    mocks.createPaid.mockResolvedValue(refusal);
    mocks.read.mockResolvedValue(failed);
    await submit();
    mocks.read.mockResolvedValue(found(listing()));
    await comeBack();

    expect(title()).toBeNull();
    expect(text()).not.toContain('or no longer open');
  });

  it('shows no message while the submit runs', async () => {
    await render();
    await startSlip();
    const booking = deferred<typeof refused>();
    mocks.createPaid.mockReturnValue(booking.promise);
    await submit();
    // Only the clock moves on; React and React Query keep their real timers
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse(session.startsAt) + 1);
    await setVisibility('visible');

    expect(title()).toBeNull();
    expect(qrSrc()).toBe(OLD.qrImageUrl);
  });
});

describe('Pay page: review of the order that cannot be booked (#648)', () => {
  const unpublished = { listing: null, error: null };
  const where = () => container.textContent!;

  it('keeps the Session in the link to change an order', async () => {
    await render(
      '/listings/clay-ari/pay?sessionId=s2&date=2099-08-27&time=18%3A00&adults=1&youth=1',
    );
    mocks.read.mockResolvedValue(found(listing({ youthAllowed: false })));
    await comeBack();
    await tap(/Change your order/);

    expect(where()).toContain('/listings/clay-ari/book?');
    expect(where()).toContain('sessionId=s2');
    expect(where()).toContain('date=2099-08-27');
    expect(where()).toContain('time=18%3A00');
  });

  it('drops the Session from the link to choose another one', async () => {
    mocks.read.mockResolvedValue(listingWithFull());
    await render(
      '/listings/clay-ari/pay?sessionId=s1&date=2099-08-20&time=18%3A00&adults=1',
    );
    await tap(/Choose another session/);

    expect(where()).toContain('/listings/clay-ari/book?adults=1');
    expect(where()).not.toContain('sessionId');
    expect(where()).not.toContain('date=');
  });

  it('hides the QR when the Listing is not there any more', async () => {
    await render();
    await startSlip();
    mocks.read.mockResolvedValue(unpublished);
    await comeBack();

    expect(title()).toBe('This listing is no longer open for bookings');
    expectHidden();
    expect(button(/Choose another session/)).toBeUndefined();
    await tap(/Back to Discover/);
    expect(where()).toBe('/discover');
  });

  it('brings the QR back when the Listing is found again', async () => {
    await render();
    mocks.read.mockResolvedValue(unpublished);
    await comeBack();
    expect(title()).not.toBeNull();
    mocks.read.mockResolvedValue(found(listing()));
    await comeBack();

    expect(title()).toBeNull();
    expect(qrSrc()).toBe(OLD.qrImageUrl);
  });

  it('does not save the QR of a Listing that is not there any more', async () => {
    await render();
    mocks.read.mockResolvedValue(unpublished);
    await tap(/Save QR/);

    expect(title()).toBe('This listing is no longer open for bookings');
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it.each([
    ['aborted', 'AbortError: signal is aborted without reason'],
    ['offline', 'TypeError: Failed to fetch'],
  ])('keeps the QR after an %s read', async (_, error) => {
    await render();
    mocks.read.mockResolvedValue({ listing: null, error });
    await comeBack();

    expect(title()).toBeNull();
    expect(qrSrc()).toBe(OLD.qrImageUrl);
  });

  it.each([
    ['Session not found', 'This session is no longer open'],
    [
      'This listing is not currently open for bookings',
      'This listing is no longer open for bookings',
    ],
    [
      'This studio is not verified for public bookings',
      'This listing is no longer open for bookings',
    ],
  ])('puts the refusal "%s" at the top', async (error, says) => {
    await render();
    await startSlip();
    mocks.createPaid.mockResolvedValue({ ...refused, error });
    mocks.read.mockResolvedValue(failed);
    await submit();

    expect(title()).toBe(says);
    expect(text()).not.toContain(error);
    expectHidden();
  });

  it.each([/Save QR/, /Copy ID/])(
    'stops %s when the Guest has left the page',
    async (name) => {
      mocks.read.mockResolvedValue(found(listing({ promptPayQr: withId })));
      await render();
      const read = deferred<ReturnType<typeof found>>();
      mocks.read.mockReturnValue(read.promise);
      await act(async () => button(name).click());
      await act(async () =>
        container
          .querySelector<HTMLButtonElement>('[aria-label="Back to review"]')!
          .click(),
      );
      await act(async () =>
        read.resolve(found(listing({ promptPayQr: withId }))),
      );
      await settle();

      expect(mocks.save).not.toHaveBeenCalled();
      expect(writeText).not.toHaveBeenCalled();
    },
  );

  it('shows both amounts when the total changed', async () => {
    await render();
    mocks.read.mockResolvedValue(
      found(listing({ sessions: [full], price: 1000 })),
    );
    await comeBack();
    await tap(/I already paid/);

    expect(message()!.textContent).toContain('Amount first shown฿1,800');
    expect(message()!.textContent).toContain('Amount now฿2,000');
  });

  it('shows one amount when the total did not change', async () => {
    mocks.read.mockResolvedValue(listingWithFull());
    await render();
    await tap(/I already paid/);

    expect(message()!.textContent).toContain('Amount฿1,800');
    expect(message()!.textContent).not.toContain('Amount now');
  });
});

describe('Pay page: the check on Save QR and Copy ID (#648)', () => {
  async function open() {
    mocks.read.mockResolvedValue(found(listing({ promptPayQr: withId })));
    await render();
  }

  it.each([/Save QR/, /Copy ID/])(
    'shows the message and does nothing on %s',
    async (name) => {
      await open();
      mocks.read.mockResolvedValue(listingWithFull());
      await tap(name);

      expect(title()).toBe('This session is sold out');
      expect(mocks.save).not.toHaveBeenCalled();
      expect(writeText).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(message());
    },
  );

  it('saves and copies after a fast check', async () => {
    await open();
    await tap(/Save QR/);
    await tap(/Copy ID/);

    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('081-111-1111');
    expect(mocks.read).toHaveBeenCalledTimes(3);
  });

  it('saves as before when the check fails', async () => {
    await open();
    mocks.read.mockResolvedValue(failed);
    await tap(/Save QR/);

    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
  });

  it('saves once after 2 seconds of a slow check, and shows it is working', async () => {
    await open();
    mocks.read.mockReturnValue(new Promise(() => {}));
    vi.useFakeTimers();
    await act(async () => button(/Save QR/).click());
    await act(async () => button(/Save QR/).click());
    expect(button(/Save QR/).getAttribute('aria-busy')).toBe('true');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1999);
    });
    expect(mocks.save).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });

    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(button(/Save QR/).getAttribute('aria-busy')).toBe('false');
  });

  it('does not save twice on a double tap with a fast check', async () => {
    await open();
    await tap(/Save QR/);
    await tap(/Save QR/);

    expect(mocks.save).toHaveBeenCalledTimes(1);
  });

  it('shows the changed QR notice and does not save', async () => {
    await open();
    mocks.read.mockResolvedValue(found(listing({ promptPayQr: NEW })));
    await tap(/Save QR/);

    expect(text()).toContain(NOTICE);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('does not check or block while a submit has no answer', async () => {
    await open();
    await startSlip();
    mocks.createPaid.mockImplementation(async () => {
      connectivity.reportNetworkFailure();
      return { ...refused, error: 'TypeError: Failed to fetch' };
    });
    mocks.read.mockResolvedValue(
      found(listing({ sessions: [full], promptPayQr: withId })),
    );
    await submit();
    const reads = mocks.read.mock.calls.length;
    await tap(/Save QR/);
    await tap(/Copy ID/);

    expect(mocks.read).toHaveBeenCalledTimes(reads);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(title()).toBeNull();
    expect(submitButton().disabled).toBe(false);
  });
});

// #778: a Transfer Slip is only for the User who picked it
describe('another User signs in on the Pay step', () => {
  const signIn = async (id: string) => {
    mocks.user = { id };
    await comeBack();
  };

  it('sends the slip with the User who pressed pay', async () => {
    await render();
    await startSlip();
    await submit();

    expect(mocks.createPaid).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: 'u1' }),
    );
  });

  it('drops the slip the earlier User picked', async () => {
    await render();
    await startSlip();
    expect(slipPreview()).not.toBeNull();
    await signIn('u2');

    expect(slipPreview()).toBeNull();
    expect(submitButton().disabled).toBe(true);
  });

  it('drops a slip that was still being processed', async () => {
    const compressing = deferred<typeof prepared>();
    mocks.compress.mockReturnValue(compressing.promise);
    await render();
    await startSlip();
    await signIn('u2');
    await act(async () => compressing.resolve(prepared));
    await settle();

    expect(slipPreview()).toBeNull();
  });

  it('gives a slip a signed-out Guest picked to the first User who signs in', async () => {
    mocks.user = null;
    await render();
    await startSlip();
    await signIn('u1');
    expect(slipPreview()).not.toBeNull();
    await submit();
    expect(mocks.createPaid).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: 'u1' }),
    );

    await signIn('u2');
    expect(slipPreview()).toBeNull();
    expect(submitButton().disabled).toBe(true);
  });

  it('drops that slip when the first User signs out', async () => {
    mocks.user = null;
    await render();
    await startSlip();
    await signIn('u1');
    mocks.user = null;
    await comeBack();

    expect(slipPreview()).toBeNull();
  });

  describe('a sign-in while the slip is still being processed', () => {
    const pickSignedOut = async () => {
      const compressing = deferred<typeof prepared>();
      mocks.compress.mockReturnValue(compressing.promise);
      mocks.user = null;
      await render();
      await startSlip();
      return async () => {
        await act(async () => compressing.resolve(prepared));
        await settle();
      };
    };

    it('keeps the slip for that User', async () => {
      const finish = await pickSignedOut();
      await signIn('u1');
      await finish();

      expect(slipPreview()).not.toBeNull();
    });

    it('does not leave it for the next User', async () => {
      const finish = await pickSignedOut();
      await signIn('u1');
      await signIn('u2');
      await finish();

      expect(slipPreview()).toBeNull();
      expect(submitButton().disabled).toBe(true);
    });
  });

  it('shows no message about the earlier submit', async () => {
    const creating = deferred<object>();
    mocks.createPaid.mockReturnValue(creating.promise);
    await render();
    await startSlip();
    await submit();
    await signIn('u2');
    await act(async () =>
      creating.resolve({
        booking: null,
        error: 'Please sign in before uploading a Transfer Slip.',
        failedAt: 'upload',
        slipCheckQueued: false,
      }),
    );
    await settle();

    expect(text()).not.toContain('Please sign in before uploading');
  });
});
