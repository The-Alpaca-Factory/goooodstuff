import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getBangkokDateIso } from '../data/listings';
import { queryKeys } from '../lib/queryKeys';
import { fetchStudioSchedule } from '../services/studioScheduleService';
import {
  clampScheduleRange,
  defaultScheduleRange,
  type ScheduleRange,
} from '../utils/scheduleText';
import { useRetryOnRecovery } from './useRetryOnRecovery';

// The public Studio Schedule read, so the Host sees what a Visitor sees, with the dates to share
export function useScheduleRange(slug: string) {
  const query = useQuery({
    queryKey: queryKeys.studioSchedule(slug),
    queryFn: () => fetchStudioSchedule(slug),
    staleTime: 0,
  });
  const { refetch } = query;
  const retry = useCallback(() => refetch({ cancelRefetch: false }), [refetch]);
  // Saved data may list a cancelled Session, so only a read made now is used. Null is a failure too.
  const failed =
    query.isFetchedAfterMount && (query.isError || query.data === null);
  useRetryOnRecovery(failed, retry);
  const schedule =
    query.isFetchedAfterMount && !failed ? (query.data ?? null) : null;

  const [picked, setPicked] = useState<Partial<ScheduleRange>>({});
  const now = new Date();
  const today = getBangkokDateIso(now);
  const range = schedule
    ? clampScheduleRange(picked, defaultScheduleRange(schedule, now), today)
    : null;

  return {
    schedule,
    failed,
    retry,
    retrying: query.isFetching,
    now,
    today,
    range,
    picked,
    setPicked,
  };
}
