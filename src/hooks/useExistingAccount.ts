import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { holdCheckout } from '../checkout/checkout';
import {
  deleteEmptyUser,
  type DeleteEmptyUserResult,
} from '../services/deleteEmptyUserService';
import { useAppActions } from '../store/appStore';
import { useAuthSession } from '../store/auth';
import { appendRedirectQuery } from '../utils/navigation';

type ExistingAccountError = Exclude<
  DeleteEmptyUserResult['error'],
  'not_owner'
>;

export interface ExistingAccountAction {
  pending: boolean;
  error: ExistingAccountError;
  start: () => void;
}

// For a new LINE or Facebook User who already has an older one: remove the empty User and log in the old way
export function useExistingAccount(
  redirectPath: string | null,
  // The page must stay as it is while this action signs the User out
  holdThroughSignOut: (hold: boolean) => void,
  // Runs only after the User is deleted, just before the sign-out
  beforeSignOut?: () => void,
): ExistingAccountAction {
  const navigate = useNavigate();
  const { signOut } = useAppActions();
  const { user } = useAuthSession();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ExistingAccountError>(null);
  const inFlight = useRef<Promise<void> | null>(null);

  const fail = (reason: ExistingAccountError) => {
    holdThroughSignOut(false);
    setPending(false);
    setError(reason);
  };

  const leave = async () => {
    setPending(true);
    setError(null);
    holdThroughSignOut(true);
    const result = await deleteEmptyUser(user?.id ?? '');
    if (result.error) {
      // 'not_owner' shows nothing: the User in front of the screen did not ask
      fail(result.error === 'not_owner' ? null : result.error);
      return;
    }
    const restoreCheckout = holdCheckout(redirectPath);
    try {
      beforeSignOut?.();
      await signOut();
    } catch {
      fail('failed');
      return;
    } finally {
      restoreCheckout();
    }
    navigate(appendRedirectQuery('/login', redirectPath), {
      replace: true,
      state: { connectHint: true },
    });
  };

  const start = () => {
    inFlight.current ??= leave().finally(() => {
      inFlight.current = null;
    });
  };

  return { pending, error, start };
}
