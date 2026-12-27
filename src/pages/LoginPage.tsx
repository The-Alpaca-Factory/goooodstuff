import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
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
import { SignInButtons } from '../components/auth/SignInButtons';
import { LoginOrDivider } from '../components/auth/LoginOrDivider';
import { CreatePasswordStep } from '../components/onboarding/CreatePasswordStep';
import { EmailVerifyStep } from '../components/onboarding/EmailVerifyStep';
import { OnboardingHeader } from '../components/onboarding/OnboardingHeader';
import { useAuthFormState } from '../hooks/useAuthFormState';
import { useEmailOtp } from '../hooks/useEmailOtp';
import { useProviderSignIn } from '../hooks/useProviderSignIn';
import { useSignInProviders } from '../hooks/useSignInProviders';
import { useAppStore } from '../store/appStore';
import { useAuthSession, useAccount } from '../store/auth';
import { useAuthActions } from '../store/useAuthActions';
import { readStoredAuthUserId } from '../lib/storedAuthUser';
import {
  EXAMPLE_GUEST_EMAIL,
  validateEmailAddress,
} from '../utils/emailContactValidation';
import {
  appendRedirectQuery,
  resolveAuthRedirect,
} from '../../shared/utils/navigation';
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
import { getSignInMethod } from '../utils/signInMethod';
import { track } from '../services/analytics';
import { useAccountTranslation } from '../i18n/useAccountTranslation';
import { useAuthMessage } from '../i18n/useAuthMessage';
import { usePageTitle } from '../hooks/usePageTitle';

export function LoginPage() {
  const { t } = useAccountTranslation();
  const authMessage = useAuthMessage();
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
  } = useAuthActions();
  const providers = useSignInProviders();
  const cameFromExistingAccount = Boolean(
    (location.state as { connectHint?: unknown } | null)?.connectHint,
  );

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
  // Who entered the reset code: the new password is for this User only
  const resetOwnerRef = useRef<string | null>(null);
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
    loadingProvider,
  } = form;
  const signInWithProvider = useProviderSignIn(form, redirectPath);
  const otp = useEmailOtp({
    form,
    exampleEmail: EXAMPLE_GUEST_EMAIL,
    sendOtp: (address) => sendPasswordResetEmail(address, redirectPath),
    verifyOtp: async (address, code) => {
      const result = await verifyPasswordResetCode(address, code);
      resetOwnerRef.current = result.userId ?? null;
      return result;
    },
    trimCode: true,
    shortCodeMessage: 'Enter the 6-digit code sent to your email.',
    resendInfo: (address) =>
      t('resendInfo', { email: address.trim().toLowerCase() }),
    clearInfoOnResend: true,
    onOwnerChanged: () => closeNewPassword(),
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
    const { signedInWith } = arrival;
    if (dbProfile && !dbProfile.onboarding_completed) {
      navigate(appendRedirectQuery('/onboarding', redirectPath), {
        replace: true,
        state: {
          step: 'name',
          authMethod: signedInWith ?? getSignInMethod(user),
          name: dbProfile.display_name?.trim() || '',
          email: user.email?.trim() || dbProfile.email?.trim() || '',
          userId: user.id,
        },
      });
      return;
    }
    if (signedInWith) track('login_completed', { method: signedInWith });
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

  const { setCode } = otp;
  const closeNewPassword = useCallback(() => {
    resetOwnerRef.current = null;
    setChoosingPassword(false);
    setView('login');
    setNewPassword('');
    setConfirmPassword('');
    setEmail('');
    setPassword('');
    setCode('');
    setError(null);
    setStatusMessage(null);
    setSubmitting(false);
  }, [setCode, setError, setStatusMessage, setSubmitting]);

  useEffect(() => {
    const owner = resetOwnerRef.current;
    if (view !== 'new-password' || !owner) return;
    // No User with a saved session is a slow or failed refresh, not a sign-out
    if ((user?.id ?? readStoredAuthUserId()) !== owner) closeNewPassword();
  }, [user, view, closeNewPassword]);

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
    const { error: signInError, ownerChanged } = await signInWithPassword(
      email,
      password,
    );
    setSubmitting(false);
    if (ownerChanged) {
      setEmail('');
      setPassword('');
      return;
    }
    if (signInError) {
      setError(signInError);
      return;
    }
    track('login_completed', { method: 'password' });
    showToast(t('signedInToast'));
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

    const owner = resetOwnerRef.current;
    if (!owner) return;
    setError(null);
    setSubmitting(true);
    const { error: passwordError, ownerChanged } = await updatePassword(
      owner,
      newPassword,
    );
    // The screen closed while the request ran
    if (resetOwnerRef.current !== owner) return;
    if (ownerChanged) {
      closeNewPassword();
      return;
    }
    setSubmitting(false);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    showToast(t('passwordChangedToast'));
    // The sign-in effect takes over and goes to the destination
    setChoosingPassword(false);
  };

  const isFinishingAuth = authLoading || Boolean(user);

  usePageTitle(t(view === 'login' ? 'login.logIn' : 'login.resetTitle'));

  if (view === 'new-password' && choosingPassword) {
    return (
      <main className="flex min-h-0 flex-1 flex-col bg-background">
        {/* The code already signed the User in, so leaving goes on to the app */}
        <OnboardingHeader
          onBack={() => setChoosingPassword(false)}
          backLabel={t('login.skipPassword')}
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
          backLabel={t('login.backToReset')}
        />
        <EmailVerifyStep
          title={t('login.checkEmail')}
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
          backLabel={t('login.backToLogin')}
        />

        <form
          onSubmit={(e) => void handleForgotSubmit(e)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
            <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
              {t('login.resetTitle')}
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
              {t('login.resetBody')}
            </p>

            <div className="mt-6">
              <label
                htmlFor="forgot-email"
                className="mb-2 block text-[14px] font-bold text-foreground"
              >
                {t('login.email')}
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
                <span>{authMessage(error)}</span>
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
                  <span>{t('login.sending')}</span>
                </>
              ) : (
                <>
                  <span>{t('login.sendCode')}</span>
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
        onBack={() => navigate('/discover', { replace: true })}
        backLabel={t('login.backToDiscover')}
      />

      {isFinishingAuth || !providers ? (
        <LoadingScreen
          message={t(isFinishingAuth ? 'login.signingIn' : 'common:loading')}
        />
      ) : (
        <form
          onSubmit={(e) => void handleLoginSubmit(e)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
            <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
              {t(isBookingRedirect ? 'login.signInToBook' : 'login.logIn')}
            </h1>

            {isBookingRedirect && (
              <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-border bg-card px-3.5 py-2.5 text-[12.5px] font-medium text-foreground">
                <Lock
                  size={14}
                  strokeWidth={2.2}
                  className="shrink-0 text-success"
                  aria-hidden="true"
                />
                <span>{t('login.returnNote')}</span>
              </div>
            )}

            {cameFromExistingAccount && (
              <p
                role="status"
                className="mt-4 rounded-2xl border border-border bg-secondary px-3.5 py-2.5 text-[12.5px] font-medium leading-snug text-foreground"
              >
                {t('existingAccount.hint')}
              </p>
            )}

            <div className="mt-6 flex flex-col gap-4">
              <SignInButtons
                providers={providers}
                loadingProvider={loadingProvider}
                googleLabel={t('login.google')}
                error={oauthError}
                onSelect={(provider) => void signInWithProvider(provider)}
              />

              <LoginOrDivider />

              <div>
                <label
                  htmlFor="login-email"
                  className="mb-2 block text-[14px] font-bold text-foreground"
                >
                  {t('login.email')}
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
                  {t('login.password')}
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
                    aria-label={t(
                      showPassword
                        ? 'login.hidePassword'
                        : 'login.showPassword',
                    )}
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
                  <span>{authMessage(error)}</span>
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
                  <span>{t('login.loggingIn')}</span>
                </>
              ) : (
                <>
                  <span>{t('login.logIn')}</span>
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
                {t('login.forgot')}
              </button>

              <p className="flex items-center gap-2 text-[14px] text-muted-foreground">
                <span>{t('login.noAccount')}</span>
                <Link
                  to={signUpHref}
                  className="text-[16px] font-bold text-foreground transition hover:opacity-75"
                >
                  {t('login.signUp')}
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
