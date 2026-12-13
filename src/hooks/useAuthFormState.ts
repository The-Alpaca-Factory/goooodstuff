import { useState } from 'react';

export function useAuthFormState(initialOauthError: string | null = null) {
  const [error, setError] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(
    initialOauthError,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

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
    googleLoading,
    setGoogleLoading,
    clearErrorOnEdit,
  };
}

export type AuthFormState = ReturnType<typeof useAuthFormState>;
