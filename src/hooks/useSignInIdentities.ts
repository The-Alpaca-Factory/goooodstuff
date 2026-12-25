import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../lib/queryKeys';
import { supabase } from '../lib/supabase';
import { useRetryOnRecovery } from './useRetryOnRecovery';

// Asks Auth, because the User in a saved session can have old identities or none
async function readIdentities(userId: string) {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw error ?? new Error('No User');
  // The stored session can already belong to another User: their answer must not be saved under this one
  if (data.user.id !== userId) throw new Error('Another User');
  return {
    providers: (data.user.identities ?? []).map((i) => i.provider),
    email: data.user.email || null,
    // A confirmed address signs in by an emailed code, with or without an `email` identity
    emailConfirmed: Boolean(data.user.email && data.user.email_confirmed_at),
  };
}

export function useSignInIdentities(userId: string) {
  const query = useQuery({
    queryKey: queryKeys.signInIdentities(userId),
    queryFn: () => readIdentities(userId),
  });
  const { refetch } = query;
  const retry = useCallback(() => void refetch(), [refetch]);
  useRetryOnRecovery(query.isError, retry);
  return { ...query, retry };
}
