import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthSession } from '../store/auth';
import { queryKeys } from '../lib/queryKeys';
import { unwrapService } from '../lib/queryResult';
import { ownRead } from '../lib/ownRead';
import { NOT_OWNER_ERROR } from '../services/serviceHelpers';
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
    queryFn: async (context) =>
      (await unwrapService(ownRead(context, () => fetchMyNotifications())))
        .notifications,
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
    queryFn: async (context) =>
      (
        await unwrapService(
          ownRead(context, () => fetchUnreadNotificationCount()),
        )
      ).count,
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

// Updates the list and the count at once; a failure restores the snapshot
export type MarkReadFailure = 'markOneFailed' | 'markAllFailed';

export function useMarkNotificationsRead(
  onFailure: (failure: MarkReadFailure) => void,
) {
  const queryClient = useQueryClient();
  const { user } = useAuthSession();
  const userId = user?.id ?? '';

  // The owner travels with each mutation: its callbacks can run after the tab shows another User
  const optimistic = async (
    ownerId: string,
    apply: (list: NotificationItem[]) => NotificationItem[],
    clearAll = false,
  ) => {
    const listKey = queryKeys.userNotifications(ownerId);
    const countKey = queryKeys.userUnreadNotificationCount(ownerId);
    await queryClient.cancelQueries({
      queryKey: queryKeys.userNotificationsScope(ownerId),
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

  const fail = (
    error: Error,
    ownerId: string,
    snapshot: Snapshot | undefined,
    failure: MarkReadFailure,
  ) => {
    if (error.message === NOT_OWNER_ERROR) return;
    if (snapshot) {
      queryClient.setQueryData(
        queryKeys.userNotifications(ownerId),
        snapshot.list,
      );
      queryClient.setQueryData(
        queryKeys.userUnreadNotificationCount(ownerId),
        snapshot.count,
      );
    }
    onFailure(failure);
  };

  const settle = (ownerId: string) =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.userNotificationsScope(ownerId),
    });

  const markOne = useMutation({
    mutationFn: async ({ ownerId, id }: { ownerId: string; id: string }) =>
      unwrapService(markNotificationRead(ownerId, id)),
    onMutate: ({ ownerId, id }) => {
      const readAt = new Date().toISOString();
      return optimistic(ownerId, (list) =>
        list.map((item) =>
          item.id === id && item.readAt === null ? { ...item, readAt } : item,
        ),
      );
    },
    onError: (error, { ownerId }, snapshot) =>
      fail(error, ownerId, snapshot, 'markOneFailed'),
    onSettled: (_data, _error, { ownerId }) => settle(ownerId),
  });

  const markAll = useMutation({
    mutationFn: async (ownerId: string) =>
      unwrapService(markAllNotificationsRead(ownerId)),
    onMutate: (ownerId: string) => {
      const readAt = new Date().toISOString();
      return optimistic(
        ownerId,
        (list) =>
          list.map((item) =>
            item.readAt === null ? { ...item, readAt } : item,
          ),
        true,
      );
    },
    onError: (error, ownerId, snapshot) =>
      fail(error, ownerId, snapshot, 'markAllFailed'),
    onSettled: (_data, _error, ownerId) => settle(ownerId),
  });

  return {
    markOne: {
      mutate: (id: string) => markOne.mutate({ ownerId: userId, id }),
    },
    markAll: {
      mutate: () => markAll.mutate(userId),
      isPending: markAll.isPending,
    },
  };
}

function unreadOf(list: NotificationItem[]): number {
  return list.filter((item) => item.readAt === null).length;
}
