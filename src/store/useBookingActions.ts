import { useCallback } from 'react';
import type { Booking, CreateBookingInput } from '../types';
import { buildBooking } from './bookingBuilders';
import type { SetPersistedState, StoreActionRefs } from './storeActionDeps';

interface Params extends Pick<StoreActionRefs, 'stateRef'> {
  setState: SetPersistedState;
}

export function useBookingActions({ setState, stateRef }: Params) {
  const toggleSave = useCallback(
    (slug: string): boolean => {
      let added = false;
      setState((prev) => {
        const exists = prev.savedSlugs.includes(slug);
        added = !exists;
        const savedSlugs = exists
          ? prev.savedSlugs.filter((s) => s !== slug)
          : [...prev.savedSlugs, slug];
        return { ...prev, savedSlugs };
      });
      return added;
    },
    [setState],
  );

  const createBooking = useCallback(
    (data: CreateBookingInput): Booking => {
      const newBooking = buildBooking(
        data,
        stateRef.current.profile.name || 'Guest',
      );
      setState((prev) => ({
        ...prev,
        bookings: [newBooking, ...prev.bookings],
      }));
      return newBooking;
    },
    [setState, stateRef],
  );

  const cancelBooking = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === id ? { ...b, status: 'cancelled' } : b,
        ),
      }));
    },
    [setState],
  );

  const checkInBooking = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === id
            ? {
                ...b,
                status: 'completed',
                checkedIn: true,
                checkedInAt: new Date().toISOString(),
              }
            : b,
        ),
      }));
    },
    [setState],
  );

  return {
    toggleSave,
    createBooking,
    cancelBooking,
    checkInBooking,
  };
}
