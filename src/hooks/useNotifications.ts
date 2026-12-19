import { useQuery } from '@tanstack/react-query';
import { useAuthSession } from '../store/auth';
import { queryKeys } from '../lib/queryKeys';
import { unwrapService } from '../lib/queryResult';
import {
  fetchMyNotifications,
  fetchUnreadNotificationCount,
} from '../services/notificationsService';

export const UNREAD_COUNT_POLL_MS = 60_000;

export function useNotificationsQuery() {
  const { authLoading, user } = useAuthSession();
  const userId = user?.id ?? null;
  return useQuery({
    queryKey: queryKeys.userNotifications(userId ?? ''),
    queryFn: async () =>
      (await unwrapService(fetchMyNotifications())).notifications,
    enabled: !authLoading && userId !== null,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

// No Realtime in this app: the count refetches on focus and polls while a page with the bell is mounted
export function useUnreadNotificationCount() {
  const { authLoading, user } = useAuthSession();
  const userId = user?.id ?? null;
  return useQuery({
    queryKey: queryKeys.userUnreadNotificationCount(userId ?? ''),
    queryFn: async () =>
      (await unwrapService(fetchUnreadNotificationCount())).count,
    enabled: !authLoading && userId !== null,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: UNREAD_COUNT_POLL_MS,
  });
}
