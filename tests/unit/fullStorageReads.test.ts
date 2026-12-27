// @vitest-environment jsdom
// Real auth-js with full storage: the session is in memory and an old one of another User stays readable (#842).
// Its own file: auth-js tests storage once and remembers the result.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import {
  QueryClientProvider,
  useQuery,
  type QueryKey,
} from '@tanstack/react-query';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

vi.hoisted(() => vi.stubEnv('VITE_SUPABASE_URL', 'https://full.supabase.co'));
vi.hoisted(() => vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon'));

const answers = vi.hoisted(
  () =>
    ({
      bookings: { bookings: [], error: null },
      contact: { hostContact: 'new contact', error: null },
      studio: { studio: null, error: null },
      listings: { studio: null, listings: [], error: null },
      saved: { slugs: [], error: null },
    }) as Record<string, unknown>,
);
const via = vi.hoisted(() => (name: string) => async () => answers[name]);

vi.mock('../../src/store/auth', () => ({
  useAuthSession: () => ({ authLoading: false, user: { id: 'me' } }),
}));
vi.mock('../../src/services/bookingsService', () => ({
  fetchMyBookings: via('bookings'),
  fetchBookingHostContact: via('contact'),
}));
vi.mock('../../src/services/studioService', () => ({
  fetchMyStudio: via('studio'),
}));
vi.mock('../../src/services/hostListingsService', () => ({
  fetchMyStudioListings: via('listings'),
}));
vi.mock('../../src/services/savedListingsService', () => ({
  fetchSavedSlugs: via('saved'),
  addSavedListings: vi.fn(),
  removeSavedListing: vi.fn(),
}));
vi.mock('../../src/store/toast', () => ({
  useToastActions: () => ({ showToast: vi.fn() }),
}));

const KEY = 'sb-full-auth-token';
let full = true;
const writes: string[] = [];
const items = new Map<string, string>([
  [KEY, JSON.stringify({ access_token: 'old', user: { id: 'other' } })],
]);

beforeAll(async () => {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      writes.push(key);
      if (full) throw new DOMException('full', 'QuotaExceededError');
      items.set(key, value);
    },
    removeItem: (key: string) => void items.delete(key),
  });
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(
        JSON.stringify({
          access_token: `x.${btoa(JSON.stringify({ sub: 'me' }))}.sig`,
          refresh_token: 'r',
          token_type: 'bearer',
          expires_in: 3600,
          user: { id: 'me', aud: 'authenticated' },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
  );
  const { supabase } = await import('../../src/lib/supabase');
  const { error } = await supabase.auth.signInWithPassword({
    email: 'a@b.test',
    password: 'x',
  });
  expect(error).toBeNull();
  writes.length = 0;
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function read(key: QueryKey, hook: () => unknown) {
  const client = createQueryClient();
  const root = createRoot(document.createElement('div'));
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
  const data = client.getQueryData(key);
  await act(async () => root.unmount());
  client.clear();
  return data;
}

const bookings = await import('../../src/hooks/useGuestBookings');
const host = await import('../../src/lib/hostQueries');
const { useSavedListingsStore } =
  await import('../../src/store/useSavedListingsStore');

const reads: Array<[string, QueryKey, () => unknown]> = [
  [
    'My Bookings',
    queryKeys.userBookings('me'),
    () => bookings.useMyBookingsQuery(),
  ],
  [
    'Profile saved Listings',
    queryKeys.userSavedListings('me'),
    () => useSavedListingsStore(),
  ],
  [
    'Host Studio',
    queryKeys.hostStudio('me'),
    () => useQuery(host.hostStudioQuery('me')),
  ],
  [
    'Host Listings',
    queryKeys.hostListings('me'),
    () => useQuery(host.hostListingsQuery('me')),
  ],
];

describe.each([
  ['while the storage is full', true],
  // auth-js stays in memory, so the old saved session still names nobody
  ['after the storage frees up', false],
])('the signed-in User %s', (_name, stillFull) => {
  it.each(reads)('loads %s', async (_read, key, hook) => {
    full = stillFull;
    expect(await read(key, hook)).toBeDefined();
  });

  it('gets the new Host Contact in the offline copy', async () => {
    full = stillFull;
    const { saveBookingOffline, resetHostContactThrottle } =
      await vi.importActual<
        typeof import('../../src/services/offlineBookingsSync')
      >('../../src/services/offlineBookingsSync');
    resetHostContactThrottle();
    const applyOne = vi.fn(async () => undefined);
    const booking = {
      id: 'b1',
      source: 'supabase',
      dbStatus: 'confirmed',
      endsAt: '2999-01-01T00:00:00Z',
    };
    await saveBookingOffline(
      'me',
      'b1',
      booking as never,
      {
        read: async () => null,
        applyOne,
      } as never,
    );
    expect(applyOne).toHaveBeenCalledWith(
      'me',
      'b1',
      expect.objectContaining({ hostContact: 'new contact' }),
    );
  });
});

it('writes no storage test for a read', async () => {
  writes.length = 0;
  await read(reads[0][1], reads[0][2]);
  expect(writes).toEqual([]);
});
