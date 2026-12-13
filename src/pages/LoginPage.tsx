import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from 'lucide-react';
import {
  GoogleAccountPickerModal,
  type MockGoogleAccount,
} from '../components/auth/GoogleAccountPickerModal';
import { LoginGoogleButton } from '../components/auth/LoginGoogleButton';
import { LoginOrDivider } from '../components/auth/LoginOrDivider';
import { OnboardingHeader } from '../components/onboarding/OnboardingHeader';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';
import { validateEmailAddress } from '../utils/emailContactValidation';
import { appendRedirectQuery, resolveAuthRedirect } from '../utils/navigation';
import {
  getSessionKey,
  getSignInBackPath,
  isSignInRevisit,
  markSignInReturn,
  readSignInReturn,
} from '../utils/signInReturn';
import { parseOAuthCallbackError } from '../utils/oauthCallback';
import { takeGoogleSignInStarted } from '../utils/googleSignInMarker';
import { track } from '../services/analytics';

const EXAMPLE_EMAIL = 'mint@example.com';

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { loginUser, clearToast, showToast } = useAppStore();
  const {
    isSupabaseConfigured,
    authLoading,
    user,
    session,
    dbProfile,
    signInWithPassword,
    sendPasswordResetEmail,
    signInWithGoogle,
  } = useAuth();

  const redirectPath = resolveAuthRedirect(location.search, location.state);
  const destination = redirectPath ?? '/discover';
  const isBookingRedirect = Boolean(redirectPath?.startsWith('/listings/'));
  const signUpHref = appendRedirectQuery('/onboarding', redirectPath);
  // Read once on mount: the effect below writes the record, and a StrictMode re-run must not read its own write
  const [earlierReturn] = useState(() => readSignInReturn());
  const sessionKey = getSessionKey(session?.access_token);

  useEffect(() => {
    clearToast();
  }, [clearToast]);

  const [view, setView] = useState<'login' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showGooglePicker, setShowGooglePicker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSentMessage, setResetSentMessage] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(() =>
    parseOAuthCallbackError(location.search, location.hash),
  );

  useEffect(() => {
    const callbackError = parseOAuthCallbackError(
      location.search,
      location.hash,
    );
    if (!callbackError) return;
    setOauthError(callbackError);
    navigate(appendRedirectQuery('/login', redirectPath), { replace: true });
  }, [location.search, location.hash, navigate, redirectPath]);

  useEffect(() => {
    if (!isSupabaseConfigured || authLoading || !user) return;
    if (
      redirectPath &&
      isSignInRevisit(earlierReturn, redirectPath, sessionKey)
    ) {
      // Back reached a login entry this session already passed; going forward again would trap them
      navigate(getSignInBackPath(redirectPath), { replace: true });
      return;
    }
    if (redirectPath && sessionKey) {
      markSignInReturn({ redirectPath, sessionKey });
    }
    const fromGoogle = takeGoogleSignInStarted();
    if (dbProfile && !dbProfile.onboarding_completed) {
      navigate(appendRedirectQuery('/onboarding', redirectPath), {
        replace: true,
        state: {
          step: 'name',
          authMethod: 'google',
          name: dbProfile.display_name?.trim() || '',
          email: user.email?.trim() || dbProfile.email?.trim() || '',
        },
      });
      return;
    }
    if (fromGoogle) track('login_completed', { method: 'google' });
    navigate(destination, { replace: true });
  }, [
    isSupabaseConfigured,
    authLoading,
    user,
    dbProfile,
    navigate,
    redirectPath,
    destination,
    earlierReturn,
    sessionKey,
  ]);

  const canSubmitLogin = Boolean(
    email.trim() && password.length > 0 && !submitting,
  );
  const canSubmitReset = Boolean(email.trim() && !submitting);

  const handleLoginSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateEmailAddress(email, EXAMPLE_EMAIL);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setError(null);

    if (isSupabaseConfigured) {
      setSubmitting(true);
      const { error: signInError } = await signInWithPassword(email, password);
      setSubmitting(false);
      if (signInError) {
        setError(signInError);
        return;
      }
      track('login_completed', { method: 'password' });
      showToast('Signed in to Goooodstuff!');
      navigate(destination, { replace: true });
      return;
    }

    loginUser(email.trim());
    navigate(destination, { replace: true });
  };

  const handleForgotSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateEmailAddress(email, EXAMPLE_EMAIL);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setResetSentMessage(null);

    if (isSupabaseConfigured) {
      setSubmitting(true);
      const { error: resetError } = await sendPasswordResetEmail(
        email,
        redirectPath,
      );
      setSubmitting(false);
      if (resetError) {
        setError(resetError);
        return;
      }
    }

    setResetSentMessage(
      `Password reset instructions have been sent to ${email.trim().toLowerCase()}.`,
    );
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setOauthError(null);

    if (!isSupabaseConfigured) {
      setShowGooglePicker(true);
      return;
    }

    setGoogleLoading(true);
    const { error: nextOAuthError } = await signInWithGoogle(redirectPath);
    if (nextOAuthError) {
      setGoogleLoading(false);
      setOauthError(nextOAuthError);
    }
  };

  const handlePickMockGoogleAccount = (account: MockGoogleAccount) => {
    setShowGooglePicker(false);
    loginUser(account.email);
    navigate(destination, { replace: true });
  };

  const isFinishingAuth =
    isSupabaseConfigured && (authLoading || Boolean(user));

  if (view === 'forgot') {
    return (
      <main className="flex min-h-0 flex-1 flex-col bg-background">
        <OnboardingHeader
          onBack={() => {
            setView('login');
            setError(null);
            setResetSentMessage(null);
          }}
          backLabel="Back to log in"
        />

        <form
          onSubmit={(e) => void handleForgotSubmit(e)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
            <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
              Reset password
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
              Enter your email and we&apos;ll send you a link to reset your
              password.
            </p>

            <div className="mt-6">
              <label
                htmlFor="forgot-email"
                className="mb-2 block text-[14px] font-bold text-foreground"
              >
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoFocus
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                  if (resetSentMessage) setResetSentMessage(null);
                }}
                placeholder={EXAMPLE_EMAIL}
                aria-invalid={Boolean(error)}
                className={`h-14 w-full rounded-2xl border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                  error
                    ? 'border-destructive focus:border-destructive'
                    : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                }`}
              />
            </div>

            {error && (
              <p
                role="alert"
                className="mt-3 flex items-start gap-2 text-[12.5px] font-medium text-destructive"
              >
                <AlertCircle
                  size={15}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </p>
            )}

            {resetSentMessage && (
              <div
                role="status"
                className="mt-4 flex items-start gap-2 rounded-2xl border border-success/30 bg-success/10 px-3.5 py-3 text-[13px] font-medium text-success-foreground"
              >
                <CheckCircle2
                  size={16}
                  className="mt-0.5 shrink-0 text-success"
                  aria-hidden="true"
                />
                <span>{resetSentMessage}</span>
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
            <button
              type="submit"
              disabled={!canSubmitReset}
              className={`gs-btn w-full ${
                canSubmitReset
                  ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
                  : 'bg-border text-muted-foreground opacity-100!'
              }`}
            >
              {submitting ? (
                <>
                  <Loader2
                    size={17}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                  <span>SENDING...</span>
                </>
              ) : (
                <>
                  <span>SEND RESET LINK</span>
                  <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </form>
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col bg-background">
      <OnboardingHeader
        onBack={() => navigate(isBookingRedirect ? '/discover' : '/')}
        backLabel={isBookingRedirect ? 'Back to Discover' : 'Back to welcome'}
      />

      {isFinishingAuth ? (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-1 flex-col items-center justify-center px-6 pb-10 text-center"
        >
          <Loader2
            size={28}
            className="animate-spin text-[var(--ink)]"
            aria-hidden="true"
          />
          <p className="mt-3 text-[14px] font-semibold text-foreground">
            Signing you in…
          </p>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleLoginSubmit(e)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
            <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
              {isBookingRedirect ? 'Sign in to book' : 'Log in'}
            </h1>

            {isBookingRedirect && (
              <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2.5 text-[12.5px] font-medium text-foreground">
                <Lock
                  size={14}
                  strokeWidth={2.2}
                  className="shrink-0 text-success"
                  aria-hidden="true"
                />
                <span>
                  You&apos;ll return right to your workshop booking after
                  signing in.
                </span>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-4">
              <div>
                <LoginGoogleButton
                  loading={googleLoading}
                  label="Log in with Google"
                  onClick={() => void handleGoogleSignIn()}
                />
                {oauthError && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/8 px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-destructive"
                  >
                    <AlertCircle
                      size={15}
                      className="mt-0.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{oauthError}</span>
                  </div>
                )}
              </div>

              <LoginOrDivider />

              <div>
                <label
                  htmlFor="login-email"
                  className="mb-2 block text-[14px] font-bold text-foreground"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  aria-invalid={Boolean(error)}
                  className={`h-14 w-full rounded-2xl border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                    error
                      ? 'border-destructive focus:border-destructive'
                      : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                  }`}
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-2 block text-[14px] font-bold text-foreground"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    aria-invalid={Boolean(error)}
                    className={`h-14 w-full rounded-2xl border bg-card pl-3.5 pr-12 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                      error
                        ? 'border-destructive focus:border-destructive'
                        : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                  >
                    {showPassword ? (
                      <Eye size={20} strokeWidth={1.9} aria-hidden="true" />
                    ) : (
                      <EyeOff size={20} strokeWidth={1.9} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="flex items-start gap-2 text-[12.5px] font-medium text-destructive"
                >
                  <AlertCircle
                    size={15}
                    className="mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
            <button
              type="submit"
              disabled={!canSubmitLogin}
              className={`gs-btn w-full normal-case! tracking-[0.06em]! ${
                canSubmitLogin
                  ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
                  : 'bg-border text-muted-foreground opacity-100!'
              }`}
            >
              {submitting ? (
                <>
                  <Loader2
                    size={17}
                    className="animate-spin"
                    aria-hidden="true"
                  />
                  <span>Logging in...</span>
                </>
              ) : (
                <>
                  <span>Log in</span>
                  <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
                </>
              )}
            </button>

            <div className="mt-3 flex flex-col items-center gap-3 text-center">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setResetSentMessage(null);
                  setView('forgot');
                }}
                className="cursor-pointer text-[16px] font-bold text-foreground transition hover:opacity-75"
              >
                Forgot password?
              </button>

              <p className="flex items-center gap-2 text-[14px] text-muted-foreground">
                <span>Don&apos;t have an account yet?</span>
                <Link
                  to={signUpHref}
                  className="text-[16px] font-bold text-foreground transition hover:opacity-75"
                >
                  Sign up
                </Link>
              </p>
            </div>
          </div>
        </form>
      )}

      <GoogleAccountPickerModal
        open={showGooglePicker}
        mode="login"
        onSelect={handlePickMockGoogleAccount}
        onClose={() => setShowGooglePicker(false)}
      />
    </main>
  );
}

export default LoginPage;
