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
  AuthContext,
  type AuthContextValue,
  type ProfileDbPatch,
  type StudioDbUpsertInput,
} from './auth';

function getRedirectUrl(pathSuffix = 'discover'): string {
  if (typeof window === 'undefined') return '';
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${window.location.origin}${normalizedBase}${pathSuffix}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [dbProfile, setDbProfile] = useState<ProfileRow | null>(null);
  const [dbStudio, setDbStudio] = useState<StudioRow | null>(null);

  const user = session?.user ?? null;

  const hydrateForUser = useCallback(async (userId: string) => {
    if (!supabase) return;
    const [profileRes, studioRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle<ProfileRow>(),
      supabase
        .from('studios')
        .select('*')
        .eq('owner_id', userId)
        .maybeSingle<StudioRow>(),
    ]);

    if (!profileRes.error) {
      setDbProfile(profileRes.data ?? null);
    }
    if (!studioRes.error) {
      setDbStudio(studioRes.data ?? null);
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        const initialSession = data.session ?? null;
        setSession(initialSession);
        if (initialSession?.user) {
          await hydrateForUser(initialSession.user.id);
        } else {
          setDbProfile(null);
          setDbStudio(null);
        }
        if (active) {
          setAuthLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setAuthLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      if (nextSession?.user) {
        void hydrateForUser(nextSession.user.id);
      } else {
        setDbProfile(null);
        setDbStudio(null);
      }
      setAuthLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [hydrateForUser]);

  const sendEmailOtp = useCallback(
    async (email: string): Promise<{ error: string | null }> => {
      if (!supabase) {
        return { error: 'Supabase is not configured.' };
      }
      const trimmed = email.trim().toLowerCase();
      const { error } = await supabase.auth.signInWithOtp({
        email: trimmed,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: getRedirectUrl('discover'),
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

  const signInWithGoogle = useCallback(async (): Promise<{
    error: string | null;
  }> => {
    if (!supabase) {
      return { error: 'Supabase is not configured.' };
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: getRedirectUrl('discover'),
      },
    });
    return { error: error ? error.message : null };
  }, []);

  const signOutAuth = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setDbProfile(null);
    setDbStudio(null);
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
            bio: input.bio,
            primary_neighborhood: input.primary_neighborhood,
            teaching_categories: input.teaching_categories,
            custom_categories: input.custom_categories,
          })
          .eq('owner_id', user.id)
          .select('*')
          .single<StudioRow>();

        if (error) {
          return { error: error.message };
        }
        if (data) {
          setDbStudio(data);
        }
        return { error: null };
      }

      const { data, error } = await supabase
        .from('studios')
        .insert({
          owner_id: user.id,
          name: input.name,
          bio: input.bio,
          primary_neighborhood: input.primary_neighborhood,
          teaching_categories: input.teaching_categories,
          custom_categories: input.custom_categories,
          verification_status: 'pending',
        })
        .select('*')
        .single<StudioRow>();

      if (error) {
        return { error: error.message };
      }
      if (data) {
        setDbStudio(data);
      }
      return { error: null };
    },
    [user, dbStudio],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isSupabaseConfigured,
      authLoading,
      session,
      user,
      dbProfile,
      dbStudio,
      sendEmailOtp,
      verifyEmailOtp,
      signInWithGoogle,
      signOutAuth,
      refreshProfileAndStudio,
      saveProfileToDb,
      saveStudioToDb,
    }),
    [
      authLoading,
      session,
      user,
      dbProfile,
      dbStudio,
      sendEmailOtp,
      verifyEmailOtp,
      signInWithGoogle,
      signOutAuth,
      refreshProfileAndStudio,
      saveProfileToDb,
      saveStudioToDb,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
