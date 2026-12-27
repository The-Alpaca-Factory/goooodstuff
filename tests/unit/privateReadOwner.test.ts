// @vitest-environment jsdom
// Each private read must store nothing when the saved session is another User's (#801).
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  QueryClientProvider,
  useQuery,
  type QueryKey,
} from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.hoisted(() => vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co'));

const m = vi.hoisted(() => ({
  user: { id: 'u1' },
  read: vi.fn(),
  saveList: vi.fn(),
  saveOne: vi.fn(),
}));
// Every service read goes through one mock, so each case sets one answer
const via = vi.hoisted(() => (name: string) => () => m.read(name));

vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({ authLoading: false, user: m.user }),
}));
vi.mock('../../src/lib/supabase', () => ({
  supabase: {},
  getSupabase: async () => ({}),
}));
vi.mock('../../src/services/bookingsService', () => ({
  fetchMyBookings: via('bookings'),
  fetchBookingById: via('booking'),
  fetchBookingHostContact: via('contact'),
}));
vi.mock('../../src/services/offlineBookingsSync', () => ({
  saveBookingListOffline: m.saveList,
  saveBookingOffline: m.saveOne,
}));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: via('studio'),
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyStudioListings: via('listings'),
  fetchMyListingBySlug: via('listing'),
}));
vi.mock('../../src/services/hostGuestsService', () => ({
  fetchHostStudioBookingSummaries: via('summaries'),
  fetchListingBookingsForHost: via('guests'),
  applyHostBookingUpdate: vi.fn(),
}));
vi.mock('../../src/services/notificationsService', () => ({
  fetchMyNotifications: via('notifications'),
  fetchUnreadNotificationCount: via('unread'),
}));
vi.mock('../../src/services/featureFlagsService', () => ({
  fetchFeatureFlags: via('flags'),
}));
vi.mock('../../src/services/paymentQrService', () => ({
  createQrLink: via('qr'),
  qrObjectPath: (reference: string) => reference,
}));

vi.mock('../../src/services/savedListingsService', () => ({
  fetchSavedSlugs: via('saved'),
  addSavedListings: vi.fn(),
  removeSavedListing: vi.fn(),
}));
vi.mock('../../src/store/toast', () => ({
  useToastActions: () => ({ showToast: vi.fn() }),
}));

const { useSavedListingsStore } =
  await import('../../src/store/useSavedListingsStore');
const bookings = await import('../../src/hooks/useGuestBookings');
const host = await import('../../src/lib/hostQueries');
const notifications = await import('../../src/hooks/useNotifications');
const { useHostGuestsLiveList } =
  await import('../../src/components/host/useHostGuestsLiveList');
const { useFeatureFlagsQuery } = await import('../../src/hooks/useFeatureFlag');
const { useQrImageLink } = await import('../../src/hooks/useQrImageLink');

const save = (id: string | null) =>
  id === null
    ? localStorage.clear()
    : localStorage.setItem(
        'sb-x-auth-token',
        JSON.stringify({ access_token: 't', user: { id } }),
      );

const answers: Record<string, unknown> = {
  bookings: { bookings: [], error: null },
  booking: { booking: null, error: null },
  contact: { hostContact: 'line', error: null },
  studio: { studio: null, error: null },
  listings: { studio: null, listings: [], error: null },
  listing: { studio: null, listing: { id: 'l1' }, error: null },
  summaries: { summariesByListingId: {}, error: null },
  guests: { bookings: [], error: null },
  notifications: { notifications: [], error: null },
  unread: { count: 2, error: null },
  flags: { 'ai-schedule-import': true },
  qr: 'https://x.test/qr.png',
  saved: { slugs: [], error: null },
};

const reads: Array<[string, QueryKey, () => unknown]> = [
  [
    'bookings',
    queryKeys.userBookings('u1'),
    () => bookings.useMyBookingsQuery(),
  ],
  [
    'booking',
    queryKeys.userBooking('u1', 'b1'),
    () => bookings.useBookingQuery('b1', {}),
  ],
  [
    'contact',
    queryKeys.bookingHostContact('u1', 'b1'),
    () => bookings.useBookingHostContactQuery('b1', true),
  ],
  [
    'studio',
    queryKeys.hostStudio('u1'),
    () => useQuery(host.hostStudioQuery('u1')),
  ],
  [
    'listings',
    queryKeys.hostListings('u1'),
    () => useQuery(host.hostListingsQuery('u1')),
  ],
  [
    'listing',
    queryKeys.hostListing('u1', 'pottery'),
    () => useQuery(host.hostListingQuery('u1', 'pottery')),
  ],
  [
    'summaries',
    queryKeys.hostBookingSummaries('u1', 's1'),
    () => useQuery(host.hostBookingSummariesQuery('u1', 's1')),
  ],
  [
    'notifications',
    queryKeys.userNotifications('u1'),
    () => notifications.useNotificationsQuery(),
  ],
  [
    'unread',
    queryKeys.userUnreadNotificationCount('u1'),
    () => notifications.useUnreadNotificationCount(),
  ],
  ['flags', queryKeys.featureFlags('u1'), () => useFeatureFlagsQuery()],
  ['saved', queryKeys.userSavedListings('u1'), () => useSavedListingsStore()],
  ['qr', queryKeys.qrLink('u1', 'ref'), () => useQrImageLink('ref')],
];

let root: Root;
let client: ReturnType<typeof createQueryClient>;

async function mount(hook: () => unknown) {
  const Probe = () => {
    hook();
    return null;
  };
  await act(async () =>
    root.render(
      createElement(QueryClientProvider, { client }, createElement(Probe)),
    ),
  );
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  save('u1');
  m.read.mockImplementation(async (name: string) => answers[name]);
  client = createQueryClient();
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
});

describe.each(reads)('the %s read', (name, key, hook) => {
  const state = () => client.getQueryState(key);

  it('stores nothing with another User’s session', async () => {
    save('u2');
    await mount(hook);
    expect(m.read).toHaveBeenCalledWith(name);
    expect(state()).toMatchObject({
      data: undefined,
      error: null,
      fetchStatus: 'idle',
    });
  });

  it.each(['u1', null])('stores the answer for session %s', async (saved) => {
    save(saved);
    await mount(hook);
    expect(state()?.data).toBeDefined();
  });
});

describe('the Guest List reads', () => {
  const live = () =>
    useHostGuestsLiveList({
      slug: 'pottery',
      authLoading: false,
      user: m.user as never,
    });

  it('stores no Listing with another User’s session', async () => {
    save('u2');
    await mount(live);
    expect(
      client.getQueryData(queryKeys.hostListing('u1', 'pottery')),
    ).toBeUndefined();
  });

  it('stores no Booking when the session changes before the answer', async () => {
    m.read.mockImplementation(async (name: string) => {
      if (name === 'guests') save('u2');
      return answers[name];
    });
    await mount(live);
    expect(m.read).toHaveBeenCalledWith('guests');
    expect(
      client.getQueryData(queryKeys.hostGuestBookings('u1', 'l1')),
    ).toBeUndefined();
  });
});

describe('the offline copy', () => {
  it.each([
    ['list', () => bookings.useMyBookingsQuery(), m.saveList],
    ['Ticket', () => bookings.useBookingQuery('b1', {}), m.saveOne],
  ])('is not written from the %s of another User', async (_n, hook, write) => {
    save('u2');
    await mount(hook);
    expect(write).not.toHaveBeenCalled();
  });
});
