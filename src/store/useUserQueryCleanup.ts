import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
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

// Watching the User ID covers sign-out, forced sign-out and a User change.
// A new User object with the same ID (tab return, token refresh) refreshes that User's data, as the old page loaders did.
export function useUserQueryCleanup(user: User | null): void {
  const client = useQueryClient();
  const userId = user?.id ?? null;
  const previous = useRef<User | null>(null);

  useEffect(() => {
    removeUserQueriesExcept(client, userId);
  }, [client, userId]);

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
