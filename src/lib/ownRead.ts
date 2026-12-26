import {
  CancelledError,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { isUserScopedKey, userIdOfKey } from './queryKeys';
import { readStoredAuthUserId } from './storedAuthUser';

// Nobody signed in is not another User: that read ends as it always did.
// Reads storage, not getSession, so it never waits for, or starts, a token refresh.
export function isSessionOfAnother(ownerId: string): boolean {
  const savedId = readStoredAuthUserId();
  return savedId !== null && savedId !== ownerId;
}

// Wrap every read that is stored under a User's ID, in the key: another User's session must store nothing there
export async function ownRead<T>(
  { client, queryKey }: { client: QueryClient; queryKey: QueryKey },
  read: () => Promise<T>,
): Promise<T> {
  if (!isUserScopedKey(queryKey)) return read();
  const ownerId = String(userIdOfKey(queryKey));
  const find = () => client.getQueryCache().find({ queryKey, exact: true });
  const query = find();
  // Also before the read: the session can change back to the owner while it runs
  const otherAtStart = isSessionOfAnother(ownerId);
  const result = read();
  await result.catch(() => undefined);
  // A removed entry means the tab heard of another User meanwhile
  const removed = find() !== query;
  if (!removed && !otherAtStart && !isSessionOfAnother(ownerId)) return result;
  // Goes back to what the cache held, with no error. A removed entry has a new one that must keep reading.
  if (!removed) await client.cancelQueries({ queryKey, exact: true });
  throw new CancelledError();
}
