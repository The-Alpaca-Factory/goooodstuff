import { useEffect, useRef } from 'react';
import { useProfileSlice } from '../store/appStore';
import { track } from '../services/analytics';
import { hasAnalyticsConsent } from '../utils/analyticsConsent';

// Once per page view: on mount when the visitor already agreed, else the moment they accept on this page
export function useDiscoverViewed() {
  const { analyticsConsent } = useProfileSlice();
  const accepted = hasAnalyticsConsent(analyticsConsent);
  const sent = useRef(false);
  useEffect(() => {
    if (!accepted || sent.current) return;
    sent.current = true;
    track('discover_viewed');
  }, [accepted]);
}
