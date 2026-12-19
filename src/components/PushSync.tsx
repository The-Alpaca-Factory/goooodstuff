import { useEffect } from 'react';
import { useAuthSession } from '../store/auth';
import { clearAppBadge, pushClient } from '../pwa/pushClient';

// At start-up: clear the icon badge, and save the subscription again if the push service changed it
export function PushSync() {
  const { user } = useAuthSession();
  const userId = user?.id;

  useEffect(() => {
    clearAppBadge();
    const onVisible = () => {
      if (document.visibilityState === 'visible') clearAppBadge();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    if (userId) void pushClient.resync(userId);
  }, [userId]);

  return null;
}
