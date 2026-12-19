import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '../store/auth';
import { queryKeys } from '../lib/queryKeys';
import { isStandaloneDisplay } from '../utils/displayMode';
import { createForegroundRefresh } from '../utils/foregroundRefresh';

// Standalone mode has no reload button. Only mounted queries refetch, and their data stays on screen, so no page loader shows.
export function ForegroundRefresh() {
  const queryClient = useQueryClient();
  const { user } = useAuthSession();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId || !isStandaloneDisplay()) return;
    const onForeground = createForegroundRefresh(() => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.userBookings(userId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.hostGuestScope(userId),
      });
    });
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onForeground();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [queryClient, userId]);

  return null;
}
