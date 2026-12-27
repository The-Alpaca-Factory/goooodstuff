// Offline copy of one User's upcoming Bookings (#447). It holds only what a Ticket needs on the day: no Transfer Slip path, signed URL, guest note, guest name, contact or price.
// Not Cache Storage and not goooodstuff_poc_v1 (ADR 0015): the copy belongs to one User and must be easy to delete.
import type { DbBookingStatus } from '../services/bookingsService';
import type {
  ListingCategory,
  SelectedBookingOption,
} from '../../shared/types';

export const OFFLINE_RETENTION_MS = 24 * 60 * 60 * 1000;

export type OfflineBookingStatus = Extract<
  DbBookingStatus,
  'pending_verification' | 'confirmed'
>;

export interface OfflineBooking {
  id: string;
  ticketCode: string;
  dbStatus: OfflineBookingStatus;
  activitySlug: string;
  activityTitle: string;
  activityImage: string;
  category: ListingCategory;
  customCategoryLabel?: string;
  neighborhood: string;
  meetingPoint: string;
  mapUrl: string | null;
  hostName: string;
  hostContact: string | null;
  durationLabel: string;
  startsAt: string;
  endsAt: string;
  adults: number;
  youths: number;
  selectedOptions?: SelectedBookingOption[];
  savedAt: number;
}

export interface OfflineCopy {
  userId: string;
  // Time of the last write: it dates an empty copy
  savedAt: number;
  bookings: OfflineBooking[];
}

export interface CopyBackend {
  read(): Promise<OfflineCopy | null>;
  write(copy: OfflineCopy): Promise<void>;
  remove(): Promise<void>;
}

export function isOfflineStatus(
  status: DbBookingStatus,
): status is OfflineBookingStatus {
  return status === 'pending_verification' || status === 'confirmed';
}

function isExpired(booking: OfflineBooking, now: number): boolean {
  const end = Date.parse(booking.endsAt);
  return Number.isFinite(end) && end + OFFLINE_RETENTION_MS < now;
}

// Every method resolves and never rejects: a store that cannot run (no IndexedDB, private mode) leaves the online pages as they were.
export function createOfflineBookingsStore(
  backend: CopyBackend,
  now: () => number = Date.now,
) {
  let queue: Promise<unknown> = Promise.resolve();
  let activeUserId: string | null = null;

  // Writes run one at a time, so a read-modify-write cannot lose another write
  function enqueue<T>(task: () => Promise<T>, fallback: T): Promise<T> {
    const run = queue.then(task, task).catch(() => fallback);
    queue = run;
    return run;
  }

  const prune = (bookings: OfflineBooking[]) =>
    bookings.filter((b) => !isExpired(b, now()));

  async function readOwned(userId: string): Promise<OfflineCopy | null> {
    const copy = await backend.read();
    if (!copy) return null;
    if (copy.userId !== userId) {
      await backend.remove();
      return null;
    }
    const bookings = prune(copy.bookings);
    if (bookings.length === copy.bookings.length) return copy;
    const pruned = { ...copy, bookings };
    await backend.write(pruned);
    return pruned;
  }

  return {
    // Only the signed-in User may write: a save that finishes after a sign-out must not bring the copy back
    setActiveUser(userId: string | null) {
      activeUserId = userId;
    },

    read(userId: string): Promise<OfflineCopy | null> {
      return enqueue(() => readOwned(userId), null);
    },

    // An online load of My Bookings: the copy becomes exactly this list, so a cancelled Booking does not stay
    replaceAll(userId: string, bookings: OfflineBooking[]): Promise<void> {
      return enqueue(async () => {
        if (activeUserId !== userId) return;
        await backend.write({
          userId,
          savedAt: now(),
          bookings: prune(bookings.filter((b) => isOfflineStatus(b.dbStatus))),
        });
      }, undefined);
    },

    // An online load of one Ticket: a Booking that is no longer upcoming leaves the copy
    applyOne(
      userId: string,
      bookingId: string,
      booking: OfflineBooking | null,
    ): Promise<void> {
      return enqueue(async () => {
        if (activeUserId !== userId) return;
        const copy = (await readOwned(userId)) ?? {
          userId,
          savedAt: now(),
          bookings: [],
        };
        const others = copy.bookings.filter((b) => b.id !== bookingId);
        const keep =
          booking &&
          isOfflineStatus(booking.dbStatus) &&
          !isExpired(booking, now())
            ? [...others, booking]
            : others;
        if (keep.length === copy.bookings.length && !booking) return;
        await backend.write({ userId, savedAt: now(), bookings: keep });
      }, undefined);
    },

    // The copy stays only for the User that is signed in (or whose saved session waits for a connection); expired Bookings go too
    reconcile(userId: string | null): Promise<void> {
      return enqueue(async () => {
        if (userId === null) {
          await backend.remove();
          return;
        }
        await readOwned(userId);
      }, undefined);
    },

    clear(): Promise<void> {
      activeUserId = null;
      return enqueue(() => backend.remove(), undefined);
    },
  };
}

export type OfflineBookingsStore = ReturnType<
  typeof createOfflineBookingsStore
>;

const DB_NAME = 'goooodstuff_offline';
const STORE_NAME = 'copy';
const RECORD_KEY = 'bookings';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB is blocked'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const request = run(tx.objectStore(STORE_NAME));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const indexedDbBackend: CopyBackend = {
  async read() {
    const value = await withStore('readonly', (s) => s.get(RECORD_KEY));
    return (value as OfflineCopy | undefined) ?? null;
  },
  async write(copy) {
    await withStore('readwrite', (s) => s.put(copy, RECORD_KEY));
  },
  async remove() {
    await withStore('readwrite', (s) => s.delete(RECORD_KEY));
  },
};

export const offlineBookings: OfflineBookingsStore =
  createOfflineBookingsStore(indexedDbBackend);
