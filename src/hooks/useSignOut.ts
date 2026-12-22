import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppActions } from '../store/appStore';

export function useSignOut() {
  const navigate = useNavigate();
  const { signOut: endSession } = useAppActions();
  const [signingOut, setSigningOut] = useState(false);
  const inFlight = useRef<Promise<void> | null>(null);

  const signOut = useCallback(() => {
    inFlight.current ??= (async () => {
      setSigningOut(true);
      try {
        await endSession();
      } finally {
        // Only now: Welcome sends a User who is still signed in to Discover
        navigate('/', { replace: true });
        inFlight.current = null;
        setSigningOut(false);
      }
    })();
    return inFlight.current;
  }, [endSession, navigate]);

  return { signOut, signingOut };
}
