import {
  createContext,
  createElement,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabase, supabase } from '../lib/supabase';
import {
  LATE_SIGN_IN,
  readSignedInStoredUserId,
} from '../lib/staleAuthAnswers';
import { readStoredAuthUserId } from '../lib/storedAuthUser';
import { parseSafeRedirectPath } from '../../shared/utils/navigation';
import { buildOAuthCallbackUrl, buildReturnUrl } from '../utils/oauthCallback';
import { beginOAuthSignIn, type OAuthLoginMethod } from '../checkout/checkout';
import { authErrorText } from '../utils/authErrorText';
import { PASSWORD_PENDING, PASSWORD_SET } from '../utils/passwordPending';

type AuthResult = Promise<{ error: string | null }>;
// ownerChanged: the signed-in User is not the one who pressed the button, so the screen drops what they typed
type ChangeResult = Promise<{ error: string | null; ownerChanged?: true }>;

export interface AuthActions {
  sendEmailOtp: (email: string, redirectPath?: string | null) => AuthResult;
  verifyEmailOtp: (email: string, token: string) => ChangeResult;
  signInWithPassword: (email: string, password: string) => ChangeResult;
  updatePassword: (
    userId: string,
    password: string,
    code?: string,
  ) => Promise<{
    error: string | null;
    needsCode?: boolean;
    ownerChanged?: true;
  }>;
  sendPasswordCode: (userId: string) => ChangeResult;
  sendPasswordResetEmail: (
    email: string,
    redirectPath?: string | null,
  ) => AuthResult;
  verifyPasswordResetCode: (
    email: string,
    token: string,
  ) => Promise<{
    error: string | null;
    userId?: string;
    ownerChanged?: true;
  }>;
  startEmailChange: (userId: string, email: string) => ChangeResult;
  verifyEmailChange: (
    userId: string,
    email: string,
    token: string,
  ) => ChangeResult;
  signInWithGoogle: (redirectPath?: string | null) => AuthResult;
  signInWithFacebook: (redirectPath?: string | null) => AuthResult;
  signInWithLine: (redirectPath?: string | null) => AuthResult;
  connectProvider: (provider: OAuthLoginMethod, userId: string) => AuthResult;
}

const PROVIDERS = {
  google: 'google',
  facebook: 'facebook',
  line: 'custom:line',
} as const;

const GOOGLE_PARAMS = { prompt: 'select_account' };

type ApplySession = (session: Session) => Promise<void>;

// Not exported: only AuthProvider and useAuthActions share it, so no screen can apply a session.
const SignInSessionContext = createContext<ApplySession | null>(null);

export function SignInSessionProvider({
  applySignedInSession,
  children,
}: {
  applySignedInSession: ApplySession;
  children: ReactNode;
}) {
  return createElement(
    SignInSessionContext.Provider,
    { value: applySignedInSession },
    children,
  );
}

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

async function signInWithProvider(
  method: OAuthLoginMethod,
  redirectPath?: string | null,
  queryParams?: Record<string, string>,
): AuthResult {
  beginOAuthSignIn(method);
  const { error } = await supabase.auth.signInWithOAuth({
    provider: PROVIDERS[method],
    options: {
      redirectTo: getOAuthCallbackUrl(redirectPath),
      ...(queryParams ? { queryParams } : {}),
    },
  });
  return { error: error ? authErrorText(error) : null };
}

// Run right before each change: auth-js sends it with whatever session is saved by then
async function getChangeError(
  userId: string,
): Promise<{ error: string; ownerChanged?: true } | null> {
  const { data, error } = await supabase.auth.getSession();
  if (data.session?.user.id === userId) return null;
  // A failed refresh says nothing about who is signed in
  if (error) return { error: authErrorText(error) };
  return { error: 'The signed-in User changed.', ownerChanged: true };
}

const DROPPED = { error: null, ownerChanged: true } as const;

// False when another User signed in since the press, so the request must not be sent
async function isStillFor(pressed: string | null): Promise<boolean> {
  // A first load of the client can be slow, and the request only leaves after it
  await getSupabase().catch(() => undefined);
  const now = readSignedInStoredUserId();
  return now === null || now === pressed;
}

export function useAuthActions(): AuthActions {
  const applySignedInSession = useContext(SignInSessionContext);
  if (!applySignedInSession) {
    throw new Error('useAuthActions must be used within an AuthProvider');
  }

  return useMemo<AuthActions>(() => {
    // The tab shows who is signed in now, also when no auth listener told it
    const drop = async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session && data.session.user.id === readStoredAuthUserId()) {
        await applySignedInSession(data.session);
      }
      return DROPPED;
    };

    return {
      async sendEmailOtp(email, redirectPath) {
        const trimmed = email.trim().toLowerCase();
        const { error } = await supabase.auth.signInWithOtp({
          email: trimmed,
          options: {
            shouldCreateUser: true,
            data: PASSWORD_PENDING,
            emailRedirectTo: getRedirectUrl(redirectPath),
          },
        });
        return { error: error ? authErrorText(error) : null };
      },

      async verifyEmailOtp(email, token) {
        const trimmedEmail = email.trim().toLowerCase();
        const trimmedToken = token.trim().replace(/\s+/g, '');
        if (!(await isStillFor(readSignedInStoredUserId()))) return drop();
        const { data, error } = await supabase.auth.verifyOtp({
          email: trimmedEmail,
          token: trimmedToken,
          type: 'email',
        });
        if (error?.message === LATE_SIGN_IN) return drop();
        if (error) return { error: authErrorText(error) };
        if (data.session?.user) await applySignedInSession(data.session);
        return { error: null };
      },

      async signInWithPassword(email, password) {
        const trimmedEmail = email.trim().toLowerCase();
        if (!(await isStillFor(readSignedInStoredUserId()))) return drop();
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error?.message === LATE_SIGN_IN) return drop();
        if (error) return { error: authErrorText(error) };
        if (data.session?.user) await applySignedInSession(data.session);
        return { error: null };
      },

      async updatePassword(userId, password, code) {
        const refused = await getChangeError(userId);
        if (refused) return refused;
        const { error } = await supabase.auth.updateUser({
          password,
          data: PASSWORD_SET,
          ...(code ? { nonce: code } : {}),
        });
        if (error) {
          // The User can change while the request runs, and then its answer is dropped
          const changed = await getChangeError(userId);
          if (changed?.ownerChanged) return changed;
          return {
            error: authErrorText(error),
            // With secure password change, a sign-in over 24 hours old needs an emailed code
            needsCode: error.code === 'reauthentication_needed',
          };
        }
        // No auth listener runs when the client failed to load at start-up, so apply the changed User here
        const { data } = await supabase.auth.getSession();
        if (data.session?.user.id === userId) {
          await applySignedInSession(data.session);
        }
        return { error: null };
      },

      async sendPasswordCode(userId) {
        const refused = await getChangeError(userId);
        if (refused) return refused;
        const { error } = await supabase.auth.reauthenticate();
        return { error: error ? authErrorText(error) : null };
      },

      async sendPasswordResetEmail(email, redirectPath) {
        const trimmedEmail = email.trim().toLowerCase();
        const { error } = await supabase.auth.resetPasswordForEmail(
          trimmedEmail,
          { redirectTo: getOAuthCallbackUrl(redirectPath) },
        );
        return { error: error ? authErrorText(error) : null };
      },

      async verifyPasswordResetCode(email, token) {
        if (!(await isStillFor(readSignedInStoredUserId()))) return drop();
        const { data, error } = await supabase.auth.verifyOtp({
          email: email.trim().toLowerCase(),
          token: token.trim().replace(/\s+/g, ''),
          type: 'recovery',
        });
        if (error?.message === LATE_SIGN_IN) return drop();
        if (error) return { error: authErrorText(error) };
        if (data.session?.user) await applySignedInSession(data.session);
        return { error: null, userId: data.session?.user.id };
      },

      // Also sends a new code when the same address is asked for again
      async startEmailChange(userId, email) {
        const refused = await getChangeError(userId);
        if (refused) return refused;
        const { error } = await supabase.auth.updateUser({
          email: email.trim().toLowerCase(),
        });
        if (!error) return { error: null };
        const changed = await getChangeError(userId);
        if (changed?.ownerChanged) return changed;
        return { error: authErrorText(error) };
      },

      async verifyEmailChange(userId, email, token) {
        // The answer is a session of the starting User: it must not replace another User's
        const refused = await getChangeError(userId);
        if (refused) return refused;
        const { data, error } = await supabase.auth.verifyOtp({
          email: email.trim().toLowerCase(),
          token: token.trim().replace(/\s+/g, ''),
          type: 'email_change',
        });
        if (error?.message === LATE_SIGN_IN) return drop();
        if (error) return { error: authErrorText(error) };
        // Reads the profile again: the database has copied the confirmed address to it
        if (data.session?.user) await applySignedInSession(data.session);
        return { error: null };
      },

      signInWithGoogle: (redirectPath) =>
        signInWithProvider('google', redirectPath, GOOGLE_PARAMS),

      signInWithFacebook: (redirectPath) =>
        signInWithProvider('facebook', redirectPath),

      signInWithLine: (redirectPath) =>
        signInWithProvider('line', redirectPath),

      async connectProvider(provider, userId) {
        const { data, error: sessionError } = await supabase.auth.getSession();
        // Also another User's session: a tap must never link a provider to them
        if (data.session?.user.id !== userId) {
          return {
            error: sessionError
              ? authErrorText(sessionError)
              : 'Please sign in first to connect this login.',
          };
        }
        const { error } = await supabase.auth.linkIdentity({
          provider: PROVIDERS[provider],
          options: {
            redirectTo: buildReturnUrl(window.location.href),
            ...(provider === 'google' ? { queryParams: GOOGLE_PARAMS } : {}),
          },
        });
        return { error: error ? authErrorText(error) : null };
      },
    };
  }, [applySignedInSession]);
}
