// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import {
  MemoryRouter,
  Route,
  Routes,
  useNavigate,
  type NavigateFunction,
} from 'react-router-dom';
import { createQueryClient } from '../../src/lib/queryClient';
import { AuthFake, type AuthFakeValue } from './fakes/authFake';
import { makeBooking, makeWorkshop } from './fixtures';
import type { HostGuestBooking } from '../../src/services/hostGuestsService';
import type { DbBookingRow } from '../../src/services/bookingsService';

const checkIn = vi.fn();
const addWalkIn = vi.fn();
const showToast = vi.fn();
const refreshLoaded = vi.fn();
const invalidateListing = vi.fn();
vi.mock('../../src/services/listingPrefetch', async (orig) => ({
  ...(await orig<typeof import('../../src/services/listingPrefetch')>()),
  invalidateListingCache: (...a: unknown[]) => invalidateListing(...a),
}));
vi.mock('../../src/store/appStore', () => ({
  useAppStore: () => ({
    bookingActions: { checkIn, addWalkIn },
    showToast,
    refreshLoadedListings: refreshLoaded,
  }),
}));
const track = vi.fn();
vi.mock('../../src/services/analytics', () => ({
  track: (...a: unknown[]) => track(...a),
}));

const fetchListing = vi.fn();
const fetchBookings = vi.fn();
const approve = vi.fn();
const reject = vi.fn();
vi.mock('../../src/services/hostListingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/hostListingsService')>()),
  fetchMyListingBySlug: (...a: unknown[]) => fetchListing(...a),
}));
vi.mock('../../src/services/hostGuestsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/hostGuestsService')>()),
  fetchListingBookingsForHost: (...a: unknown[]) => fetchBookings(...a),
  approveHostBooking: (...a: unknown[]) => approve(...a),
  rejectHostBooking: (...a: unknown[]) => reject(...a),
}));
vi.mock('../../src/services/bookingsService', async (orig) => ({
  ...(await orig<typeof import('../../src/services/bookingsService')>()),
  createTransferSlipSignedUrl: async () => ({
    signedUrl: 'https://signed.test/slip?token=SECRET',
    error: null,
  }),
}));

import { useUserQueryCleanup } from '../../src/store/useUserQueryCleanup';
import HostGuestsPage from '../../src/pages/host/HostGuestsPage';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const auth = {
  authLoading: false,
  forcedSignOutCount: 0,
  offlineUserId: null,
  session: null,
  user: { id: 'u1' },
  dbProfile: null,
  dbStudio: null,
  refreshProfileAndStudio: vi.fn(),
} as unknown as AuthFakeValue;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (v: T) => void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function guest(
  id: string,
  name: string,
  dbStatus: HostGuestBooking['dbStatus'],
): HostGuestBooking {
  return {
    ...makeBooking({
      id,
      guestName: name,
      ticketCode: `T-${id}`,
      activitySlug: 'pottery',
      date: '2099-01-01',
    }),
    source: 'supabase',
    sessionId: 's1',
    listingId: 'l1',
    studioId: 'st1',
    startsAt: '2099-01-01T03:00:00.000Z',
    endsAt: '2099-01-01T05:00:00.000Z',
    dbStatus,
    dbPaymentMethod: 'promptpay',
    cancellationPolicySnapshot: 'free_24h',
    transferSlipPath: 'slip.png',
    guestUserId: null,
    guestProfileEmail: null,
    isOverdueSlip: false,
    overdueReminderSentAt: null,
    seatCount: 2,
    sessionCapacity: 10,
    sessionBookedSeats: 2,
    sessionStatus: 'open',
  };
}

const listingFor = (slug: string, title: string) => ({
  studio: null,
  listing: makeWorkshop({
    id: `id-${slug}`,
    slug,
    title,
    sessions: [
      {
        id: 's1',
        listingId: `id-${slug}`,
        startsAt: '2099-01-01T03:00:00.000Z',
        endsAt: '2099-01-01T05:00:00.000Z',
        dateIso: '2099-01-01',
        startTime: '10:00',
        endTime: '12:00',
        capacity: 10,
        bookedSeats: 2,
        remainingSeats: 8,
        status: 'open',
      },
    ],
  }),
  error: null,
});
const ok = (bookings: HostGuestBooking[]) => ({ bookings, error: null });
const failure = (message: string) => ({ bookings: [], error: message });

let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
let navigate: NavigateFunction;

function Nav() {
  navigate = useNavigate();
  return null;
}

async function tick() {
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

function Tree({ value }: { value: AuthFakeValue }) {
  useUserQueryCleanup(value.user);
  return createElement(
    MemoryRouter,
    { initialEntries: [startPath] },
    createElement(Nav),
    createElement(
      Routes,
      null,
      createElement(Route, {
        path: '/host/:slug/guests',
        element: createElement(HostGuestsPage),
      }),
      createElement(Route, {
        path: '/host',
        element: createElement('p', null, 'Host Studio'),
      }),
    ),
  );
}

let startPath = '/host/pottery/guests';

function render(value: AuthFakeValue) {
  return act(async () =>
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(AuthFake, { value }, createElement(Tree, { value })),
      ),
    ),
  );
}

async function mount(path = '/host/pottery/guests') {
  startPath = path;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = createQueryClient();
  await render(auth);
  await tick();
}

// auth-js emits a new User object with the same ID when a hidden tab becomes visible
async function tabReturn() {
  await render({
    ...auth,
    user: { ...auth.user! },
  } as unknown as AuthFakeValue);
  await tick();
}

const text = () => container.textContent ?? '';
async function click(label: string) {
  const el = Array.from(container.querySelectorAll('button')).find((b) =>
    (b.getAttribute('aria-label') ?? b.textContent ?? '').includes(label),
  );
  if (!el) throw new Error(`No button: ${label}`);
  await act(async () => el.click());
  await tick();
}
async function openRejectForm() {
  const el = Array.from(container.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === 'Reject',
  )!;
  await act(async () => el.click());
}
async function typeSearch(value: string) {
  const input = container.querySelector('input') as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    'value',
  )!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const confirmedRow = { id: 'y', status: 'confirmed' } as DbBookingRow;

beforeEach(() => {
  for (const m of [
    addWalkIn,
    checkIn,
    showToast,
    fetchListing,
    fetchBookings,
    approve,
    reject,
    refreshLoaded,
    invalidateListing,
    track,
  ])
    m.mockReset();
  fetchListing.mockImplementation(async (slug: string) =>
    listingFor(slug, slug === 'pottery' ? 'Pottery Night' : 'Weaving Night'),
  );
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('Guest List on queries', () => {
  it('shows an approve at once and ignores an older read that finishes later', async () => {
    fetchBookings.mockResolvedValueOnce(
      ok([
        guest('x', 'Xavier', 'confirmed'),
        guest('y', 'Yok', 'pending_verification'),
      ]),
    );
    await mount();
    expect(text()).toContain('Pending Slip');

    const staleRead = deferred<ReturnType<typeof ok>>();
    const freshRead = deferred<ReturnType<typeof ok>>();
    checkIn.mockResolvedValue({ booking: {}, error: null });
    fetchBookings
      .mockReturnValueOnce(staleRead.promise)
      .mockReturnValueOnce(freshRead.promise);

    // The check-in reload is in flight when the Host approves Yok.
    await click('Check In');
    // The Listing read of the approve reload is slow, so the older Bookings read can finish first.
    const slowListing = deferred<ReturnType<typeof listingFor>>();
    fetchListing.mockReturnValueOnce(slowListing.promise);
    approve.mockResolvedValue({ booking: confirmedRow, error: null });
    await click('Approve');

    expect(text()).not.toContain('Pending Slip');
    await act(async () =>
      staleRead.resolve(
        ok([
          guest('x', 'Xavier', 'confirmed'),
          guest('y', 'Yok', 'pending_verification'),
        ]),
      ),
    );
    await tick();
    expect(text()).not.toContain('Pending Slip');
    await act(async () =>
      slowListing.resolve(listingFor('pottery', 'Pottery Night')),
    );
    await tick();
    await act(async () =>
      freshRead.resolve(
        ok([
          guest('x', 'Xavier', 'checked_in'),
          guest('y', 'Yok', 'confirmed'),
        ]),
      ),
    );
    await tick();
    expect(text()).not.toContain('Pending Slip');
    expect(text()).toContain('Yok');
  });

  it('sends slip_approved, not booking_confirmed, when the Host approves a Slip', async () => {
    fetchBookings.mockResolvedValue(
      ok([guest('y', 'Yok', 'pending_verification')]),
    );
    await mount();
    approve.mockResolvedValue({ booking: confirmedRow, error: null });
    await click('Approve');
    expect(track).toHaveBeenCalledExactlyOnceWith('slip_approved');
  });

  it('refreshes the Listing and the Bookings after an action', async () => {
    fetchBookings.mockResolvedValue(
      ok([guest('y', 'Yok', 'pending_verification')]),
    );
    await mount();
    expect(fetchListing).toHaveBeenCalledTimes(1);
    expect(fetchBookings).toHaveBeenCalledTimes(1);
    approve.mockResolvedValue({ booking: confirmedRow, error: null });
    await click('Approve');
    expect(fetchListing).toHaveBeenCalledTimes(2);
    expect(fetchBookings).toHaveBeenCalledTimes(2);
  });

  it('refreshes Discover and drops the cached Listing after a Host rejects a Booking', async () => {
    fetchBookings.mockResolvedValue(
      ok([guest('y', 'Yok', 'pending_verification')]),
    );
    await mount();
    reject.mockResolvedValue({
      booking: { id: 'y', status: 'rejected' },
      error: null,
    });
    await openRejectForm();
    const reason = container.querySelector(
      '#reject-reason-y',
    ) as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!.call(reason, 'Wrong amount');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('Confirm Reject');
    expect(reject).toHaveBeenCalledWith('y', 'Wrong amount');
    expect(invalidateListing).toHaveBeenCalledWith('pottery');
    expect(refreshLoaded).toHaveBeenCalledTimes(1);
  });

  it('does not refresh Discover when a reject fails', async () => {
    fetchBookings.mockResolvedValue(
      ok([guest('y', 'Yok', 'pending_verification')]),
    );
    await mount();
    reject.mockResolvedValue({ booking: null, error: 'Nope' });
    await openRejectForm();
    const reason = container.querySelector(
      '#reject-reason-y',
    ) as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        'value',
      )!.set!.call(reason, 'Wrong amount');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click('Confirm Reject');
    expect(invalidateListing).not.toHaveBeenCalled();
    expect(refreshLoaded).not.toHaveBeenCalled();
  });

  it('keeps the screen, filters, search and open Transfer Slip during a background refresh', async () => {
    const yoshi = {
      ...guest('w', 'Yoshi', 'pending_verification'),
      transferSlipPath: null,
    };
    const yok = guest('y', 'Yok', 'pending_verification');
    fetchBookings.mockResolvedValue(ok([yoshi, yok]));
    await mount();
    await typeSearch('Yo');
    await click('Pending');
    await click('View Slip');

    const slow = deferred<ReturnType<typeof ok>>();
    fetchBookings.mockReturnValueOnce(slow.promise);
    approve.mockResolvedValue({
      booking: { id: 'w', status: 'confirmed' },
      error: null,
    });
    const input = () => container.querySelector('input') as HTMLInputElement;
    const slipUrl = () => container.querySelector('img[src*="signed.test"]');
    await click('Approve');
    expect(text()).not.toContain('Loading Guest List');
    expect(input().value).toBe('Yo');
    expect(slipUrl()).not.toBeNull();
    expect(text()).not.toContain('Yoshi');
    await act(async () =>
      slow.resolve(ok([{ ...yoshi, dbStatus: 'confirmed' }, yok])),
    );
    await tick();
    expect(text()).not.toContain('Loading Guest List');
    expect(input().value).toBe('Yo');
    expect(slipUrl()).not.toBeNull();
    expect(text()).not.toContain('Yoshi');
  });

  it('never puts a signed Transfer Slip URL in the query cache', async () => {
    fetchBookings.mockResolvedValue(
      ok([guest('y', 'Yok', 'pending_verification')]),
    );
    await mount();
    await click('View Slip');
    expect(container.querySelector('img[src*="SECRET"]')).not.toBeNull();
    const cached = JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
    );
    expect(cached).not.toContain('SECRET');
  });

  it('keeps the list with the banner after a failed refresh and clears it on the next success', async () => {
    fetchBookings.mockResolvedValueOnce(ok([guest('y', 'Yok', 'confirmed')]));
    await mount();
    fetchBookings.mockResolvedValueOnce(failure('Network down'));
    checkIn.mockResolvedValue({ booking: {}, error: null });
    await click('Check In');
    expect(text()).toContain('Network down');
    expect(text()).toContain('Yok');
    expect(text()).toContain('Retry');

    const retry = deferred<ReturnType<typeof ok>>();
    fetchBookings.mockReturnValueOnce(retry.promise);
    await click('Retry');
    expect(text()).toContain('Loading Guest List');
    await act(async () => retry.resolve(ok([guest('y', 'Yok', 'confirmed')])));
    await tick();
    expect(text()).not.toContain('Network down');
    expect(text()).toContain('Yok');
  });

  it('shows one loading screen until both reads finish, and the banner with an empty list when Bookings fail', async () => {
    const bookings = deferred<ReturnType<typeof ok>>();
    fetchBookings.mockReturnValueOnce(bookings.promise);
    await mount();
    expect(text()).toContain('Loading Guest List');
    expect(text()).not.toContain('Pottery Night');
    await act(async () => bookings.resolve(failure('Bookings broke')));
    await tick();
    expect(text()).not.toContain('Loading Guest List');
    expect(text()).toContain('Pottery Night');
    expect(text()).toContain('Bookings broke');
    expect(text()).not.toContain('Yok');
  });

  it('never shows the old Listing guests under the new Listing', async () => {
    fetchBookings.mockResolvedValueOnce(ok([guest('y', 'Yok', 'confirmed')]));
    await mount();
    expect(text()).toContain('Yok');
    const next = deferred<ReturnType<typeof ok>>();
    fetchBookings.mockReturnValueOnce(next.promise);
    await act(async () => void navigate('/host/weaving/guests'));
    await tick();
    expect(text()).toContain('Loading Guest List');
    expect(text()).not.toContain('Yok');
    await act(async () => next.resolve(ok([guest('z', 'Zed', 'confirmed')])));
    await tick();
    expect(text()).toContain('Weaving Night');
    expect(text()).toContain('Zed');
    expect(text()).not.toContain('Yok');
  });

  it('shows a new Booking after a tab return, with no loading screen', async () => {
    fetchBookings.mockResolvedValueOnce(
      ok([guest('x', 'Xavier', 'confirmed')]),
    );
    await mount();
    expect(text()).not.toContain('Nok New');
    fetchBookings.mockResolvedValueOnce(
      ok([
        guest('x', 'Xavier', 'confirmed'),
        guest('n', 'Nok New', 'pending_verification'),
      ]),
    );
    await tabReturn();
    expect(text()).not.toContain('Loading Guest List');
    expect(text()).toContain('Nok New');
  });

  it('keeps an approve when tab-return refreshes overlap it', async () => {
    fetchBookings.mockResolvedValueOnce(
      ok([guest('y', 'Yok', 'pending_verification')]),
    );
    await mount();
    const stale = deferred<ReturnType<typeof ok>>();
    fetchBookings.mockReturnValueOnce(stale.promise);
    await tabReturn();
    approve.mockResolvedValue({ booking: confirmedRow, error: null });
    fetchBookings.mockResolvedValue(ok([guest('y', 'Yok', 'confirmed')]));
    await click('Approve');
    await tabReturn();
    await act(async () =>
      stale.resolve(ok([guest('y', 'Yok', 'pending_verification')])),
    );
    await tick();
    expect(text()).not.toContain('Pending Slip');
    expect(text()).toContain('Confirmed');
  });

  it('does not let a hung Retry on one Listing hold another Listing on the loading screen', async () => {
    fetchBookings.mockResolvedValueOnce(ok([guest('y', 'Yok', 'confirmed')]));
    await mount();
    fetchBookings.mockResolvedValueOnce(failure('Network down'));
    checkIn.mockResolvedValue({ booking: {}, error: null });
    await click('Check In');
    fetchListing.mockReturnValueOnce(new Promise(() => {}));
    await click('Retry');
    expect(text()).toContain('Loading Guest List');
    fetchBookings.mockResolvedValueOnce(ok([guest('z', 'Zed', 'confirmed')]));
    await act(async () => void navigate('/host/weaving/guests'));
    await tick();
    expect(text()).not.toContain('Loading Guest List');
    expect(text()).toContain('Zed');
  });

  it('shows loading, not an empty list, when a failed Bookings read is reopened', async () => {
    fetchBookings.mockResolvedValueOnce(failure('Bookings broke'));
    await mount();
    await act(async () => void navigate('/host'));
    await tick();
    const read = deferred<ReturnType<typeof ok>>();
    fetchBookings.mockReturnValueOnce(read.promise);
    await act(async () => void navigate('/host/pottery/guests'));
    await tick();
    expect(text()).toContain('Loading Guest List');
    expect(text()).not.toContain('No guests yet');
    await act(async () => read.resolve(ok([guest('y', 'Yok', 'confirmed')])));
    await tick();
    expect(text()).toContain('Yok');
    expect(text()).not.toContain('Bookings broke');
  });

  it('shows loading, not Workshop not found, when a failed Listing read is reopened', async () => {
    fetchListing.mockResolvedValueOnce({
      studio: null,
      listing: null,
      error: 'Listing broke',
    });
    await mount();
    expect(text()).toContain('Workshop not found');
    await act(async () => void navigate('/host'));
    await tick();
    const read = deferred<ReturnType<typeof listingFor>>();
    fetchListing.mockReturnValueOnce(read.promise);
    fetchBookings.mockResolvedValue(ok([guest('y', 'Yok', 'confirmed')]));
    await act(async () => void navigate('/host/pottery/guests'));
    await tick();
    expect(text()).toContain('Loading Guest List');
    expect(text()).not.toContain('Workshop not found');
    await act(async () => read.resolve(listingFor('pottery', 'Pottery Night')));
    await tick();
    expect(text()).toContain('Yok');
  });

  it('shows loading, not Workshop not found, on a tab return after a failed Listing read', async () => {
    fetchListing.mockResolvedValueOnce({
      studio: null,
      listing: null,
      error: 'Listing broke',
    });
    await mount();
    const read = deferred<ReturnType<typeof listingFor>>();
    fetchListing.mockReturnValueOnce(read.promise);
    fetchBookings.mockResolvedValue(ok([guest('y', 'Yok', 'confirmed')]));
    await tabReturn();
    expect(text()).toContain('Loading Guest List');
    expect(text()).not.toContain('Workshop not found');
    await act(async () => read.resolve(listingFor('pottery', 'Pottery Night')));
    await tick();
    expect(text()).toContain('Yok');
  });

  it('shows a Walk-in Guest added while an older read is in flight', async () => {
    fetchBookings.mockResolvedValueOnce(failure('Bookings broke'));
    await mount();
    await click('Add walk-in guest');
    const nameInput = container.querySelector(
      'input[placeholder="e.g. Somchai K."]',
    ) as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!;
    await act(async () => {
      setter.call(nameInput, 'Walker');
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const added = deferred<{ booking: object; error: null }>();
    addWalkIn.mockReturnValueOnce(added.promise);
    const submit = container.querySelector(
      'form button[type="submit"]',
    ) as HTMLButtonElement;
    await act(async () => submit.click());
    await tick();

    // The Host's tab comes back while the add is still running: an older read starts.
    const older = deferred<ReturnType<typeof ok>>();
    fetchBookings.mockReturnValueOnce(older.promise);
    await tabReturn();
    fetchBookings.mockResolvedValueOnce(
      ok([guest('w', 'Walker Guest', 'confirmed')]),
    );
    await act(async () => added.resolve({ booking: {}, error: null }));
    await tick();
    await act(async () => older.resolve(ok([])));
    await tick();
    expect(text()).toContain('Walker Guest');
    expect(invalidateListing).toHaveBeenCalledWith('pottery');
    expect(refreshLoaded).toHaveBeenCalledTimes(1);
  });

  it('shows the cached list at once on a revisit, then refreshes it', async () => {
    fetchBookings.mockResolvedValueOnce(ok([guest('y', 'Yok', 'confirmed')]));
    await mount();
    await act(async () => void navigate('/host'));
    await tick();
    expect(text()).toContain('Host Studio');

    const refresh = deferred<ReturnType<typeof ok>>();
    fetchBookings.mockReturnValueOnce(refresh.promise);
    await act(async () => void navigate('/host/pottery/guests'));
    await tick();
    expect(text()).not.toContain('Loading Guest List');
    expect(text()).toContain('Yok');
    expect(text()).not.toContain('Zed');
    await act(async () =>
      refresh.resolve(
        ok([guest('y', 'Yok', 'confirmed'), guest('z', 'Zed', 'confirmed')]),
      ),
    );
    await tick();
    expect(text()).toContain('Zed');
  });

  it('keeps what the Host typed in the Walk-in Guest form when a tab return brings equal data', async () => {
    fetchBookings.mockResolvedValue(ok([guest('x', 'Xavier', 'confirmed')]));
    await mount();
    await click('Add walk-in guest');
    const nameInput = () =>
      container.querySelector(
        'input[placeholder="e.g. Somchai K."]',
      ) as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!;
    await act(async () => {
      setter.call(nameInput(), 'Typed Name');
      nameInput().dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(nameInput().value).toBe('Typed Name');

    const callsBefore = fetchListing.mock.calls.length;
    await tabReturn();
    expect(fetchListing.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(nameInput().value).toBe('Typed Name');
  });
});
