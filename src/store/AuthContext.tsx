import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase, type ProfileRow, type StudioRow } from '../lib/supabase';
import {
  fetchAccount,
  updateProfile,
  type ProfileDbPatch,
} from '../services/accountService';
import {
  AccountContext,
  AuthSessionContext,
  type AccountValue,
  type ProfileStatus,
  type AuthSessionValue,
} from './auth';
import { SignInSessionProvider } from './useAuthActions';
import { startAuthSession } from './authSession';
import { dropCheckoutOnSignOut } from '../checkout/checkout';
import {
  confirmDeviceUser,
  readDeviceUser,
  signOutDeviceUser,
} from '../checkout/checkoutOwner';
import { invalidateHostStudioReads } from '../lib/hostQueries';
import { rereadUserQueries, useUserQueryCleanup } from './useUserQueryCleanup';
import { createProfileReadOrder } from './profileReadOrder';
import { offlineBookings } from '../lib/offlineBookings';
import { withTimeout } from '../utils/withTimeout';
import {
  announceSignOut,
  readStoredAuthUserId,
  removeStoredAuthSession,
} from '../lib/storedAuthUser';
import { isAnotherUserSignedIn } from '../lib/ownRead';
import { connectivity } from '../lib/connectivity';
import {
  endOpenRefreshes,
  readSignedInStoredUserId,
} from '../lib/staleAuthAnswers';
import { reloadOnce } from '../pwa/reload';

const REVOKE_WAIT_MS = 2000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [session, setSession] = useState<Session | null>(null);
  const [dbProfile, setDbProfile] = useState<ProfileRow | null>(null);
  const [dbStudio, setDbStudio] = useState<StudioRow | null>(null);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [forcedSignOutCount, setForcedSignOutCount] = useState(0);
  const [offlineUserId, setOfflineUserId] = useState<string | null>(null);
  const [connectRetry, setConnectRetry] = useState<{
    run: () => Promise<boolean>;
  } | null>(null);
  const [profileOrder] = useState(() => createProfileReadOrder(setDbProfile));

  const currentUserIdRef = useRef<string | null>(null);
  // One object per sign-in: A to B to A repeats a User ID, so the ID alone cannot tell a late result from a current one
  const signInRef = useRef<object>({});

  // Before setSession, so a late result of the earlier User is ignored at once.
  // A new User ID drops the old account in the same update, so no render pairs User B with the account of User A,
  // even if loading the account of B fails. The same ID (tab return, token refresh) keeps it.
  const changeSession = useCallback(
    (next: Session | null) => {
      const nextId = next?.user.id ?? null;
      const previousId = currentUserIdRef.current;
      if (previousId !== nextId) {
        setDbProfile(null);
        setDbStudio(null);
        setHydratedUserId(null);
        setRetrying(false);
        signInRef.current = {};
        if (nextId) confirmDeviceUser(nextId);
        else if (previousId) signOutDeviceUser(previousId);
      }
      currentUserIdRef.current = nextId;
      offlineBookings.setActiveUser(nextId);
      if (nextId) setOfflineUserId(null);
      profileOrder.setUser(nextId);
      setSession(next);
    },
    [profileOrder],
  );

  const getUserId = useCallback(() => currentUserIdRef.current, []);

  const user = session?.user ?? null;
  useUserQueryCleanup(user, !sessionLoading);
  const queryClient = useQueryClient();
  const authLoading =
    sessionLoading || Boolean(user && hydratedUserId !== user.id);

  // After start-up the copy stays only for the User who is signed in, or whose saved session waits for a connection.
  // This covers a cold start where the stored owner differs from the current User, and drops Bookings 24 hours after their Session.
  const copyOwnerId = user?.id ?? offlineUserId;
  useEffect(() => {
    if (sessionLoading) return;
    void offlineBookings.reconcile(copyOwnerId);
  }, [sessionLoading, copyOwnerId]);

  const hydrateForUser = useCallback(
    async (userId: string) => {
      if (currentUserIdRef.current !== userId) return;
      const signIn = signInRef.current;
      try {
        const snapshot = await fetchAccount(
          supabase,
          userId,
          profileOrder.startRead(userId),
        );
        if (signIn === signInRef.current && 'studio' in snapshot) {
          setDbStudio(snapshot.studio ?? null);
        }
      } finally {
        if (signIn === signInRef.current) setHydratedUserId(userId);
      }
    },
    [profileOrder],
  );

  useEffect(() => {
    return startAuthSession({
      setSession: changeSession,
      hydrate: hydrateForUser,
      clearAccount: () => {
        setDbProfile(null);
        setDbStudio(null);
        setHydratedUserId(null);
        setOfflineUserId(null);
        // The server or the User ended this session: the next person on this phone must not find the Tickets
        void offlineBookings.clear();
      },
      onOfflineSession: setOfflineUserId,
      signInStamp: () => signInRef.current,
      userId: getUserId,
      onLateStoredUser: (userId) => {
        void hydrateForUser(userId).catch(() => undefined);
        void rereadUserQueries(queryClient, userId);
      },
      onConnectionFailed: (run) => setConnectRetry(run ? { run } : null),
      onForcedSignOut: () => setForcedSignOutCount((n) => n + 1),
      onSettled: () => {
        // A session that ended while the app was closed is a sign-out too; before the render, so nothing gets the old epoch
        const recorded = readDeviceUser();
        if (
          recorded &&
          !currentUserIdRef.current &&
          !readSignedInStoredUserId() &&
          // A tab with no User hears of a sign-in in another tab: that record is not a sign-out
          readStoredAuthUserId() !== recorded
        ) {
          signOutDeviceUser(recorded);
        }
        setSessionLoading(false);
      },
    });
  }, [hydrateForUser, changeSession, getUserId, queryClient]);

  const applySignedInSession = useCallback(
    async (nextSession: Session) => {
      changeSession(nextSession);
      await hydrateForUser(nextSession.user.id);
    },
    [hydrateForUser, changeSession],
  );

  const signOutAuth = useCallback(
    async (ownerId?: string) => {
      // With an owner, only that User's session ends: another User can sign in during each wait
      const anotherSignedIn = () =>
        ownerId !== undefined &&
        isAnotherUserSignedIn(ownerId, currentUserIdRef.current);
      if (anotherSignedIn()) return true;
      // The next person on this tab must not see this Guest's booking details
      dropCheckoutOnSignOut();
      void offlineBookings.clear();
      // Needs the Auth session, so it runs first. It never throws and waits at most 2 seconds.
      await import('../pwa/pushClient')
        .then((m) =>
          anotherSignedIn() ? undefined : m.pushClient.cleanupForSignOut(),
        )
        .catch(() => undefined);
      let waitOver = false;
      const endSession = async (): Promise<{ error: unknown }> => {
        // Refreshes an expired token. signOut must not wait for that: it would then end the session of whoever signed in meanwhile.
        await supabase.auth.getSession();
        if (waitOver || anotherSignedIn()) return { error: null };
        // 'local' ends the session on this phone first, even offline. The server revoke after it is best-effort.
        return supabase.auth.signOut({ scope: 'local' });
      };
      try {
        const { error } = await withTimeout(endSession(), REVOKE_WAIT_MS, {
          error: 'Sign-out did not finish',
        });
        waitOver = true;
        // A stalled refresh leaves the session saved. Without it auth-js drops the late refresh.
        if (error && !anotherSignedIn()) {
          // With blocked storage the session is in memory, so only the late refresh itself can be stopped
          const ended = endOpenRefreshes();
          const removed = removeStoredAuthSession();
          if (removed) announceSignOut();
          // With nothing saved, signOut sends no request and only tells the other tabs.
          // Read first: it waits for the stalled refresh, and someone may sign in meanwhile.
          void (async () => {
            const { data } = await supabase.auth.getSession();
            // auth-js keeps a session with a still valid access token after a rejected refresh
            const held = data.session?.refresh_token;
            if (held ? ended.has(held) : removed) {
              await supabase.auth.signOut({ scope: 'local' });
            }
          })().catch(() => undefined);
        }
      } finally {
        if (!anotherSignedIn()) {
          // Again: another tab can save details during the wait, and full storage has room for the mark only now
          dropCheckoutOnSignOut();
          changeSession(null);
          setDbProfile(null);
          setDbStudio(null);
          setHydratedUserId(null);
          // An offline User has no session here for changeSession to end
          if (offlineUserId) signOutDeviceUser(offlineUserId);
          setOfflineUserId(null);
        }
      }
      return anotherSignedIn();
    },
    [changeSession, offlineUserId],
  );

  const refreshProfileAndStudio = useCallback(async () => {
    if (!user) return;
    const signIn = signInRef.current;
    await hydrateForUser(user.id);
    if (signIn !== signInRef.current) return;
    // The Studio may have changed on a screen that does not own the Host queries, such as Host onboarding
    await invalidateHostStudioReads(queryClient, user.id);
  }, [user, hydrateForUser, queryClient]);

  const retryProfile = useCallback(async () => {
    if (!user) return;
    const signIn = signInRef.current;
    setRetrying(true);
    try {
      await hydrateForUser(user.id);
    } finally {
      if (signIn === signInRef.current) setRetrying(false);
    }
  }, [user, hydrateForUser]);

  const saveProfileToDb = useCallback(
    async (patch: ProfileDbPatch): Promise<{ error: string | null }> => {
      if (!user) {
        return { error: null };
      }
      const { error } = await profileOrder.save(user.id, () =>
        updateProfile(supabase, user.id, patch),
      );
      return { error };
    },
    [user, profileOrder],
  );

  const connectionFailed = connectRetry !== null && !user;
  const retryConnection = useCallback(async () => {
    if (!connectRetry || (await connectRetry.run())) return;
    // A stale chunk name never loads again, and some browsers keep a failed import: only a reload helps then
    if (navigator.onLine && connectivity.getSnapshot().online) {
      reloadOnce({ userInitiated: true });
    }
  }, [connectRetry]);

  const sessionValue = useMemo<AuthSessionValue>(
    () => ({
      authLoading,
      forcedSignOutCount,
      session,
      user,
      getUserId,
      offlineUserId,
      connectionFailed,
      retryConnection,
      signOutAuth,
    }),
    [
      authLoading,
      forcedSignOutCount,
      session,
      user,
      getUserId,
      offlineUserId,
      connectionFailed,
      retryConnection,
      signOutAuth,
    ],
  );

  let profileStatus: ProfileStatus = 'ready';
  if (user) {
    if (authLoading || retrying || hydratedUserId !== user.id) {
      profileStatus = 'loading';
    } else if (!dbProfile) {
      profileStatus = 'failed';
    }
  }

  const accountValue = useMemo<AccountValue>(
    () => ({
      dbProfile,
      profileStatus,
      retryProfile,
      dbStudio,
      refreshProfileAndStudio,
      saveProfileToDb,
    }),
    [
      dbProfile,
      profileStatus,
      retryProfile,
      dbStudio,
      refreshProfileAndStudio,
      saveProfileToDb,
    ],
  );

  return (
    <AuthSessionContext.Provider value={sessionValue}>
      <AccountContext.Provider value={accountValue}>
        <SignInSessionProvider applySignedInSession={applySignedInSession}>
          {children}
        </SignInSessionProvider>
      </AccountContext.Provider>
    </AuthSessionContext.Provider>
  );
}
