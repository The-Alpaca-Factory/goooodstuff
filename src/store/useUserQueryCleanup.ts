import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import { invalidateListingData } from '../lib/listingInvalidation';
import { isUserScopedKey, userIdOfKey } from '../lib/queryKeys';

// Removing a query cancels its fetch, so a response in flight is not written back.
function removeUserQueriesExcept(
  client: QueryClient,
  keepUserId: string | null,
): void {
  const filters = {
    predicate: (query: { queryKey: readonly unknown[] }) =>
      isUserScopedKey(query.queryKey) &&
      userIdOfKey(query.queryKey) !== keepUserId,
  };
  client.removeQueries(filters);
}

// Cancels first: a read in flight with no data yet would be joined, not started again
export async function rereadUserQueries(
  client: QueryClient,
  userId: string,
): Promise<void> {
  const filters = {
    predicate: (query: { queryKey: readonly unknown[] }) =>
      isUserScopedKey(query.queryKey) && userIdOfKey(query.queryKey) === userId,
  };
  await client.cancelQueries(filters);
  await client.invalidateQueries(filters);
}

// Watching the User ID covers sign-out, forced sign-out and a User change.
// A new User object with the same ID (tab return, token refresh) refreshes that User's data, as the old page loaders did.
// An owner sees more of a Listing than a Visitor, so a change of ID also refreshes the public Listing data. Restoring a saved session is not a change: it would send a second request on a direct link.
export function useUserQueryCleanup(
  user: User | null,
  sessionRestored: boolean,
): void {
  const client = useQueryClient();
  const userId = user?.id ?? null;
  const previous = useRef<User | null>(null);
  const previousId = useRef<{
    userId: string | null;
    restored: boolean;
  } | null>(null);

  useEffect(() => {
    removeUserQueriesExcept(client, userId);
    const before = previousId.current;
    previousId.current = { userId, restored: sessionRestored };
    if (before && before.restored && before.userId !== userId) {
      invalidateListingData(client, { refetchActive: true });
    }
  }, [client, userId, sessionRestored]);

  useEffect(() => {
    const before = previous.current;
    previous.current = user;
    if (!before || !user || before === user || before.id !== user.id) return;
    void client.invalidateQueries({
      predicate: (query) =>
        isUserScopedKey(query.queryKey) &&
        userIdOfKey(query.queryKey) === user.id,
    });
  }, [client, user]);
}
