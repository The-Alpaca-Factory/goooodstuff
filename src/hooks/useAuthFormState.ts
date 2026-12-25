import { useEffect, useState } from 'react';
import type { OAuthLoginMethod } from '../checkout/checkout';

export function useAuthFormState(initialOauthError: string | null = null) {
  const [error, setError] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(
    initialOauthError,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingProvider, setLoadingProvider] =
    useState<OAuthLoginMethod | null>(null);

  // Back from the provider can restore this page as it was left, with every button still disabled
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLoadingProvider(null);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const clearErrorOnEdit = () => {
    if (error) setError(null);
  };

  return {
    error,
    setError,
    oauthError,
    setOauthError,
    statusMessage,
    setStatusMessage,
    submitting,
    setSubmitting,
    loadingProvider,
    setLoadingProvider,
    clearErrorOnEdit,
  };
}

export type AuthFormState = ReturnType<typeof useAuthFormState>;
