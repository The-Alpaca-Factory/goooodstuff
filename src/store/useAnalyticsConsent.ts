import { useCallback, useEffect } from 'react';
import type { SetPersistedState } from './storeActionDeps';
import {
  identify,
  reset as resetAnalytics,
  setAnalyticsConsent,
  track,
  trackPageview,
} from '../services/analytics';
import {
  createAnalyticsConsent,
  hasAnalyticsConsent,
} from '../utils/analyticsConsent';
import type { AnalyticsConsent } from '../types';

export function useAnalyticsConsent({
  analyticsConsent,
  setState,
  authLoading,
  userId,
}: {
  analyticsConsent: AnalyticsConsent | null;
  setState: SetPersistedState;
  authLoading: boolean;
  userId: string | undefined;
}) {
  const analyticsAccepted = hasAnalyticsConsent(analyticsConsent);
  useEffect(() => {
    setAnalyticsConsent(analyticsAccepted);
  }, [analyticsAccepted]);

  useEffect(() => {
    if (authLoading) return;
    if (userId) identify(userId);
    else resetAnalytics();
  }, [authLoading, userId]);

  const setAnalyticsChoice = useCallback(
    (accepted: boolean) => {
      setAnalyticsConsent(accepted);
      if (accepted) {
        const base = import.meta.env.BASE_URL;
        const { pathname } = window.location;
        const path = pathname.startsWith(base)
          ? `/${pathname.slice(base.length)}`
          : pathname;
        trackPageview(path);
        if (path === '/discover') track('discover_viewed');
      }
      setState((prev) => ({
        ...prev,
        analyticsConsent: createAnalyticsConsent(accepted),
      }));
    },
    [setState],
  );

  return { setAnalyticsChoice };
}
