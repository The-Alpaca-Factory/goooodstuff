import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  isSupabaseConfigured,
  supabase,
  type ProfileRow,
  type StudioRow,
} from '../lib/supabase';
import {
  fetchAccount,
  saveStudio,
  updateProfile,
  type ProfileDbPatch,
  type StudioDbUpsertInput,
} from '../services/accountService';
import {
  AccountContext,
  AuthSessionContext,
  type AccountValue,
  type AuthSessionValue,
} from './auth';
import { SignInSessionProvider } from './useAuthActions';
import { startAuthSession } from './authSession';
import { clearCheckoutSignIn } from '../checkout/checkout';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessionLoading, setSessionLoading] =
    useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [dbProfile, setDbProfile] = useState<ProfileRow | null>(null);
  const [dbStudio, setDbStudio] = useState<StudioRow | null>(null);
  const [hydratedUserId, setHydratedUserId] = useState<string | null>(null);
  const [forcedSignOutCount, setForcedSignOutCount] = useState(0);

  const user = session?.user ?? null;
  const authLoading =
    sessionLoading || Boolean(user && hydratedUserId !== user.id);

  const hydrateForUser = useCallback(async (userId: string) => {
    if (!supabase) return;
    try {
      const snapshot = await fetchAccount(supabase, userId, setDbProfile);
      if ('studio' in snapshot) setDbStudio(snapshot.studio ?? null);
    } finally {
      setHydratedUserId(userId);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setSessionLoading(false);
      return;
    }

    return startAuthSession({
      setSession,
      hydrate: hydrateForUser,
      clearAccount: () => {
        setDbProfile(null);
        setDbStudio(null);
        setHydratedUserId(null);
      },
      onForcedSignOut: () => setForcedSignOutCount((n) => n + 1),
      onSettled: () => setSessionLoading(false),
    });
  }, [hydrateForUser]);

  const applySignedInSession = useCallback(
    async (nextSession: Session) => {
      setSession(nextSession);
      await hydrateForUser(nextSession.user.id);
    },
    [hydrateForUser],
  );

  const signOutAuth = useCallback(async () => {
    // The next person on this tab must not see this Guest's booking details
    clearCheckoutSignIn();
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setDbProfile(null);
    setDbStudio(null);
    setHydratedUserId(null);
  }, []);

  const refreshProfileAndStudio = useCallback(async () => {
    if (!user) return;
    await hydrateForUser(user.id);
  }, [user, hydrateForUser]);

  const saveProfileToDb = useCallback(
    async (patch: ProfileDbPatch): Promise<{ error: string | null }> => {
      if (!supabase || !user) {
        return { error: null };
      }
      const { profile, error } = await updateProfile(supabase, user.id, patch);
      if (error) {
        return { error };
      }
      if (profile) {
        setDbProfile(profile);
      }
      return { error: null };
    },
    [user],
  );

  const saveStudioToDb = useCallback(
    async (input: StudioDbUpsertInput): Promise<{ error: string | null }> => {
      if (!supabase || !user) {
        return { error: null };
      }
      const { studio, error } = await saveStudio(
        supabase,
        user.id,
        input,
        Boolean(dbStudio),
      );
      if (error) {
        return { error };
      }
      setDbStudio(studio);
      return { error: null };
    },
    [user, dbStudio],
  );

  const sessionValue = useMemo<AuthSessionValue>(
    () => ({
      isSupabaseConfigured,
      authLoading,
      forcedSignOutCount,
      session,
      user,
      signOutAuth,
    }),
    [authLoading, forcedSignOutCount, session, user, signOutAuth],
  );

  const accountValue = useMemo<AccountValue>(
    () => ({
      dbProfile,
      dbStudio,
      refreshProfileAndStudio,
      saveProfileToDb,
      saveStudioToDb,
    }),
    [
      dbProfile,
      dbStudio,
      refreshProfileAndStudio,
      saveProfileToDb,
      saveStudioToDb,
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
