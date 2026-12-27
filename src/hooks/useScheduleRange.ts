import { useCallback, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getBangkokDateIso } from '../../shared/data/listings';
import { queryKeys } from '../lib/queryKeys';
import { fetchStudioSchedule } from '../services/studioScheduleService';
import {
  nextScheduleChange,
  resolveScheduleRange,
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
  const [openedAt] = useState(() => new Date());
  const [now, setNow] = useState(openedAt);

  useEffect(() => {
    if (!schedule) return;
    // A little late, because a timer can fire early
    const delay = nextScheduleChange(schedule, now) - Date.now() + 50;
    const timer = setTimeout(() => setNow(new Date()), Math.max(0, delay));
    return () => clearTimeout(timer);
  }, [schedule, now]);

  // Timers sleep while the page is in the background
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setNow(new Date());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  // `at` lets a tap read the dates of that moment, ahead of the next render
  const rangeAt = (at: Date) =>
    schedule ? resolveScheduleRange(schedule, picked, openedAt, at) : null;

  return {
    schedule,
    failed,
    retry,
    retrying: query.isFetching,
    now,
    setNow,
    today: getBangkokDateIso(now),
    range: rangeAt(now),
    rangeAt,
    picked,
    setPicked,
  };
}
