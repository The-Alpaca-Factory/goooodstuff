import { track } from './analytics';
import type { BookingActions } from './bookingActions';

const KEY = 'goooodstuff_funnel_v1';
const MAX_BOOKINGS = 100;

// Booking id -> last Status seen on this device, plus the Booking ids already reported as confirmed
interface FunnelMemory {
  statuses: Record<string, string>;
  confirmed: string[];
}

export interface FunnelEvents {
  // A Booking the Guest just made that is already Confirmed (a Free Booking)
  bookingMade(booking: { id: string; status: string }): void;
  // A Booking read from the server; reports a change to Confirmed that this device saw happen
  bookingSeen(booking: { id: string; status: string }): void;
  bookingCancelled(): void;
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function read(storage: Storage | null): FunnelMemory {
  try {
    const parsed = JSON.parse(storage?.getItem(KEY) ?? 'null') as Partial<
      Record<keyof FunnelMemory, unknown>
    > | null;
    const statuses =
      parsed?.statuses && typeof parsed.statuses === 'object'
        ? (parsed.statuses as Record<string, string>)
        : {};
    const confirmed = Array.isArray(parsed?.confirmed)
      ? parsed.confirmed.filter((id): id is string => typeof id === 'string')
      : [];
    return { statuses, confirmed };
  } catch {
    return { statuses: {}, confirmed: [] };
  }
}

function write(storage: Storage | null, memory: FunnelMemory) {
  try {
    const ids = Object.keys(memory.statuses);
    for (const id of ids.slice(0, Math.max(0, ids.length - MAX_BOOKINGS))) {
      delete memory.statuses[id];
    }
    memory.confirmed = memory.confirmed.slice(-MAX_BOOKINGS);
    storage?.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Without storage an event can repeat; analytics must never affect the app
  }
}

export function createFunnelEvents(
  send: typeof track = track,
  storage: Storage | null = defaultStorage(),
): FunnelEvents {
  function confirm(
    memory: FunnelMemory,
    booking: { id: string; status: string },
  ) {
    if (memory.confirmed.includes(booking.id)) return;
    memory.confirmed.push(booking.id);
    send('booking_confirmed');
  }

  return {
    bookingMade(booking) {
      const memory = read(storage);
      const previous = memory.statuses[booking.id];
      delete memory.statuses[booking.id];
      memory.statuses[booking.id] = booking.status;
      // A repeat request returns the Booking already made; it is not a new confirmation
      if (booking.status === 'confirmed' && previous === undefined) {
        confirm(memory, booking);
      }
      write(storage, memory);
    },

    bookingSeen(booking) {
      const memory = read(storage);
      const previous = memory.statuses[booking.id];
      if (previous === booking.status) return;
      delete memory.statuses[booking.id];
      memory.statuses[booking.id] = booking.status;
      // A Booking first seen as Confirmed was confirmed before this device knew it, so it is not reported
      if (booking.status === 'confirmed' && previous !== undefined) {
        confirm(memory, booking);
      }
      write(storage, memory);
    },

    bookingCancelled() {
      send('booking_cancelled', { cancelled_by: 'guest' });
    },
  };
}

// The one place Booking events are sent: every Booking command goes through the Booking actions interface
export function withFunnelEvents(
  actions: BookingActions,
  events: FunnelEvents,
): BookingActions {
  return {
    ...actions,

    async createFree(params) {
      const result = await actions.createFree(params);
      if (!result.error && result.booking) {
        events.bookingMade({
          id: result.booking.id,
          status: result.booking.status,
        });
      }
      return result;
    },

    async createPaid(input) {
      const result = await actions.createPaid(input);
      if (!result.error && result.booking) {
        events.bookingMade({
          id: result.booking.id,
          status: result.booking.status,
        });
      }
      return result;
    },

    async cancel(bookingId) {
      const result = await actions.cancel(bookingId);
      if (!result.error && result.booking) events.bookingCancelled();
      return result;
    },
  };
}
