import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../lib/queryKeys';
import {
  fetchScheduleStyle,
  saveScheduleStyle,
} from '../services/scheduleStyleService';
import { DEFAULT_STYLE, type ScheduleStyle } from '../utils/scheduleStyle';
import { useRetryOnRecovery } from './useRetryOnRecovery';

// The saved style of the Studio, with the changes the Host made on this screen
export function useScheduleStyle(
  userId: string,
  studioId: string,
  editing: boolean,
) {
  const queryClient = useQueryClient();
  const queryKey = queryKeys.hostScheduleStyle(userId, studioId);
  const query = useQuery({
    queryKey,
    queryFn: () => fetchScheduleStyle(userId, studioId),
    staleTime: 0,
  });
  const { refetch } = query;
  const retry = useCallback(() => refetch({ cancelRefetch: false }), [refetch]);
  const loading = !query.isFetchedAfterMount;
  const failed = !loading && query.isError;
  useRetryOnRecovery(failed, retry);

  // `seen` tells if the saved style was read before the first change
  const [local, setLocal] = useState<{
    style: ScheduleStyle;
    seen: boolean;
  } | null>(null);
  const seen = !loading && !failed;
  // A style that is read late replaces changes made without it, but never while the Host edits
  const kept = local && (local.seen || !seen || editing) ? local : null;
  const style = kept?.style ?? (seen ? query.data : null) ?? DEFAULT_STYLE;

  return {
    style,
    loading,
    failed,
    retry,
    retrying: query.isFetching,
    // Or a save could replace a style that the Host never saw
    canSave: seen && (kept?.seen ?? true),
    setStyle: (next: ScheduleStyle) =>
      setLocal({ style: next, seen: kept?.seen ?? seen }),
    save: async (next: ScheduleStyle) => {
      await saveScheduleStyle(userId, studioId, next);
      queryClient.setQueryData(queryKey, next);
      setLocal({ style: next, seen: true });
    },
  };
}
