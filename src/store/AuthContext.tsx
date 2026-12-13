import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  getSupabase,
  isSupabaseConfigured,
  STUDIO_PUBLIC_COLUMNS,
  supabase,
  type ProfileRow,
  type StudioPublicRow,
  type StudioRow,
} from '../lib/supabase';
import { attachStudioPrivateFieldsToOne } from '../services/studioPrivateFields';
import {
  AuthContext,
  type AuthContextValue,
  type ProfileDbPatch,
  type StudioDbUpsertInput,
} from './auth';
import { parseSafeRedirectPath } from '../utils/navigation';
import { buildOAuthCallbackUrl } from '../utils/oauthCallback';
import { clearGuestHandoff } from '../utils/guestHandoff';
import { clearSignInReturn } from '../utils/signInReturn';
import { isInvalidAuthSessionError } from '../utils/authSessionError';
import { markGoogleSignInStarted } from '../utils/googleSignInMarker';

function getRedirectUrl(redirectPath?: string | null): string {
  if (typeof window === 'undefined') return '';
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const safePath = parseSafeRedirectPath(redirectPath);
  const suffix = safePath ? safePath.replace(/^\/+/, '') : 'discover';
  return `${window.location.origin}${normalizedBase}${suffix}`;
}

function getOAuthCallbackUrl(redirectPath?: string | null): string {
  if (typeof window === 'undefined') return '';
  return buildOAuthCallbackUrl(
    window.location.origin,
    import.meta.env.BASE_URL || '/',
    redirectPath,
  );
}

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
      const [profileRes, studioRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle<ProfileRow>(),
        supabase
          .from('studios')
          .select(STUDIO_PUBLIC_COLUMNS)
          .eq('owner_id', userId)
          .maybeSingle<StudioPublicRow>(),
      ]);

      if (!profileRes.error) {
        setDbProfile(profileRes.data ?? null);
      }
      if (!studioRes.error) {
        const withPrivate = await attachStudioPrivateFieldsToOne(
          supabase,
          studioRes.data,
        );
        if (!withPrivate.error) {
          setDbStudio(withPrivate.row);
        }
      }
    } finally {
      setHydratedUserId(userId);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setSessionLoading(false);
      return;
    }

    let active = true;
    let startupDone = false;
    let unsubscribe: (() => void) | null = null;

    void getSupabase()
      .then(async (client) => {
        if (!active) return;
        const {
          data: { subscription },
        } = client.auth.onAuthStateChange((_event, nextSession) => {
          // auth-js emits INITIAL_SESSION and SIGNED_IN while it restores the session; the start-up path owns that session so authLoading waits for the server check.
          if (!active || !startupDone) return;
          setSession(nextSession ?? null);
          if (nextSession?.user) {
            void hydrateForUser(nextSession.user.id);
          } else {
            setDbProfile(null);
            setDbStudio(null);
            setHydratedUserId(null);
          }
          setSessionLoading(false);
        });
        unsubscribe = () => subscription.unsubscribe();

        const { data } = await client.auth.getSession();
        if (!active) return;
        const initialSession = data.session ?? null;
        setSession(initialSession);
        if (initialSession?.user) {
          const [, userCheck] = await Promise.all([
            hydrateForUser(initialSession.user.id),
            client.auth.getUser().catch(() => null),
          ]);
          if (!active) return;
          if (userCheck && isInvalidAuthSessionError(userCheck.error)) {
            clearGuestHandoff();
            clearSignInReturn();
            await client.auth.signOut({ scope: 'local' }).catch(() => null);
            if (!active) return;
            setSession(null);
            setDbProfile(null);
            setDbStudio(null);
            setHydratedUserId(null);
            setForcedSignOutCount((n) => n + 1);
          }
        } else {
          setDbProfile(null);
          setDbStudio(null);
          setHydratedUserId(null);
        }
        if (active) {
          startupDone = true;
          setSessionLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          startupDone = true;
          setSessionLoading(false);
        }
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [hydrateForUser]);

  const sendEmailOtp = useCallback(
    async (
      email: string,
      redirectPath?: string | null,
    ): Promise<{ error: string | null }> => {
      if (!supabase) {
        return { error: 'Supabase is not configured.' };
      }
      const trimmed = email.trim().toLowerCase();
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: getRedirectUrl(redirectPath),
        },
      });
      return { error: error ? error.message : null };
    },
    [],
  );

  const verifyEmailOtp = useCallback(
    async (email: string, token: string): Promise<{ error: string | null }> => {
      if (!supabase) {
        return { error: 'Supabase is not configured.' };
      }
      const trimmedEmail = email.trim().toLowerCase();
      const trimmedToken = token.trim().replace(/\s+/g, '');
      const { data, error } = await supabase.auth.verifyOtp({
        email: trimmedEmail,
        token: trimmedToken,
        type: 'email',
      });
      if (error) {
        return { error: error.message };
      }
      if (data.session?.user) {
        setSession(data.session);
        await hydrateForUser(data.session.user.id);
      }
      return { error: null };
    },
    [hydrateForUser],
  );

  const signInWithPassword = useCallback(
    async (
      email: string,
      password: string,
    ): Promise<{ error: string | null }> => {
      if (!supabase) {
        return { error: 'Supabase is not configured.' };
      }
      const trimmedEmail = email.trim().toLowerCase();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (error) {
        return { error: error.message };
      }
      if (data.session?.user) {
        setSession(data.session);
        await hydrateForUser(data.session.user.id);
      }
      return { error: null };
    },
    [hydrateForUser],
  );

  const updatePassword = useCallback(
    async (password: string): Promise<{ error: string | null }> => {
      if (!supabase) {
        return { error: 'Supabase is not configured.' };
      }
      const { error } = await supabase.auth.updateUser({ password });
      return { error: error ? error.message : null };
    },
    [],
  );

  const sendPasswordResetEmail = useCallback(
    async (
      email: string,
      redirectPath?: string | null,
    ): Promise<{ error: string | null }> => {
      if (!supabase) {
        return { error: 'Supabase is not configured.' };
      }
      const trimmedEmail = email.trim().toLowerCase();
      const { error } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        {
          redirectTo: getOAuthCallbackUrl(redirectPath),
        },
      );
      return { error: error ? error.message : null };
    },
    [],
  );

  const signInWithGoogle = useCallback(
    async (
      redirectPath?: string | null,
    ): Promise<{
      error: string | null;
    }> => {
      if (!supabase) {
        return { error: 'Supabase is not configured.' };
      }
      markGoogleSignInStarted();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: getOAuthCallbackUrl(redirectPath),
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      return { error: error ? error.message : null };
    },
    [],
  );

  const signOutAuth = useCallback(async () => {
    // The next person on this tab must not see this Guest's booking details
    clearGuestHandoff();
    clearSignInReturn();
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
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', user.id)
        .select('*')
        .single<ProfileRow>();

      if (error) {
        return { error: error.message };
      }
      if (data) {
        setDbProfile(data);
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
      if (dbStudio) {
        const { data, error } = await supabase
          .from('studios')
          .update({
            name: input.name,
            ...(input.bio !== undefined ? { bio: input.bio } : {}),
            primary_neighborhood: input.primary_neighborhood,
            ...(input.default_meeting_point !== undefined
              ? { default_meeting_point: input.default_meeting_point }
              : {}),
            teaching_categories: input.teaching_categories,
            custom_categories: input.custom_categories,
          })
          .eq('owner_id', user.id)
          .select(STUDIO_PUBLIC_COLUMNS)
          .single<StudioPublicRow>();

        if (error) {
          return { error: error.message };
        }
        const withPrivate = await attachStudioPrivateFieldsToOne(
          supabase,
          data,
        );
        if (withPrivate.error) {
          return { error: withPrivate.error };
        }
        setDbStudio(withPrivate.row);
        return { error: null };
      }

      const { data, error } = await supabase
        .from('studios')
        .insert({
          owner_id: user.id,
          name: input.name,
          bio: input.bio ?? '',
          primary_neighborhood: input.primary_neighborhood,
          default_meeting_point: input.default_meeting_point ?? '',
          teaching_categories: input.teaching_categories,
          custom_categories: input.custom_categories,
          verification_status: 'unverified',
        })
        .select(STUDIO_PUBLIC_COLUMNS)
        .single<StudioPublicRow>();

      if (error) {
        return { error: error.message };
      }
      const withPrivate = await attachStudioPrivateFieldsToOne(supabase, data);
      if (withPrivate.error) {
        return { error: withPrivate.error };
      }
      setDbStudio(withPrivate.row);
      return { error: null };
    },
    [user, dbStudio],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isSupabaseConfigured,
      authLoading,
      forcedSignOutCount,
      session,
      user,
      dbProfile,
      dbStudio,
      sendEmailOtp,
      verifyEmailOtp,
      signInWithPassword,
      updatePassword,
      sendPasswordResetEmail,
      signInWithGoogle,
      signOutAuth,
      refreshProfileAndStudio,
      saveProfileToDb,
      saveStudioToDb,
    }),
    [
      authLoading,
      forcedSignOutCount,
      session,
      user,
      dbProfile,
      dbStudio,
      sendEmailOtp,
      verifyEmailOtp,
      signInWithPassword,
      updatePassword,
      sendPasswordResetEmail,
      signInWithGoogle,
      signOutAuth,
      refreshProfileAndStudio,
      saveProfileToDb,
      saveStudioToDb,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
