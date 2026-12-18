import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '../store/auth';
import { createFunnelEvents } from '../services/funnelEvents';
import { watchBookingStatuses } from '../services/bookingStatusWatcher';

export function BookingFunnelTracker() {
  const queryClient = useQueryClient();
  const { user } = useAuthSession();
  const userId = user?.id ?? null;
  useEffect(
    () =>
      watchBookingStatuses(
        queryClient.getQueryCache(),
        createFunnelEvents(),
        () => userId,
      ),
    [queryClient, userId],
  );
  return null;
}
