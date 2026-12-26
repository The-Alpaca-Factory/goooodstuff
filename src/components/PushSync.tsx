import { useEffect, useRef } from 'react';
import { useAuthSession } from '../store/auth';
import { clearAppBadge, pushClient } from '../pwa/pushClient';
import { readSignedInStoredUserId } from '../lib/staleAuthAnswers';

// At start-up: clear the icon badge, and save the subscription again if the push service changed it
export function PushSync() {
  const { user, authLoading } = useAuthSession();
  // A saved session that cannot refresh yet (offline, slow) is not a sign-out
  const userId = user?.id ?? readSignedInStoredUserId();
  // A new User ID counts at once, not only after that User's account has loaded
  const known = Boolean(user) || !authLoading;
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
    if (!known) return;
    // Whatever ended the session, the phone must not keep the old User's subscription
    void pushClient
      .userChanged(previousUserId.current, userId)
      .then(() => pushClient.resync(userId));
    previousUserId.current = userId;
  }, [userId, known]);

  return null;
}
