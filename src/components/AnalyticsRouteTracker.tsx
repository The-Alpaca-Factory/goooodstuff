import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageview } from '../services/analytics';

// Only the pathname is read, so the query string and fragment never leave the app
export function AnalyticsRouteTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    trackPageview(pathname);
  }, [pathname]);
  return null;
}
