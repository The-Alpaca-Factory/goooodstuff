import { useState } from 'react';
import { readCheckout, type CheckoutLocation } from '../../checkout/checkout';
import {
  followUser,
  openCheckout,
  stampDetails,
  visibleDetails,
} from '../../checkout/checkoutOwner';
import { readStoredAuthUserId } from '../../lib/storedAuthUser';
import { useAuthSession } from '../../store/auth';
import type { GuestDetails } from '../../utils/navigation';

// The name, contact and note carried into this step, only for the User they belong to
export function useCheckoutDetails(location: CheckoutLocation) {
  const { authLoading, user } = useAuthSession();
  // No User with a saved session means not read yet, or no connection: not a sign-out
  const userId = user?.id ?? readStoredAuthUserId();
  const [held, setHeld] = useState(() =>
    openCheckout(readCheckout(location), userId, user?.id),
  );
  const next = followUser(held, userId, user?.id);
  if (next !== held) setHeld(next);

  // A saved session may be dead, and its sign-out is recorded only when auth settles
  const waiting = authLoading && !user;
  return {
    waiting,
    guest: waiting ? {} : visibleDetails(next.details, userId),
    resetCount: next.resetCount,
    stamp: (fields: GuestDetails) => stampDetails(fields, next),
  };
}
