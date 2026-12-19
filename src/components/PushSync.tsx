import { useEffect, useRef } from 'react';
import { useAuthSession } from '../store/auth';
import { clearAppBadge, pushClient } from '../pwa/pushClient';

// At start-up: clear the icon badge, and save the subscription again if the push service changed it
export function PushSync() {
  const { user } = useAuthSession();
  const userId = user?.id ?? null;
  const previousUserId = useRef<string | null>(null);

  useEffect(() => {
    clearAppBadge();
    const onVisible = () => {
      if (document.visibilityState === 'visible') clearAppBadge();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    // Whatever ended the session, the phone must not keep the old User's subscription
    void pushClient
      .userChanged(previousUserId.current, userId)
      .then(() => (userId ? pushClient.resync(userId) : undefined));
    previousUserId.current = userId;
  }, [userId]);

  return null;
}
