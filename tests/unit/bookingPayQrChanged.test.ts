// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeWorkshop } from './fixtures';
import { connectivity } from '../../src/lib/connectivity';
import type { PromptPayQrConfig, Session } from '../../shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  store: {} as Record<string, unknown>,
  live: null as unknown,
  fetching: false,
  createPaid: vi.fn(),
  findExisting: vi.fn(),
  refreshListing: vi.fn(),
  save: vi.fn(),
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
vi.mock('../../src/components/booking/useLiveListing', () => ({
  useLiveListing: () => ({
    liveListing: mocks.live,
    refreshListing: mocks.refreshListing,
    recheckListing: vi.fn(),
    readListing: async () => null,
    readAt: 0,
    cancelListingRead: vi.fn(),
    fetchingListing: mocks.fetching,
  }),
}));
vi.mock('../../src/hooks/useQrImageLink', () => ({
  useQrImageLink: (reference: string | undefined) => ({
    src: reference,
    failed: false,
    reload: vi.fn(),
    retry: vi.fn(),
    freshLink: async () => reference ?? null,
  }),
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
  compressSlipImage: async (file: File) => ({
    blob: file,
    filename: file.name,
    previewUrl: 'blob:slip',
    sizeBytes: 1,
  }),
}));
vi.mock('../../src/utils/promptpayQrDownload', () => ({
  savePromptPayQr: mocks.save,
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

function qr(name: string, extra: Partial<PromptPayQrConfig> = {}) {
  return {
    id: `id-${name}`,
    qrImageUrl: `https://img.test/${name}.png`,
    accountName: `Account ${name}`,
    promptPayId: `08-${name}`,
    ...extra,
  };
}
const OLD = qr('old');
const NEW = qr('new');
const THIRD = qr('third');
const NOTICE = 'The Host changed their QR. Have you already paid?';
const YES = 'Yes, I paid the old QR';
const NO = 'No, show the new QR';

let container: HTMLDivElement;
let root: Root;

const listingWith = (promptPayQr: PromptPayQrConfig | undefined) =>
  makeWorkshop({ sessions: [session], promptPayQr });

function setStore() {
  mocks.store = {
    profile: { id: 'u1', name: 'Guest', contact: '081-000-0000' },
    bookingActions: {
      createPaid: mocks.createPaid,
      findExisting: mocks.findExisting,
    },
    updateProfile: vi.fn(),
    refreshPublicListings: vi.fn(),
    showToast: vi.fn(),
  };
}

async function render() {
  await act(async () =>
    root.render(
      createElement(
        MemoryRouter,
        {
          initialEntries: ['/listings/clay-ari/pay?sessionId=s1&adults=1'],
        },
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
  );
}

// What a Listing refresh does to the page
async function refreshTo(promptPayQr: PromptPayQrConfig | undefined) {
  mocks.live = listingWith(promptPayQr);
  await render();
}

const button = (name: string | RegExp) =>
  [...container.querySelectorAll('button')].find((b) =>
    typeof name === 'string'
      ? b.textContent?.trim() === name
      : name.test(b.textContent ?? ''),
  );
const submitButton = () => button(/SUBMIT TRANSFER SLIP/)!;
const slipPreview = () =>
  container.querySelector('img[alt="Uploaded Transfer Slip preview"]');
const qrSrc = () =>
  container
    .querySelector('img[alt^="Static PromptPay QR"]')
    ?.getAttribute('src') ?? null;

async function click(name: string | RegExp) {
  await act(async () => button(name)!.click());
}

async function chooseSlip() {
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
}

const sentIds = () =>
  mocks.createPaid.mock.calls.map((call) => call[0].promptPayQrId);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  mocks.fetching = false;
  mocks.live = listingWith(OLD);
  mocks.createPaid.mockReset().mockResolvedValue({
    booking: null,
    error: 'sold out',
    failedAt: 'create',
    slipCheckQueued: false,
  });
  mocks.findExisting
    .mockReset()
    .mockResolvedValue({ booking: null, error: null });
  mocks.refreshListing.mockReset().mockResolvedValue(undefined);
  mocks.save.mockReset().mockResolvedValue(true);
  setStore();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Pay page: the QR sent with the Booking', () => {
  it('sends the ID of the QR it showed', async () => {
    await render();
    await chooseSlip();
    await submit();
    expect(sentIds()).toEqual(['id-old']);
  });

  it('books without an ID when the data has none', async () => {
    mocks.live = listingWith(qr('old', { id: undefined }));
    await render();
    await chooseSlip();
    await submit();
    expect(mocks.createPaid).toHaveBeenCalledTimes(1);
    expect(mocks.createPaid.mock.calls[0][0]).not.toHaveProperty(
      'promptPayQrId',
    );
  });

  it('keeps the QR ID when a lost attempt is tried again', async () => {
    mocks.createPaid.mockImplementation(async () => {
      connectivity.reportNetworkFailure();
      return {
        booking: null,
        error: 'TypeError: Failed to fetch',
        failedAt: 'create',
        slipCheckQueued: false,
      };
    });
    mocks.refreshListing.mockImplementation(async () => {
      mocks.live = listingWith(NEW);
    });
    await render();
    await chooseSlip();
    await submit();
    await render();
    await click(YES);
    await submit();

    expect(mocks.findExisting).toHaveBeenCalledTimes(1);
    expect(sentIds()).toEqual(['id-old', 'id-old']);
  });
});

describe('Pay page: the Host changes the QR', () => {
  async function paidThenSwapped() {
    await render();
    await chooseSlip();
    await refreshTo(NEW);
  }

  it('keeps the old QR, asks, and disables submit until answered', async () => {
    await paidThenSwapped();

    expect(container.textContent).toContain(NOTICE);
    expect(document.activeElement?.getAttribute('aria-labelledby')).toBe(
      'qr-changed-title',
    );
    expect(qrSrc()).toBe(OLD.qrImageUrl);
    expect(container.textContent).toContain('Account old');
    expect(container.textContent).not.toContain('Account new');
    expect(submitButton().disabled).toBe(true);
    await act(async () => {
      container.querySelector('form')!.requestSubmit();
    });
    expect(mocks.createPaid).not.toHaveBeenCalled();
    await click('Save QR');
    expect(mocks.save).toHaveBeenCalledWith(
      OLD.qrImageUrl,
      'clay-ari',
      expect.any(Function),
    );
  });

  it('Yes keeps the old QR, its ID and the slip', async () => {
    await paidThenSwapped();
    await click(YES);

    expect(container.textContent).not.toContain(NOTICE);
    expect(qrSrc()).toBe(OLD.qrImageUrl);
    expect(slipPreview()).not.toBeNull();
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Payment method',
    );
    await submit();
    expect(sentIds()).toEqual(['id-old']);
  });

  it('No shows the new QR, removes the slip and uses the new ID', async () => {
    await paidThenSwapped();
    await click(NO);

    expect(container.textContent).not.toContain(NOTICE);
    expect(qrSrc()).toBe(NEW.qrImageUrl);
    expect(container.textContent).toContain('08-new');
    expect(container.textContent).not.toContain('08-old');
    expect(slipPreview()).toBeNull();
    expect(submitButton().disabled).toBe(true);
    await chooseSlip();
    await submit();
    expect(sentIds()).toEqual(['id-new']);
  });

  it('asks again on each further change', async () => {
    await paidThenSwapped();
    await click(YES);
    await refreshTo(NEW);
    expect(container.textContent).not.toContain(NOTICE);
    await refreshTo(THIRD);
    expect(container.textContent).toContain(NOTICE);
    expect(qrSrc()).toBe(OLD.qrImageUrl);
    await click(YES);
    await refreshTo(NEW);
    expect(container.textContent).toContain(NOTICE);
  });

  it('drops the notice when the Host puts the shown QR back', async () => {
    await paidThenSwapped();
    await refreshTo(OLD);
    expect(container.textContent).not.toContain(NOTICE);
    expect(submitButton().disabled).toBe(false);
  });

  it('shows no notice for an account name alone, and shows the new name', async () => {
    await render();
    await refreshTo({ ...OLD, accountName: 'Renamed' });
    expect(container.textContent).not.toContain(NOTICE);
    expect(container.textContent).toContain('Renamed');
  });

  it('asks too when the Host removes the QR', async () => {
    await render();
    await refreshTo(undefined);
    expect(qrSrc()).toBe(OLD.qrImageUrl);
    await click('No, I have not paid');
    expect(qrSrc()).toBeNull();
    expect(container.textContent).toContain('Host PromptPay QR unavailable');
  });
});

describe('Pay page: a QR with no ID', () => {
  const noId = qr('old', { id: undefined });

  it('asks before replacing it with a different QR', async () => {
    mocks.live = listingWith(noId);
    await render();
    await refreshTo(NEW);
    expect(qrSrc()).toBe(OLD.qrImageUrl);
    expect(container.textContent).toContain(NOTICE);
  });

  it('takes the ID from a later read of the same QR', async () => {
    mocks.live = listingWith(noId);
    await render();
    await refreshTo(OLD);
    expect(container.textContent).not.toContain(NOTICE);
    await chooseSlip();
    await submit();
    expect(sentIds()).toEqual(['id-old']);
  });
});
