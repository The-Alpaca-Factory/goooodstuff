import { describe, expect, it, vi } from 'vitest';
import {
  createOfflineBookingsStore,
  type CopyBackend,
  type OfflineCopy,
} from '../../src/lib/offlineBookings';
import {
  mapDbBookingToLiveBooking,
  type DbBookingRow,
  type LiveBooking,
} from '../../src/services/bookingsService';
import { makeBooking } from './fixtures';

const sync = await vi.importActual<
  typeof import('../../src/services/offlineBookingsSync')
>('../../src/services/offlineBookingsSync');

const NOW = Date.parse('2026-12-20T10:00:00Z');

function live(id: string, over: Partial<LiveBooking> = {}): LiveBooking {
  return {
    ...makeBooking({ id, guestName: 'Secret Guest', guestNote: 'allergic' }),
    source: 'supabase',
    sessionId: 's1',
    listingId: 'l1',
    studioId: 'st1',
    startsAt: '2026-12-22T03:00:00Z',
    endsAt: '2026-12-22T05:00:00Z',
    dbStatus: 'confirmed',
    dbPaymentMethod: 'promptpay',
    cancellationPolicySnapshot: 'non_refundable',
    transferSlipPath: 'slips/secret-path.png',
    guestContact: '0812345678',
    mapUrl: 'https://maps.example/x',
    ...over,
  };
}

function setup() {
  sync.resetHostContactThrottle();
  let value: OfflineCopy | null = null;
  const backend: CopyBackend = {
    read: async () => value,
    write: async (c) => void (value = c),
    remove: async () => void (value = null),
  };
  const store = createOfflineBookingsStore(backend, () => NOW);
  store.setActiveUser('u1');
  const contact = vi.fn(async (id: string) => ({
    hostContact: `line-${id}`,
    error: null,
  }));
  return { store, contact, get: () => value };
}

describe('saving the offline copy', () => {
  it('holds no Transfer Slip path, signed URL, guest note, name, contact or price', async () => {
    const { store, contact, get } = setup();
    await sync.saveBookingListOffline(
      'u1',
      [live('a')],
      store,
      contact,
      () => NOW,
    );
    const text = JSON.stringify(get());
    for (const secret of [
      'secret-path',
      'allergic',
      'Secret Guest',
      '0812345678',
      'signed',
      'Token',
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(Object.keys(get()!.bookings[0]).sort()).toMatchSnapshot();
  });

  it('keeps ticket code, status, title, time, seats, meeting point, map link and Host Contact', async () => {
    const { store, contact, get } = setup();
    await sync.saveBookingListOffline(
      'u1',
      [live('a')],
      store,
      contact,
      () => NOW,
    );
    expect(get()!.bookings[0]).toMatchObject({
      ticketCode: 'GS-1',
      dbStatus: 'confirmed',
      activityTitle: 'Wheel Pottery',
      startsAt: '2026-12-22T03:00:00Z',
      adults: 2,
      meetingPoint: 'Ari BTS',
      mapUrl: 'https://maps.example/x',
      hostContact: 'line-a',
    });
  });

  it('removes a Booking that the server now shows as cancelled', async () => {
    const { store, contact, get } = setup();
    await sync.saveBookingListOffline(
      'u1',
      [live('a')],
      store,
      contact,
      () => NOW,
    );
    await sync.saveBookingOffline(
      'u1',
      'a',
      live('a', { dbStatus: 'cancelled' }),
      store,
      contact,
      () => NOW,
    );
    expect(get()!.bookings).toEqual([]);
  });

  it('keeps the earlier Host Contact when the read fails', async () => {
    const { store, contact, get } = setup();
    await sync.saveBookingListOffline(
      'u1',
      [live('a')],
      store,
      contact,
      () => NOW,
    );
    const failing = vi.fn(async () => ({ hostContact: null, error: 'x' }));
    await sync.saveBookingListOffline(
      'u1',
      [live('a')],
      store,
      failing,
      () => NOW + 10 * 60_000,
    );
    expect(get()!.bookings[0].hostContact).toBe('line-a');
  });

  it('does not save for a User who signed out meanwhile', async () => {
    const { store, contact, get } = setup();
    await store.clear();
    await sync.saveBookingListOffline(
      'u1',
      [live('a')],
      store,
      contact,
      () => NOW,
    );
    expect(get()).toBeNull();
  });

  it('rebuilds a Ticket for the QR from the copy', async () => {
    const { store, contact, get } = setup();
    await sync.saveBookingListOffline(
      'u1',
      [live('a')],
      store,
      contact,
      () => NOW,
    );
    const rebuilt = sync.fromOfflineBooking(get()!.bookings[0]);
    expect(rebuilt.ticketCode).toBe('GS-1');
    expect(rebuilt.guestName).toBe('');
    expect(rebuilt.transferSlipPath).toBeUndefined();
  });

  it('gives an old copy the Session length on the next sync', async () => {
    const { store, contact, get } = setup();
    const save = (booking: LiveBooking) =>
      sync.saveBookingListOffline('u1', [booking], store, contact, () => NOW);
    await save(live('a', { durationLabel: '2 hrs' }));
    const read = mapDbBookingToLiveBooking({
      id: 'a',
      status: 'confirmed',
      session: {
        starts_at: '2026-12-22T03:00:00Z',
        ends_at: '2026-12-22T06:30:00Z',
      },
      listing: { duration_hours: 2 },
    } as DbBookingRow);
    await save(read);
    expect(get()!.bookings[0].durationLabel).toBe('3.5 hrs');
    expect(sync.fromOfflineBooking(get()!.bookings[0]).durationLabel).toBe(
      '3.5 hrs',
    );
  });

  it('does not ask for the contact of an expired Booking', async () => {
    const { store, contact } = setup();
    const ended = live('old', {
      startsAt: '2026-12-18T03:00:00Z',
      endsAt: '2026-12-18T05:00:00Z',
    });
    await sync.saveBookingListOffline('u1', [ended], store, contact, () => NOW);
    expect(contact).not.toHaveBeenCalled();
  });

  it('does not ask again within 5 minutes, also when the contact is empty', async () => {
    const { store, get } = setup();
    const empty = vi.fn(async () => ({ hostContact: null, error: null }));
    await sync.saveBookingListOffline(
      'u1',
      [live('z')],
      store,
      empty,
      () => NOW,
    );
    await sync.saveBookingListOffline(
      'u1',
      [live('z')],
      store,
      empty,
      () => NOW + 60_000,
    );
    expect(empty).toHaveBeenCalledTimes(1);
    expect(get()!.bookings[0].hostContact).toBeNull();
    await sync.saveBookingListOffline(
      'u1',
      [live('z')],
      store,
      empty,
      () => NOW + 6 * 60_000,
    );
    expect(empty).toHaveBeenCalledTimes(2);
  });
});

describe('a Host Contact read with another User’s session (#801)', () => {
  it('keeps the contact that the copy held', async () => {
    const { store, contact, get } = setup();
    const save = () =>
      sync.saveBookingListOffline('u1', [live('a')], store, contact, () => NOW);
    await save();
    sync.resetHostContactThrottle();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubGlobal('window', {
      localStorage: { getItem: () => '{"user":{"id":"u2"}}' },
    });
    contact.mockResolvedValueOnce({ hostContact: null as never, error: null });
    await save();
    expect(contact).toHaveBeenCalledTimes(2);
    expect(get()!.bookings[0].hostContact).toBe('line-a');
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
});
