import { useEffect, useState } from 'react';
import { offlineBookings, type OfflineCopy } from '../lib/offlineBookings';

// Reads the saved copy of this User's upcoming Bookings while `enabled`. `loading` is true until the first read ends.
export function useOfflineCopy(
  userId: string | null,
  enabled: boolean,
): { copy: OfflineCopy | null; loading: boolean } {
  const [read, setRead] = useState<{
    userId: string;
    copy: OfflineCopy | null;
  } | null>(null);

  useEffect(() => {
    if (!enabled || !userId) return;
    let cancelled = false;
    void offlineBookings.read(userId).then((copy) => {
      if (!cancelled) setRead({ userId, copy });
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, userId]);

  const current = read && read.userId === userId ? read.copy : null;
  const loading = enabled && userId !== null && read?.userId !== userId;
  return { copy: current, loading };
}
