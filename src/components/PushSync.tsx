import { useEffect, useRef } from 'react';
import { useAuthSession } from '../store/auth';
import { clearAppBadge, pushClient } from '../pwa/pushClient';

// At start-up: clear the icon badge, and save the subscription again if the push service changed it
export function PushSync() {
  const { user, authLoading } = useAuthSession();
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
    // The user id is null while the session loads, which must not wipe a valid subscription
    if (authLoading) return;
    // Whatever ended the session, the phone must not keep the old User's subscription
    void pushClient
      .userChanged(previousUserId.current, userId)
      .then(() => pushClient.resync(userId));
    previousUserId.current = userId;
  }, [userId, authLoading]);

  return null;
}
