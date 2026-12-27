import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { connectivity } from '../../lib/connectivity';
import { useRetryOnRecovery } from '../../hooks/useRetryOnRecovery';
import { queryKeys } from '../../lib/queryKeys';
import { fetchPublishedListingBySlug } from '../../services/listingsService';
import { fetchPayerQr } from '../../services/paymentQrService';
import { useAuthSession } from '../../store/auth';
import type { Listing } from '../../../shared/types';

interface LiveRead {
  listing: Listing;
  gone: boolean;
  paymentError: string | null;
}

let nextReadId = 0;

// Seats must be fresh at Checkout, so the step reads on its own and never reuses the Listing page data.
// Each opened step has its own read key: a read that another screen started cannot be joined, and an old answer cannot be shown.
export function useLiveListing(
  slug: string | undefined,
  {
    // Only the Pay step asks: each Listing it opens counts against the User's hourly limit
    withPayment = false,
    // The Session in the step's link, read even when the Listing read does not hold it
    sessionId,
  }: { withPayment?: boolean; sessionId?: string | null } = {},
) {
  const [readId] = useState(() => (nextReadId += 1));
  const queryClient = useQueryClient();
  const { authLoading, user } = useAuthSession();
  const payerId = withPayment ? (user?.id ?? '') : '';
  const query = useQuery({
    queryKey: queryKeys.checkoutListing(slug ?? '', readId, payerId),
    // Null is a missing Listing and a throw is a failed read; a refresh that fails keeps the Listing on screen
    queryFn: async (context): Promise<LiveRead | null> => {
      // Only a later read is abortable: taking the signal on the first one would restart it on a remount
      let abort: AbortController | undefined;
      if (queryClient.getQueryData(context.queryKey) !== undefined) {
        // Its own controller: the request then fails with an AbortError, which is not counted as a lost connection
        abort = new AbortController();
        context.signal.addEventListener('abort', () => abort?.abort());
      }
      const { listing, error } = await fetchPublishedListingBySlug(
        slug ?? '',
        undefined,
        abort?.signal,
        sessionId,
      );
      const shown = queryClient.getQueryData<LiveRead | null>(context.queryKey);
      if (error) throw new Error(error);
      if (!listing) {
        // Deleted or no longer public: the Listing on screen stays, marked as gone
        return shown ? { ...shown, gone: true } : null;
      }
      if (!payerId || !listing.id) {
        return { listing, gone: false, paymentError: null };
      }
      const payment = await fetchPayerQr(listing.id, abort?.signal);
      // A failed payment read keeps the QR on screen, and the rest of the Listing is still fresh
      const kept = payment.error ? shown?.listing.promptPayQr : undefined;
      return {
        listing: { ...listing, promptPayQr: kept ?? payment.qr },
        gone: false,
        paymentError: kept ? null : payment.error,
      };
    },
    // The first read waits for auth, or a signed-in Guest would see a signed-out step
    enabled: Boolean(slug) && !(withPayment && authLoading),
    staleTime: 0,
    gcTime: 0,
  });
  const { refetch } = query;
  const refreshListing = useCallback(async () => {
    await refetch();
  }, [refetch]);
  const hasListing = Boolean(query.data);
  const readFailed = query.isError && query.data === undefined;
  const retryRead = useCallback(
    () => refetch({ cancelRefetch: false }),
    [refetch],
  );
  useRetryOnRecovery(readFailed, retryRead);
  // A quiet read: only over a Listing on screen, so no loader shows. It replaces a running read, which may hang or be old.
  const recheckListing = useCallback(() => {
    if (!hasListing || !connectivity.getSnapshot().online) return;
    void refetch();
  }, [hasListing, refetch]);
  // A fresh read to decide on; null when there is none to be had
  const readListing = useCallback(async () => {
    if (!hasListing || !connectivity.getSnapshot().online) return null;
    const { data, isError } = await refetch();
    return isError ? null : (data ?? null);
  }, [hasListing, refetch]);
  const cancelListingRead = useCallback(() => {
    void queryClient.cancelQueries({
      queryKey: queryKeys.checkoutListing(slug ?? '', readId, payerId),
      exact: true,
    });
  }, [queryClient, slug, readId, payerId]);

  return {
    liveListing: query.data?.listing ?? null,
    // The last read found no public Listing
    listingGone: query.data?.gone ?? false,
    paymentError: query.data?.paymentError ?? null,
    // No read has answered yet, as against a Listing that is not there
    readFailed,
    refreshListing,
    recheckListing,
    readListing,
    // Changes with each read that succeeds
    readAt: query.dataUpdatedAt,
    cancelListingRead,
    // Only before the first read has finished: a later refresh keeps the form mounted
    fetchingListing: Boolean(slug) && query.isPending,
  };
}
