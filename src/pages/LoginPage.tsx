import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  Sparkles,
} from 'lucide-react';
import { GooodStuffLogo } from '../components/Brand';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';

function validateEmail(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Please enter your email address.';
  }
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return emailPattern.test(trimmed)
    ? null
    : 'Please enter a valid email address (e.g. panisara@goooodstuff.th).';
}

function validateFallbackContact(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Please enter your email or Thai phone number.';
  }
  if (trimmed.includes('@')) {
    return validateEmail(trimmed);
  }
  const phoneAllowedPattern = /^[+\d\s\-()]+$/;
  const digitCount = trimmed.replace(/\D/g, '').length;
  if (phoneAllowedPattern.test(trimmed) && digitCount >= 8) {
    return null;
  }
  return 'Enter a valid email or Thai phone number (at least 8 digits).';
}

function GoogleIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* Google brand colours, fixed by Google sign-in branding rules */}
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const { loginUser, clearToast, showToast } = useAppStore();
  const {
    isSupabaseConfigured,
    user,
    dbProfile,
    sendEmailOtp,
    verifyEmailOtp,
    signInWithGoogle,
  } = useAuth();

  useEffect(() => {
    clearToast();
  }, [clearToast]);

  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Fallback POC auth state (when Supabase env vars are not set)
  const [contact, setContact] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;
    if (dbProfile && !dbProfile.onboarding_completed) {
      navigate('/onboarding/explore', { replace: true });
    } else if (dbProfile) {
      navigate('/discover', { replace: true });
    }
  }, [isSupabaseConfigured, user, dbProfile, navigate]);

  const handleSendOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateEmail(email);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setStatusMessage(null);
    setSubmitting(true);
    const { error: sendError } = await sendEmailOtp(email);
    setSubmitting(false);

    if (sendError) {
      setError(sendError);
      return;
    }

    setOtpSent(true);
    setStatusMessage(
      `We sent a 6-digit sign-in code and magic link to ${email.trim()}.`
    );
  };

  const handleVerifyOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = otpCode.trim().replace(/\s+/g, '');
    if (cleaned.length < 6) {
      setError('Enter the 6-digit verification code from your email.');
      return;
    }

    setError(null);
    setSubmitting(true);
    const { error: verifyError } = await verifyEmailOtp(email, cleaned);
    setSubmitting(false);

    if (verifyError) {
      setError(verifyError);
      return;
    }

    showToast('Signed in to Goooodstuff!');
    navigate('/discover', { replace: true });
  };

  const handleResendOtp = async () => {
    setError(null);
    setSubmitting(true);
    const { error: resendError } = await sendEmailOtp(email);
    setSubmitting(false);
    if (resendError) {
      setError(resendError);
      return;
    }
    setStatusMessage(`New sign-in code sent to ${email.trim()}.`);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    const { error: oauthError } = await signInWithGoogle();
    setGoogleLoading(false);
    if (oauthError) {
      setError(oauthError);
    }
  };

  // Fallback handlers when running static preview without Supabase env vars
  const looksLikePhone =
    contact.trim().length > 0 &&
    !contact.includes('@') &&
    /^[+\d]/.test(contact.trim());

  const handleFallbackSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateFallbackContact(contact);
    if (validationError) {
      setError(validationError);
      return;
    }

    loginUser(contact.trim());
    navigate('/discover', { replace: true });
  };

  const handleDemoSignIn = () => {
    loginUser();
    navigate('/discover', { replace: true });
  };

  return (
    <main className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="relative flex shrink-0 items-center justify-center px-5 pb-2 pt-5">
        <Link
          to="/"
          aria-label="Back to welcome"
          className="absolute left-5 flex h-10 w-10 items-center justify-center rounded-full bg-secondary/85 text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={19} strokeWidth={2.2} aria-hidden="true" />
        </Link>

        <GooodStuffLogo color="brand" size="sm" />
      </header>

      <div className="flex flex-1 flex-col overflow-y-auto px-6 pb-8 pt-5">
        <div>
          <h1 className="gs-title text-[40px] leading-[1.02] text-foreground">
            {otpSent ? 'Check your email' : 'Welcome back'}
          </h1>
          <p className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">
            {isSupabaseConfigured
              ? otpSent
                ? 'Enter the 6-digit code we emailed you, or tap the magic link.'
                : 'Sign in with a magic link, 6-digit email code, or Google.'
              : 'Log in to jump right back into Bangkok.'}
          </p>
        </div>

        {isSupabaseConfigured ? (
          <>
            {!otpSent ? (
              <form
                onSubmit={handleSendOtp}
                noValidate
                className="mt-7 space-y-4"
              >
                <div>
                  <label
                    htmlFor="login-email"
                    className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
                  >
                    Email address
                  </label>
                  <div className="relative">
                    <Mail
                      size={17}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      id="login-email"
                      type="email"
                      inputMode="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="panisara@goooodstuff.th"
                      autoComplete="email"
                      autoFocus
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? 'login-auth-error' : undefined}
                      className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                        error
                          ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                          : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                      }`}
                    />
                  </div>
                </div>

                {error && (
                  <p
                    id="login-auth-error"
                    role="alert"
                    className="text-[12.5px] font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2
                        size={17}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                      <span>Sending code…</span>
                    </>
                  ) : (
                    <>
                      <span>Send 6-Digit Code</span>
                      <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleVerifyOtp}
                noValidate
                className="mt-7 space-y-4"
              >
                {statusMessage && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-success/25 bg-success/8 px-3.5 py-3 text-[12.5px] font-medium leading-snug text-foreground">
                    <CheckCircle2
                      size={16}
                      strokeWidth={2.2}
                      className="mt-0.5 shrink-0 text-success"
                      aria-hidden="true"
                    />
                    <span>{statusMessage}</span>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="login-otp"
                    className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
                  >
                    6-digit verification code
                  </label>
                  <div className="relative">
                    <KeyRound
                      size={17}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      id="login-otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6));
                        if (error) setError(null);
                      }}
                      placeholder="123456"
                      autoFocus
                      aria-invalid={Boolean(error)}
                      aria-describedby={error ? 'login-auth-error' : undefined}
                      className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[18px] font-bold tracking-[0.28em] text-foreground placeholder:tracking-normal placeholder:font-medium placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                        error
                          ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                          : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                      }`}
                    />
                  </div>
                </div>

                {error && (
                  <p
                    id="login-auth-error"
                    role="alert"
                    className="text-[12.5px] font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2
                        size={17}
                        className="animate-spin"
                        aria-hidden="true"
                      />
                      <span>Verifying…</span>
                    </>
                  ) : (
                    <>
                      <span>Verify & Sign In</span>
                      <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between pt-1 text-[12.5px] font-semibold">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setOtpSent(false);
                      setOtpCode('');
                      setError(null);
                      setStatusMessage(null);
                    }}
                    className="text-muted-foreground underline underline-offset-4 transition hover:text-foreground"
                  >
                    Use a different email
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleResendOtp()}
                    className="text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 transition hover:opacity-80"
                  >
                    Resend code
                  </button>
                </div>
              </form>
            )}

            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="text-[12px] font-semibold uppercase tracking-widest text-muted-foreground">
                or
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <button
              type="button"
              disabled={googleLoading}
              onClick={() => void handleGoogleSignIn()}
              className="flex h-13.5 w-full items-center justify-center gap-3 rounded-2xl border border-border bg-white px-4 text-[14.5px] font-bold text-foreground shadow-2xs transition hover:border-[var(--ink)]/35 hover:bg-secondary/40 active:scale-[0.985] disabled:opacity-60"
            >
              {googleLoading ? (
                <Loader2 size={17} className="animate-spin" aria-hidden="true" />
              ) : (
                <GoogleIcon />
              )}
              <span>Continue with Google</span>
            </button>
          </>
        ) : (
          <>
            <form
              onSubmit={handleFallbackSubmit}
              noValidate
              className="mt-7 space-y-4"
            >
              <div>
                <label
                  htmlFor="login-contact"
                  className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
                >
                  Email or Thai phone number
                </label>
                <div className="relative">
                  {looksLikePhone ? (
                    <Phone
                      size={17}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                  ) : (
                    <Mail
                      size={17}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                  )}
                  <input
                    id="login-contact"
                    type="text"
                    inputMode="email"
                    value={contact}
                    onChange={(e) => {
                      setContact(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="panisara@goooodstuff.th or 081-234-5678"
                    autoComplete="username"
                    autoFocus
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'login-contact-error' : undefined}
                    className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                      error
                        ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                        : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                    }`}
                  />
                </div>

                {error && (
                  <p
                    id="login-contact-error"
                    role="alert"
                    className="mt-1.5 text-[12.5px] font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}
              </div>

              <div className="flex items-start gap-2 rounded-2xl bg-secondary/70 px-3.5 py-2.5 text-[12px] leading-snug text-muted-foreground">
                <Sparkles
                  size={14}
                  strokeWidth={2.2}
                  className="mt-0.5 shrink-0 text-success"
                  aria-hidden="true"
                />
                <span>
                  Static preview mode — instant demo sign-in with local browser
                  storage.
                </span>
              </div>

              <button
                type="submit"
                className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95"
              >
                <span>Log In</span>
                <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </form>

            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-border" />
              <span className="text-[12px] font-semibold uppercase tracking-widest text-muted-foreground">
                or
              </span>
              <div className="h-px flex-1 bg-border" />
            </div>

            <button
              type="button"
              onClick={handleDemoSignIn}
              className="group flex w-full items-center gap-3.5 rounded-2xl border border-border bg-secondary/60 p-3.5 text-left transition hover:border-[var(--ink)]/30 hover:bg-secondary active:scale-[0.985]"
            >
              <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-[15px] font-bold text-[var(--brand)]">
                P
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-card bg-[var(--brand)]"
                />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-[14.5px] font-bold leading-tight text-foreground">
                  Continue as Panisara
                </p>
                <p className="mt-0.5 text-[12px] font-medium text-muted-foreground">
                  Demo Explorer · 1-tap instant login
                </p>
              </div>

              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition group-hover:translate-x-0.5"
              >
                <ChevronRight size={16} strokeWidth={2.3} />
              </span>
            </button>
          </>
        )}

        <p className="mt-auto pt-8 text-center text-[13.5px] text-muted-foreground">
          New to Goooodstuff?{' '}
          <Link
            to="/onboarding"
            className="inline-flex items-center gap-1 font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 transition hover:opacity-80"
          >
            <span>Create an account</span>
            <span aria-hidden="true">→</span>
          </Link>
        </p>
      </div>
    </main>
  );
}

export default LoginPage;
