import { useEffect, useState } from 'react';
import type { OAuthLoginMethod } from '../checkout/checkout';
import {
  listSignInProviders,
  readRememberedProviders,
  rememberProviders,
} from '../utils/signInProviders';
import { useFeatureFlagsQuery } from './useFeatureFlag';

export const SIGN_IN_FLAGS_WAIT_MS = 2000;

// The buttons are chosen once per screen and never change under the reader. Null only on a device's first visit, until the flags answer.
export function useSignInProviders(): OAuthLoginMethod[] | null {
  const { data, isError } = useFeatureFlagsQuery();
  const [chosen, setChosen] = useState(() =>
    data ? listSignInProviders(data) : readRememberedProviders(),
  );

  if (!chosen && (data || isError)) {
    setChosen(listSignInProviders(data));
  }

  useEffect(() => {
    if (chosen) return;
    const timer = setTimeout(
      () => setChosen(listSignInProviders(undefined)),
      SIGN_IN_FLAGS_WAIT_MS,
    );
    return () => clearTimeout(timer);
  }, [chosen]);

  useEffect(() => {
    if (data) rememberProviders(listSignInProviders(data));
  }, [data]);

  return chosen;
}
