import { useQuery } from '@tanstack/react-query';
import { hostStudioQuery } from '../lib/hostQueries';
import type { StudioRow } from '../lib/supabase';
import { useAccount, useAuthSession } from './auth';

export interface UseMyStudioResult {
  // The queried Studio, or the auth provider's copy until a read has finished.
  studio: StudioRow | null;
  // Set only by a successful read made after this screen opened; a form fills from it once.
  freshStudio: StudioRow | null | undefined;
  // True until the first read after this screen opened has finished.
  loading: boolean;
  error: string | null;
}

export function useMyStudio(): UseMyStudioResult {
  const { user, authLoading } = useAuthSession();
  const { dbStudio } = useAccount();

  const query = useQuery({
    ...hostStudioQuery(user?.id ?? ''),
    enabled: !authLoading && Boolean(user),
  });

  const firstReadDone = query.isFetchedAfterMount;
  return {
    studio: query.data?.studio ?? dbStudio,
    freshStudio:
      firstReadDone && query.isSuccess ? query.data.studio : undefined,
    loading: authLoading || (Boolean(user) && !firstReadDone),
    error: query.error?.message ?? null,
  };
}
