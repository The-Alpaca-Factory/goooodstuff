// The saver must not ask for a Host Contact after the session ended (#823).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createOfflineBookingsStore,
  type CopyBackend,
  type OfflineCopy,
} from '../../src/lib/offlineBookings';
import type { LiveBooking } from '../../src/services/bookingsService';
import { makeBooking } from './fixtures';

const getSession = vi.fn();
vi.mock('../../src/lib/supabase', () => ({
  supabase: { auth: { getSession } },
}));
const fetchBookingHostContact = vi.fn(async () => ({
  hostContact: 'line-new',
  error: null,
}));
vi.mock('../../src/services/bookingsService', () => ({
  fetchBookingHostContact,
}));

const sync = await vi.importActual<
  typeof import('../../src/services/offlineBookingsSync')
>('../../src/services/offlineBookingsSync');

const NOW = Date.parse('2026-12-20T10:00:00Z');
const booking = {
  ...makeBooking({ id: 'a' }),
  source: 'supabase',
  startsAt: '2026-12-22T03:00:00Z',
  endsAt: '2026-12-22T05:00:00Z',
  dbStatus: 'confirmed',
} as LiveBooking;

async function save() {
  let value: OfflineCopy | null = null;
  const backend: CopyBackend = {
    read: async () => value,
    write: async (c) => void (value = c),
    remove: async () => void (value = null),
  };
  const store = createOfflineBookingsStore(backend, () => NOW);
  store.setActiveUser('u1');
  await sync.saveBookingListOffline(
    'u1',
    [booking],
    store,
    undefined,
    () => NOW,
  );
  return (value as OfflineCopy | null)?.bookings[0];
}

// Blocked storage: no stored User, so only the client knows about the session
beforeEach(() => {
  sync.resetHostContactThrottle();
  fetchBookingHostContact.mockClear();
});

describe('the Host Contact of the offline copy', () => {
  it('is read for the signed-in User', async () => {
    getSession.mockResolvedValue({
      data: { session: { user: { id: 'u1' } } },
    });
    expect((await save())?.hostContact).toBe('line-new');
  });

  it.each([
    ['the session ended', null],
    ['another User holds the session', { user: { id: 'u2' } }],
  ])('is not asked for when %s', async (_name, session) => {
    getSession.mockResolvedValue({ data: { session } });
    expect((await save())?.hostContact).toBeNull();
    expect(fetchBookingHostContact).not.toHaveBeenCalled();
  });
});
