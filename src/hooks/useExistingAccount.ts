import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { holdCheckout } from '../checkout/checkout';
import {
  deleteEmptyUser,
  type DeleteEmptyUserResult,
} from '../services/deleteEmptyUserService';
import { useAppActions } from '../store/appStore';
import { appendRedirectQuery } from '../utils/navigation';

export interface ExistingAccountAction {
  pending: boolean;
  error: DeleteEmptyUserResult['error'];
  start: () => void;
}

// For a new LINE or Facebook User who already has an older one: remove the empty User and log in the old way
export function useExistingAccount(
  redirectPath: string | null,
): ExistingAccountAction {
  const navigate = useNavigate();
  const { signOut } = useAppActions();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<DeleteEmptyUserResult['error']>(null);
  const inFlight = useRef<Promise<void> | null>(null);

  const leave = async () => {
    setPending(true);
    setError(null);
    const result = await deleteEmptyUser();
    if (result.error) {
      setPending(false);
      setError(result.error);
      return;
    }
    const restoreCheckout = holdCheckout(redirectPath);
    await signOut();
    restoreCheckout();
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
