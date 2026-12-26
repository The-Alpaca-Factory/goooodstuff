import { useEffect, useRef, useState } from 'react';
import { fetchSavedSlugs } from '../services/savedListingsService';
import { useAuthSession } from '../store/auth';
import { savedDevice, union } from '../store/savedDevice';
import {
  useExistingAccount,
  type ExistingAccountAction,
} from './useExistingAccount';

// Deleting the empty User also deletes its Saved Listings, so they first go back to the device for the older account
export function useExistingAccountKeepingSaved(
  redirectPath: string | null,
  holdThroughSignOut: (hold: boolean) => void,
): ExistingAccountAction {
  const action = useExistingAccount(redirectPath, holdThroughSignOut);
  const { user } = useAuthSession();
  const [keeping, setKeeping] = useState(false);
  const [keepFailed, setKeepFailed] = useState(false);
  const inFlight = useRef(false);
  const undo = useRef<(() => void) | null>(null);

  const keep = async (userId: string): Promise<boolean> => {
    const account = await fetchSavedSlugs(userId);
    if (account.error) return false;
    const { claimed, saved } = savedDevice.read();
    const waiting = claimed[userId] ?? [];
    const slugs = union(account.slugs, waiting, saved);
    if (slugs.length === 0) return true;
    const stored = savedDevice.write((state) => ({
      handover: { from: userId, slugs },
      claimed: { ...state.claimed, [userId]: [] },
    }));
    // The User was not deleted, so the account still has the list
    undo.current = () => {
      savedDevice.write((state) => ({
        handover: null,
        claimed: { ...state.claimed, [userId]: waiting },
      }));
    };
    if (!stored) undo.current();
    return stored;
  };

  useEffect(() => {
    if (action.error === 'user_not_empty') undo.current?.();
  }, [action.error]);

  const start = () => {
    if (inFlight.current) return;
    if (!user) {
      action.start();
      return;
    }
    inFlight.current = true;
    setKeeping(true);
    setKeepFailed(false);
    void keep(user.id)
      .catch(() => false)
      .then((kept) => {
        if (kept) action.start();
        else setKeepFailed(true);
        setKeeping(false);
        inFlight.current = false;
      });
  };

  return {
    pending: keeping || action.pending,
    error: keepFailed ? 'failed' : action.error,
    start,
  };
}
