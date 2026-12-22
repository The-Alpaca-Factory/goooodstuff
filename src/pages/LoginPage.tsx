import { useEffect, useState, type FormEvent } from 'react';
import { LoadingScreen } from '../components/LoadingScreen';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from 'lucide-react';
import { LoginGoogleButton } from '../components/auth/LoginGoogleButton';
import { LoginOrDivider } from '../components/auth/LoginOrDivider';
import { CreatePasswordStep } from '../components/onboarding/CreatePasswordStep';
import { EmailVerifyStep } from '../components/onboarding/EmailVerifyStep';
import { OnboardingHeader } from '../components/onboarding/OnboardingHeader';
import { useAuthFormState } from '../hooks/useAuthFormState';
import { useEmailOtp } from '../hooks/useEmailOtp';
import { useAppStore } from '../store/appStore';
import { useAuthSession, useAccount } from '../store/auth';
import { useAuthActions } from '../store/useAuthActions';
import {
  EXAMPLE_GUEST_EMAIL,
  validateEmailAddress,
} from '../utils/emailContactValidation';
import { appendRedirectQuery, resolveAuthRedirect } from '../utils/navigation';
import {
  evaluatePasswordRules,
  passwordsMatch,
} from '../utils/passwordValidation';
import {
  getSessionKey,
  readEarlierSignIn,
  resumeAfterSignIn,
} from '../checkout/checkout';
import { parseOAuthCallbackError } from '../utils/oauthCallback';
import { track } from '../services/analytics';

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { clearToast, showToast } = useAppStore();
  const { authLoading, user, session } = useAuthSession();
  const { dbProfile } = useAccount();
  const {
    signInWithPassword,
    sendPasswordResetEmail,
    verifyPasswordResetCode,
    updatePassword,
    signInWithGoogle,
  } = useAuthActions();

  const redirectPath = resolveAuthRedirect(location.search, location.state);
  const destination = redirectPath ?? '/discover';
  const isBookingRedirect = Boolean(redirectPath?.startsWith('/listings/'));
  const signUpHref = appendRedirectQuery('/onboarding', redirectPath);
  // Read once on mount: the effect below writes the record, and a StrictMode re-run must not read its own write
  const [earlierReturn] = useState(() => readEarlierSignIn());
  const sessionKey = getSessionKey(session?.access_token);

  useEffect(() => {
    clearToast();
  }, [clearToast]);

  const [view, setView] = useState<
    'login' | 'forgot' | 'reset-code' | 'new-password'
  >('login');
  const [choosingPassword, setChoosingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const form = useAuthFormState(
    parseOAuthCallbackError(location.search, location.hash),
  );
  const {
    error,
    setError,
    oauthError,
    setOauthError,
    statusMessage,
    setStatusMessage,
    submitting,
    setSubmitting,
    googleLoading,
    setGoogleLoading,
  } = form;
  const otp = useEmailOtp({
    form,
    exampleEmail: EXAMPLE_GUEST_EMAIL,
    sendOtp: (address) => sendPasswordResetEmail(address, redirectPath),
    verifyOtp: verifyPasswordResetCode,
    trimCode: true,
    shortCodeMessage: 'Enter the 6-digit code sent to your email.',
    resendInfo: (address) =>
      `A new 6-digit code was sent to ${address.trim().toLowerCase()}.`,
    clearInfoOnResend: true,
  });

  useEffect(() => {
    const callbackError = parseOAuthCallbackError(
      location.search,
      location.hash,
    );
    if (!callbackError) return;
    setOauthError(callbackError);
    navigate(appendRedirectQuery('/login', redirectPath), { replace: true });
  }, [location.search, location.hash, navigate, redirectPath, setOauthError]);

  useEffect(() => {
    if (authLoading || !user || choosingPassword) return;
    const arrival = resumeAfterSignIn({
      redirectPath,
      sessionKey,
      earlierReturn,
    });
    if (arrival.kind === 'back') {
      // Back reached a login entry this session already passed; going forward again would trap them
      navigate(arrival.to, { replace: true });
      return;
    }
    const { fromGoogle } = arrival;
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
    authLoading,
    user,
    dbProfile,
    navigate,
    redirectPath,
    destination,
    earlierReturn,
    sessionKey,
    choosingPassword,
  ]);

  const canSubmitLogin = Boolean(
    email.trim() && password.length > 0 && !submitting,
  );
  const canSubmitReset = Boolean(email.trim() && !submitting);

  const handleLoginSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateEmailAddress(email, EXAMPLE_GUEST_EMAIL);
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setError(null);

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
  };

  const handleForgotSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await otp.send(email)) setView('reset-code');
  };

  const handleResetCodeSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Set first: a correct code signs the User in, and that must not leave this screen
    setChoosingPassword(true);
    if (await otp.verify(email)) {
      setStatusMessage(null);
      setView('new-password');
      return;
    }
    setChoosingPassword(false);
  };

  const handleNewPasswordSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!evaluatePasswordRules(newPassword).isValid) {
      setError('Please meet all password requirements.');
      return;
    }
    if (!passwordsMatch(newPassword, confirmPassword)) {
      setError('Passwords do not match.');
      return;
    }

    setError(null);
    setSubmitting(true);
    const { error: passwordError } = await updatePassword(newPassword);
    setSubmitting(false);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    showToast('Password changed. You are signed in.');
    // The sign-in effect takes over and goes to the destination
    setChoosingPassword(false);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setOauthError(null);

    setGoogleLoading(true);
    const { error: nextOAuthError } = await signInWithGoogle(redirectPath);
    if (nextOAuthError) {
      setGoogleLoading(false);
      setOauthError(nextOAuthError);
    }
  };

  const isFinishingAuth = authLoading || Boolean(user);

  if (view === 'new-password' && choosingPassword) {
    return (
      <main className="flex min-h-0 flex-1 flex-col bg-background">
        {/* The code already signed the User in, so leaving goes on to the app */}
        <OnboardingHeader
          onBack={() => setChoosingPassword(false)}
          backLabel="Skip and keep the old password"
        />
        <CreatePasswordStep
          password={newPassword}
          confirmPassword={confirmPassword}
          submitting={submitting}
          error={error}
          onChangePassword={(value) => {
            setNewPassword(value);
            form.clearErrorOnEdit();
          }}
          onChangeConfirmPassword={(value) => {
            setConfirmPassword(value);
            form.clearErrorOnEdit();
          }}
          onSubmit={(e) => void handleNewPasswordSubmit(e)}
        />
      </main>
    );
  }

  if (view === 'reset-code') {
    return (
      <main className="flex min-h-0 flex-1 flex-col bg-background">
        <OnboardingHeader
          onBack={() => {
            otp.restart();
            setStatusMessage(null);
            setView('forgot');
          }}
          backLabel="Back to reset password"
        />
        <EmailVerifyStep
          title="Check your email"
          email={email.trim()}
          otpCode={otp.code}
          submitting={submitting}
          error={error}
          statusMessage={statusMessage}
          onChangeOtp={otp.changeCode}
          onResend={() => void otp.resend(email)}
          onSubmit={(e) => void handleResetCodeSubmit(e)}
        />
      </main>
    );
  }

  if (view === 'forgot') {
    return (
      <main className="flex min-h-0 flex-1 flex-col bg-background">
        <OnboardingHeader
          onBack={() => {
            setView('login');
            setError(null);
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
              Enter your email and we&apos;ll send you a 6-digit code to reset
              your password.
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
                  form.clearErrorOnEdit();
                }}
                placeholder={EXAMPLE_GUEST_EMAIL}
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
                  <span>SEND CODE</span>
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
        <LoadingScreen message="Signing you in…" />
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
                    form.clearErrorOnEdit();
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
                      form.clearErrorOnEdit();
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
    </main>
  );
}

export default LoginPage;
