import {
  CancelledError,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { isUserScopedKey, userIdOfKey } from './queryKeys';
import { authSavesSession } from './staleAuthAnswers';
import { readStoredAuthUserId } from './storedAuthUser';

// False with nobody signed in. Reads storage: getSession could wait for, or start, a token refresh.
export function isSessionOfAnother(ownerId: string): boolean {
  const savedId = readStoredAuthUserId();
  return savedId !== null && savedId !== ownerId;
}

// currentId is who this tab shows: with site data blocked, storage names nobody
export function isAnotherUserSignedIn(
  ownerId: string,
  currentId: string | null,
): boolean {
  // A session kept in memory leaves an old saved one, which names nobody
  return (
    (authSavesSession() && isSessionOfAnother(ownerId)) ||
    (currentId !== null && currentId !== ownerId)
  );
}

// The last read of each cache entry: only that one may cancel it
const lastRead = new WeakMap<object, object>();

// Wrap every read that is stored under a User's ID, in the key: another User's session must store nothing there
export async function ownRead<T>(
  { client, queryKey }: { client: QueryClient; queryKey: QueryKey },
  read: () => Promise<T>,
): Promise<T> {
  if (!isUserScopedKey(queryKey)) return read();
  const ownerId = String(userIdOfKey(queryKey));
  const find = () => client.getQueryCache().find({ queryKey, exact: true });
  const query = find();
  const thisRead = {};
  if (query) lastRead.set(query, thisRead);
  // Also before the read: the session can change back to the owner while it runs
  const otherAtStart = isSessionOfAnother(ownerId);
  const result = read();
  await result.catch(() => undefined);
  // A removed entry means the tab heard of another User meanwhile
  const removed = find() !== query;
  if (!removed && !otherAtStart && !isSessionOfAnother(ownerId)) return result;
  // Goes back to what the cache held, with no error. A removed entry has a new one that must keep reading.
  const newerRead = query && lastRead.get(query) !== thisRead;
  if (!removed && !newerRead)
    await client.cancelQueries({ queryKey, exact: true });
  throw new CancelledError();
}
