import { useCallback } from 'react';
import {
  useQuery,
  useQueryClient,
  type QueryFunctionContext,
} from '@tanstack/react-query';
import { getSupabase } from '../lib/supabase';
import { queryKeys } from '../lib/queryKeys';
import { ownRead } from '../lib/ownRead';
import { createQrLink, qrObjectPath } from '../services/paymentQrService';
import { useAuthSession } from '../store/auth';

// Under the 10 minutes a link lives, so a link about to expire is replaced
const FRESH_MS = 8 * 60 * 1000;
const RELOAD_GAP_MS = 30 * 1000;

// Turns a stored QR reference into a link the browser can load
export function useQrImageLink(reference: string | undefined) {
  const userId = useAuthSession().user?.id ?? '';
  const queryClient = useQueryClient();
  const stored = reference && qrObjectPath(reference) ? reference : null;
  const options = useCallback(
    (value: string) => ({
      queryKey: queryKeys.qrLink(userId, value),
      queryFn: async (context: QueryFunctionContext) => {
        const link = await ownRead(context, async () =>
          createQrLink(await getSupabase(), value),
        );
        if (!link) throw new Error('No link for this PromptPay QR');
        return link;
      },
      staleTime: FRESH_MS,
    }),
    [userId],
  );
  const query = useQuery({
    ...options(stored ?? ''),
    enabled: Boolean(stored && userId),
    refetchOnWindowFocus: true,
  });
  const { refetch, dataUpdatedAt } = query;

  // For a download: the link on screen may have expired
  const freshLink = useCallback(async () => {
    if (!stored) return reference ?? null;
    try {
      return await queryClient.fetchQuery(options(stored));
    } catch {
      return null;
    }
  }, [options, queryClient, reference, stored]);

  return {
    src: stored ? query.data : reference,
    failed: Boolean(stored) && query.isError,
    // An image that fails: ask for a new link, but not in a loop
    reload: useCallback(() => {
      if (stored && Date.now() - dataUpdatedAt > RELOAD_GAP_MS) void refetch();
    }, [dataUpdatedAt, refetch, stored]),
    retry: useCallback(() => void refetch(), [refetch]),
    freshLink,
  };
}
