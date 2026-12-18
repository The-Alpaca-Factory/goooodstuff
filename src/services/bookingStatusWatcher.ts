import type { QueryCache } from '@tanstack/react-query';
import { isUserScopedKey, userIdOfKey } from '../lib/queryKeys';
import type { FunnelEvents } from './funnelEvents';

interface SeenBooking {
  id: string;
  dbStatus: string;
  guestUserId?: string | null;
}

function isSeenBooking(value: unknown): value is SeenBooking {
  if (!value || typeof value !== 'object') return false;
  const { id, dbStatus } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof dbStatus === 'string';
}

// Every Booking the Guest's reads return (the list and a single Booking) passes through here
export function watchBookingStatuses(
  cache: QueryCache,
  events: FunnelEvents,
  getUserId: () => string | null,
): () => void {
  return cache.subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    const { queryKey, state } = event.query;
    const userId = getUserId();
    if (
      !userId ||
      !isUserScopedKey(queryKey) ||
      userIdOfKey(queryKey) !== userId ||
      queryKey[2] !== 'bookings'
    ) {
      return;
    }
    const rows = Array.isArray(state.data) ? state.data : [state.data];
    for (const row of rows) {
      // A Host or admin can read a Guest's Booking by id; only the Guest's own browser reports it
      if (isSeenBooking(row) && row.guestUserId === userId) {
        events.bookingSeen({ id: row.id, status: row.dbStatus });
      }
    }
  });
}
