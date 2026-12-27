import { useEffect, useState } from 'react';
import {
  pruneExpiredCheckout,
  readCheckout,
  type CheckoutLocation,
} from '../../checkout/checkout';
import {
  adoptDetails,
  detailsToPass,
  followUser,
  keepForLeaver,
  openCheckout,
  visibleDetails,
} from '../../checkout/checkoutOwner';
import { readSignOutMark } from '../../../shared/checkout/savedDetails';
import { readSignedInStoredUserId } from '../../lib/staleAuthAnswers';
import { useAuthSession } from '../../store/auth';
import type { GuestDetails } from '../../../shared/utils/navigation';

// The name, contact and note carried into this step, only for the User they belong to
export function useCheckoutDetails(location: CheckoutLocation) {
  const { authLoading, user } = useAuthSession();
  // No User with a saved session means not read yet, or no connection: not a sign-out
  const userId = user?.id ?? readSignedInStoredUserId();
  const [held, setHeld] = useState(() =>
    openCheckout(readCheckout(location), userId, user?.id),
  );
  const signOutMark = readSignOutMark();
  const [seenSignOut, setSeenSignOut] = useState(signOutMark);
  const followed = followUser(held, userId, user?.id);
  // The earlier User chose to sign out, here or in another tab: nothing is kept for them
  const choseToLeave =
    followed.resetCount !== held.resetCount && signOutMark !== seenSignOut;
  const next = adoptDetails(
    choseToLeave ? { ...followed, details: {}, leftBy: null } : followed,
    user?.id,
  );
  if (next !== held) {
    setHeld(next);
    if (next.ownerId !== held.ownerId) setSeenSignOut(signOutMark);
  }
  // A tab left open for over an hour must not keep the saved copy until the next start
  useEffect(() => pruneExpiredCheckout(), []);

  // A saved session may be dead, and its sign-out is recorded only when auth settles
  const waiting = authLoading && !user;
  const guest = waiting ? {} : visibleDetails(next.details, userId);
  return {
    waiting,
    guest,
    resetCount: next.resetCount,
    stamp: (fields: GuestDetails) =>
      detailsToPass(fields, guest, next, waiting ? null : userId),
    keep: (fields: GuestDetails) =>
      setHeld((current) => keepForLeaver(current, fields)),
  };
}
