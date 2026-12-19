import { describe, expect, it } from 'vitest';
import {
  OFFLINE_RETENTION_MS,
  createOfflineBookingsStore,
  type CopyBackend,
  type OfflineBooking,
  type OfflineCopy,
} from '../../src/lib/offlineBookings';

function memoryBackend(): CopyBackend & {
  value: OfflineCopy | null;
  fail: boolean;
} {
  const b = {
    value: null as OfflineCopy | null,
    fail: false,
    async read() {
      if (b.fail) throw new Error('no idb');
      return b.value;
    },
    async write(copy: OfflineCopy) {
      if (b.fail) throw new Error('no idb');
      b.value = copy;
    },
    async remove() {
      if (b.fail) throw new Error('no idb');
      b.value = null;
    },
  };
  return b;
}

const NOW = Date.parse('2026-12-20T10:00:00Z');
const booking = (
  id: string,
  over: Partial<OfflineBooking> = {},
): OfflineBooking => ({
  id,
  ticketCode: `GS-${id}`,
  dbStatus: 'confirmed',
  activitySlug: 'pottery',
  activityTitle: 'Pottery',
  activityImage: 'https://x/y.jpg',
  category: 'Craft',
  neighborhood: 'Ari',
  meetingPoint: 'Soi Ari 4',
  mapUrl: null,
  hostName: 'Studio',
  hostContact: null,
  durationLabel: '2 hrs',
  startsAt: '2026-12-22T03:00:00Z',
  endsAt: '2026-12-22T05:00:00Z',
  adults: 1,
  youths: 0,
  savedAt: NOW,
  ...over,
});

function setup() {
  const backend = memoryBackend();
  let now = NOW;
  const store = createOfflineBookingsStore(backend, () => now);
  store.setActiveUser('u1');
  return { backend, store, setNow: (n: number) => (now = n) };
}

describe('offline bookings store', () => {
  it('saves and reads the copy for its owner', async () => {
    const { store } = setup();
    await store.replaceAll('u1', [booking('a')]);
    expect((await store.read('u1'))?.bookings.map((b) => b.id)).toEqual(['a']);
  });

  it('replaces the whole copy, so a cancelled Booking does not stay', async () => {
    const { store } = setup();
    await store.replaceAll('u1', [booking('a'), booking('b')]);
    await store.replaceAll('u1', [booking('b')]);
    expect((await store.read('u1'))?.bookings.map((b) => b.id)).toEqual(['b']);
  });

  it('keeps only pending and confirmed Bookings', async () => {
    const { store } = setup();
    await store.replaceAll('u1', [
      booking('a'),
      booking('c', { dbStatus: 'cancelled' as never }),
    ]);
    expect((await store.read('u1'))?.bookings).toHaveLength(1);
  });

  it('applyOne adds, updates and removes one Booking', async () => {
    const { store } = setup();
    await store.replaceAll('u1', [booking('a')]);
    await store.applyOne('u1', 'b', booking('b'));
    await store.applyOne('u1', 'a', null);
    expect((await store.read('u1'))?.bookings.map((b) => b.id)).toEqual(['b']);
  });

  it('gives nothing to another User and deletes the copy', async () => {
    const { store, backend } = setup();
    await store.replaceAll('u1', [booking('a')]);
    expect(await store.read('u2')).toBeNull();
    expect(backend.value).toBeNull();
  });

  it('reconcile drops a copy of another User or of nobody', async () => {
    const { store, backend } = setup();
    await store.replaceAll('u1', [booking('a')]);
    await store.reconcile('u1');
    expect(backend.value).not.toBeNull();
    await store.reconcile('u2');
    expect(backend.value).toBeNull();
    await store.replaceAll('u2', []);
    store.setActiveUser('u1');
    await store.replaceAll('u1', [booking('a')]);
    await store.reconcile(null);
    expect(backend.value).toBeNull();
  });

  it('clear deletes the copy, and a save that ends later does not bring it back', async () => {
    const { store, backend } = setup();
    await store.replaceAll('u1', [booking('a')]);
    await store.clear();
    expect(backend.value).toBeNull();
    await store.replaceAll('u1', [booking('a')]);
    await store.applyOne('u1', 'a', booking('a'));
    expect(backend.value).toBeNull();
  });

  it('drops a Booking 24 hours after its Session ends', async () => {
    const { store, setNow } = setup();
    await store.replaceAll('u1', [booking('a')]);
    const end = Date.parse('2026-12-22T05:00:00Z');
    setNow(end + OFFLINE_RETENTION_MS - 1000);
    expect((await store.read('u1'))?.bookings).toHaveLength(1);
    setNow(end + OFFLINE_RETENTION_MS + 1000);
    expect((await store.read('u1'))?.bookings).toHaveLength(0);
  });

  it('never rejects when the storage fails', async () => {
    const { store, backend } = setup();
    backend.fail = true;
    await expect(
      store.replaceAll('u1', [booking('a')]),
    ).resolves.toBeUndefined();
    await expect(store.read('u1')).resolves.toBeNull();
    await expect(store.clear()).resolves.toBeUndefined();
  });
});
