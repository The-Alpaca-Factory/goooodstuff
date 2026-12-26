import { useRef, useState } from 'react';
import { fetchSavedSlugs } from '../services/savedListingsService';
import { useAuthSession } from '../store/auth';
import { savedDevice, union } from '../store/savedDevice';
import {
  useExistingAccount,
  type ExistingAccountAction,
} from './useExistingAccount';

// Deleting the empty User also deletes its Saved Listings, so they go back to the device for the older account
export function useExistingAccountKeepingSaved(
  redirectPath: string | null,
  holdThroughSignOut: (hold: boolean) => void,
): ExistingAccountAction {
  const { user } = useAuthSession();
  const [reading, setReading] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const inFlight = useRef(false);
  const leaving = useRef<{ userId: string; slugs: string[] } | null>(null);

  // Only after the deletion: on the device earlier, a failed one would leave the list to the next person
  const moveToDevice = () => {
    if (!leaving.current) return;
    const { userId, slugs } = leaving.current;
    savedDevice.write((state) => {
      const { [userId]: waiting = [], ...claimed } = state.claimed;
      return {
        saved: union(state.saved, slugs, waiting),
        claimed,
        // The session is still here: without this, the move would take the list straight back
        deletedUserId: userId,
      };
    });
  };

  const action = useExistingAccount(
    redirectPath,
    holdThroughSignOut,
    moveToDevice,
  );

  const start = () => {
    if (inFlight.current) return;
    if (!user) {
      action.start();
      return;
    }
    inFlight.current = true;
    setReading(true);
    setReadFailed(false);
    void fetchSavedSlugs(user.id)
      .catch(() => ({ slugs: [], error: 'failed' }))
      .then(({ slugs, error }) => {
        if (error) setReadFailed(true);
        else {
          // After a lost answer, the deleted User reads as an empty list: keep the first copy
          const earlier =
            leaving.current?.userId === user.id ? leaving.current.slugs : [];
          leaving.current = { userId: user.id, slugs: union(earlier, slugs) };
          action.start();
        }
        setReading(false);
        inFlight.current = false;
      });
  };

  return {
    pending: reading || action.pending,
    error: readFailed ? 'failed' : action.error,
    start,
  };
}
