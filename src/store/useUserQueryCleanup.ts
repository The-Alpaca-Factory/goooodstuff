import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { isUserScopedKey, userIdOfKey } from '../lib/queryKeys';

// Cancel first: removing a query does not stop its response in flight from being written back.
export function removeUserQueriesExcept(
  client: QueryClient,
  keepUserId: string | null,
): void {
  const filters = {
    predicate: (query: { queryKey: readonly unknown[] }) =>
      isUserScopedKey(query.queryKey) &&
      userIdOfKey(query.queryKey) !== keepUserId,
  };
  void client.cancelQueries(filters);
  client.removeQueries(filters);
}

// Watching the User ID covers sign-out, forced sign-out and a User change; a token refresh keeps the same ID.
export function useUserQueryCleanup(userId: string | null): void {
  const client = useQueryClient();
  useEffect(() => {
    removeUserQueriesExcept(client, userId);
  }, [client, userId]);
}
