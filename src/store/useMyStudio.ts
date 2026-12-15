import { useQuery } from '@tanstack/react-query';
import { useFreshRead } from '../hooks/useFreshRead';
import { hostStudioQuery } from '../lib/hostQueries';
import type { StudioRow } from '../lib/supabase';
import { useAccount, useAuthSession } from './auth';

export interface UseMyStudioResult {
  // The queried Studio, or the auth provider's copy until a read has finished. For display only.
  studio: StudioRow | null;
  // What a form fills from: nothing until the first read after the screen opened has finished,
  // then that read's Studio, or the auth provider's copy when the read failed.
  formStudio: StudioRow | null | undefined;
  // True until the first read after this screen opened has finished.
  loading: boolean;
  error: string | null;
}

// The auth provider's Studio counts only for the User it belongs to.
export function useOwnDbStudio(): StudioRow | null {
  const { user } = useAuthSession();
  const { dbStudio } = useAccount();
  return user && dbStudio?.owner_id === user.id ? dbStudio : null;
}

export function useMyStudio(): UseMyStudioResult {
  const { user, authLoading } = useAuthSession();
  const dbStudio = useOwnDbStudio();

  const readEnabled = !authLoading && Boolean(user);
  const options = hostStudioQuery(user?.id ?? '');
  const query = useQuery({ ...options, enabled: readEnabled });
  const read = useFreshRead(options.queryKey, readEnabled);

  // A read that runs without data (after a failed one) is loading, never "no Studio"
  const readingWithoutData = query.isFetching && query.data === undefined;
  const formStudio =
    read === 'success'
      ? (query.data?.studio ?? null)
      : read === 'error'
        ? dbStudio
        : undefined;
  return {
    studio: query.data?.studio ?? dbStudio,
    formStudio,
    loading:
      authLoading || (Boolean(user) && (read === null || readingWithoutData)),
    error: query.error?.message ?? null,
  };
}
