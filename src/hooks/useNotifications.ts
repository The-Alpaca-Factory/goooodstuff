import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '../store/auth';
import { queryKeys } from '../lib/queryKeys';
import { unwrapService } from '../lib/queryResult';
import {
  fetchMyNotifications,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationsService';
import type { NotificationItem } from '../utils/notificationText';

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

interface Snapshot {
  list: NotificationItem[] | undefined;
  count: number | undefined;
}

// Updates the list and the count at once; onError restores the snapshot
export function useMarkNotificationsRead(onFailure: (message: string) => void) {
  const queryClient = useQueryClient();
  const { user } = useAuthSession();
  const userId = user?.id ?? '';
  const listKey = queryKeys.userNotifications(userId);
  const countKey = queryKeys.userUnreadNotificationCount(userId);

  const optimistic = async (
    apply: (list: NotificationItem[]) => NotificationItem[],
    clearAll = false,
  ) => {
    await queryClient.cancelQueries({
      queryKey: queryKeys.userNotificationsScope(userId),
    });
    const snapshot: Snapshot = {
      list: queryClient.getQueryData<NotificationItem[]>(listKey),
      count: queryClient.getQueryData<number>(countKey),
    };
    if (snapshot.list) {
      const next = apply(snapshot.list);
      queryClient.setQueryData(listKey, next);
      if (clearAll) {
        // The list holds at most 50 rows, so it cannot tell how many are unread
        queryClient.setQueryData(countKey, 0);
      } else if (snapshot.count !== undefined) {
        const cleared = unreadOf(snapshot.list) - unreadOf(next);
        queryClient.setQueryData(
          countKey,
          Math.max(0, snapshot.count - cleared),
        );
      }
    }
    return snapshot;
  };

  const rollback = (snapshot: Snapshot | undefined) => {
    if (!snapshot) return;
    queryClient.setQueryData(listKey, snapshot.list);
    queryClient.setQueryData(countKey, snapshot.count);
  };

  const settle = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.userNotificationsScope(userId),
    });

  const markOne = useMutation({
    mutationFn: async (id: string) => unwrapService(markNotificationRead(id)),
    onMutate: (id: string) => {
      const readAt = new Date().toISOString();
      return optimistic((list) =>
        list.map((item) =>
          item.id === id && item.readAt === null ? { ...item, readAt } : item,
        ),
      );
    },
    onError: (_error, _id, snapshot) => {
      rollback(snapshot);
      onFailure('Could not mark the notification as read. Please try again.');
    },
    onSettled: settle,
  });

  const markAll = useMutation({
    mutationFn: async () => unwrapService(markAllNotificationsRead()),
    onMutate: () => {
      const readAt = new Date().toISOString();
      return optimistic(
        (list) =>
          list.map((item) =>
            item.readAt === null ? { ...item, readAt } : item,
          ),
        true,
      );
    },
    onError: (_error, _vars, snapshot) => {
      rollback(snapshot);
      onFailure('Could not mark all notifications as read. Please try again.');
    },
    onSettled: settle,
  });

  return { markOne, markAll };
}

function unreadOf(list: NotificationItem[]): number {
  return list.filter((item) => item.readAt === null).length;
}
