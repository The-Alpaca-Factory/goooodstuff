import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import i18n from '../i18n/i18n';
import { queryKeys } from '../lib/queryKeys';
import { unwrapService } from '../lib/queryResult';
import { readStoredAuthUserId } from '../lib/storedAuthUser';
import { useRetryOnRecovery } from '../hooks/useRetryOnRecovery';
import {
  addSavedListings,
  fetchSavedSlugs,
  removeSavedListing,
} from '../services/savedListingsService';
import type { SavedSlice } from './appStore';
import { useAuthSession } from './auth';
import { savedDevice, union } from './savedDevice';
import { useToastActions } from './toast';

type AccountData = { slugs: string[] };

// What the User asked for and the account has not answered yet
type Pending = Record<string, { userId: string; saved: boolean; id: number }>;

const without = (list: readonly string[], drop: readonly string[]) =>
  list.filter((slug) => !drop.includes(slug));

function claimedWithout(userId: string, drop: readonly string[]) {
  const { claimed } = savedDevice.read();
  return { ...claimed, [userId]: without(claimed[userId] ?? [], drop) };
}

export function useSavedListingsStore(): {
  saved: SavedSlice;
  toggleSave: (slug: string) => void;
} {
  const { authLoading, user, offlineUserId, retryConnection } =
    useAuthSession();
  const { showToast } = useToastActions();
  const client = useQueryClient();
  const userId = user?.id ?? null;
  // A saved session with no User yet is not a visitor
  const ownerId = userId ?? offlineUserId ?? readStoredAuthUserId();
  const device = useSyncExternalStore(savedDevice.subscribe, savedDevice.read);

  const account = useQuery({
    queryKey: queryKeys.userSavedListings(userId ?? ''),
    queryFn: async (): Promise<AccountData> => ({
      slugs: (await unwrapService(fetchSavedSlugs(userId ?? ''))).slugs,
    }),
    enabled: Boolean(userId),
  });
  const { refetch } = account;
  const readFailed = Boolean(userId) && account.isError;
  useRetryOnRecovery(readFailed, refetch);

  const [pending, setPending] = useState<Pending>({});
  const pendingId = useRef(0);
  const queues = useRef(new Map<string, Promise<unknown>>());
  // One account write at a time for each User, so they arrive in the order of the taps
  const enqueue = useCallback((owner: string, task: () => Promise<void>) => {
    const next = (queues.current.get(owner) ?? Promise.resolve())
      .then(task)
      .catch(() => undefined);
    queues.current.set(owner, next);
  }, []);

  // Puts a confirmed write into the cached list, and reads again
  const commit = useCallback(
    async (owner: string, change: (slugs: string[]) => string[]) => {
      const queryKey = queryKeys.userSavedListings(owner);
      // A read that began before the write must not undo it
      await client.cancelQueries({ queryKey });
      client.setQueryData<AccountData>(
        queryKey,
        (prev) => prev && { slugs: change(prev.slugs) },
      );
      // In an object, so the caller does not wait for the read
      return { read: client.invalidateQueries({ queryKey }) };
    },
    [client],
  );

  const writeDevice = useCallback(
    (change: Parameters<typeof savedDevice.write>[0]) => {
      if (!savedDevice.write(change)) showToast(i18n.t('common:storageFull'));
    },
    [showToast],
  );

  // Only a confirmed User claims the device's list: a saved session may be dead
  const confirmedId = authLoading ? null : userId;
  const startedRef = useRef(new Set<string>());
  useEffect(() => {
    if (!confirmedId) return;
    // A handover to this same User is left from a move to another account that did not finish
    if (!startedRef.current.has(confirmedId)) {
      startedRef.current.add(confirmedId);
      if (savedDevice.read().handover?.from === confirmedId) {
        writeDevice(() => ({ handover: null }));
      }
    }
    const { saved, claimed, handover } = savedDevice.read();
    const taken = handover && handover.from !== confirmedId ? handover : null;
    if (saved.length === 0 && !taken) return;
    writeDevice(() => ({
      saved: [],
      claimed: {
        ...claimed,
        [confirmedId]: union(
          claimed[confirmedId] ?? [],
          saved,
          taken?.slugs ?? [],
        ),
      },
      ...(taken ? { handover: null } : {}),
    }));
  }, [confirmedId, device, writeDevice]);

  const [moveFailed, setMoveFailed] = useState(false);
  const [moveAttempt, setMoveAttempt] = useState(0);
  const retryMove = useCallback(() => {
    setMoveFailed(false);
    setMoveAttempt((n) => n + 1);
  }, []);
  useRetryOnRecovery(moveFailed, retryMove);

  const claimedKey = JSON.stringify(
    (confirmedId && device.claimed[confirmedId]) || [],
  );
  useEffect(() => {
    if (!confirmedId || claimedKey === '[]') return;
    enqueue(confirmedId, async () => {
      const slugs = savedDevice.read().claimed[confirmedId] ?? [];
      if (slugs.length === 0) return;
      // A request can also reject, when the Supabase chunk does not load
      const { added, gone, error } = await addSavedListings(
        confirmedId,
        slugs,
      ).catch(() => ({ added: [], gone: [], error: 'failed' }));
      const done = [...added, ...gone];
      if (done.length > 0) {
        // Into the cache before it leaves the device, so no card disappears in between
        await commit(confirmedId, (list) => union(list, added));
        writeDevice(() => ({ claimed: claimedWithout(confirmedId, done) }));
      }
      setMoveFailed(Boolean(error));
    });
    // `user` is new on a tab return, which tries a failed move again
  }, [
    confirmedId,
    user,
    claimedKey,
    moveAttempt,
    enqueue,
    commit,
    writeDevice,
  ]);

  const listKey = JSON.stringify(
    ownerId
      ? union(
          (userId && account.data?.slugs) || [],
          device.claimed[ownerId] ?? [],
          device.saved,
          device.handover && device.handover.from !== ownerId
            ? device.handover.slugs
            : [],
        )
      : union(device.saved, device.handover?.slugs ?? []),
  );
  const savedSlugs = useMemo(() => {
    const list = JSON.parse(listKey) as string[];
    const changes = Object.entries(pending).filter(
      ([, change]) => change.userId === userId,
    );
    const removed = changes.filter(([, c]) => !c.saved).map(([slug]) => slug);
    const added = changes.filter(([, c]) => c.saved).map(([slug]) => slug);
    return union(without(list, removed), added);
  }, [listKey, pending, userId]);

  const latest = useRef({ savedSlugs, userId, offlineUserId });
  latest.current = { savedSlugs, userId, offlineUserId };

  const toggleSave = useCallback(
    (slug: string): void => {
      const now = latest.current;
      const saved = !now.savedSlugs.includes(slug);
      const owner = now.userId ?? now.offlineUserId ?? readStoredAuthUserId();

      if (!owner) {
        writeDevice((state) => ({
          saved: saved
            ? union(state.saved, [slug])
            : without(state.saved, [slug]),
          handover:
            state.handover && !saved
              ? {
                  ...state.handover,
                  slugs: without(state.handover.slugs, [slug]),
                }
              : state.handover,
        }));
        return;
      }
      if (!now.userId) {
        // Not on the device: it would go to whoever signs in next. Queued, so it replaces the caller's "Saved" toast.
        queueMicrotask(() => showToast(i18n.t('common:savedUnconfirmed')));
        return;
      }

      const id = (pendingId.current += 1);
      setPending((prev) => ({
        ...prev,
        [slug]: { userId: owner, saved, id },
      }));
      // At once, so a second tap before the next render reads this one
      latest.current = {
        ...now,
        savedSlugs: saved
          ? [...now.savedSlugs, slug]
          : without(now.savedSlugs, [slug]),
      };
      const settle = () =>
        setPending((prev) => {
          if (prev[slug]?.id !== id) return prev;
          const { [slug]: _done, ...rest } = prev;
          return rest;
        });

      enqueue(owner, async () => {
        const request = saved
          ? addSavedListings(owner, [slug]).then(
              (r) => r.error ?? (r.gone.length > 0 ? 'gone' : null),
            )
          : removeSavedListing(owner, slug).then((r) => r.error);
        const error = await request.catch(() => 'failed');
        if (error) {
          settle();
          if (latest.current.userId === owner) {
            showToast(i18n.t('common:savedSyncFailed'));
          }
          return;
        }
        const { read } = await commit(owner, (list) =>
          saved ? union(list, [slug]) : without(list, [slug]),
        );
        if (!saved) {
          writeDevice((state) => ({
            saved: without(state.saved, [slug]),
            claimed: claimedWithout(owner, [slug]),
          }));
        }
        // Not awaited by the queue: the next write must not wait for a read
        void read.finally(settle);
      });
    },
    [enqueue, commit, writeDevice, showToast],
  );

  let savedStatus: SavedSlice['savedStatus'] = 'ready';
  if (userId) {
    if (!account.data) savedStatus = account.isError ? 'failed' : 'loading';
  } else if (ownerId) {
    savedStatus = authLoading ? 'loading' : 'failed';
  }

  const retrySaved = useCallback(() => {
    const now = latest.current;
    if (!now.userId) {
      // A visitor's list is on the device: there is nothing to connect for
      if (now.offlineUserId ?? readStoredAuthUserId()) void retryConnection();
      return;
    }
    retryMove();
    void refetch();
  }, [retryConnection, retryMove, refetch]);

  const saved = useMemo<SavedSlice>(
    () => ({
      savedSlugs,
      isSaved: (slug) => savedSlugs.includes(slug),
      savedStatus,
      retrySaved,
    }),
    [savedSlugs, savedStatus, retrySaved],
  );

  return { saved, toggleSave };
}
