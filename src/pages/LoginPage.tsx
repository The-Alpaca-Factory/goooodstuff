import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { GooodStuffLogo } from '../components/Brand';
import { LoginDemoButton } from '../components/auth/LoginDemoButton';
import { LoginEmailForm } from '../components/auth/LoginEmailForm';
import { LoginFallbackForm } from '../components/auth/LoginFallbackForm';
import { LoginGoogleButton } from '../components/auth/LoginGoogleButton';
import { LoginOrDivider } from '../components/auth/LoginOrDivider';
import { LoginOtpForm } from '../components/auth/LoginOtpForm';
import { useAppStore } from '../store/appStore';
import { useAuth } from '../store/auth';
import {
  validateEmailAddress,
  validateEmailOrThaiPhone,
} from '../utils/emailContactValidation';

const EXAMPLE_EMAIL = 'panisara@goooodstuff.th';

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
    const validationError = validateEmailAddress(email, EXAMPLE_EMAIL);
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
  const handleFallbackSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateEmailOrThaiPhone(contact, EXAMPLE_EMAIL);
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
              <LoginEmailForm
                email={email}
                error={error}
                submitting={submitting}
                onEmailChange={(value) => {
                  setEmail(value);
                  if (error) setError(null);
                }}
                onSubmit={handleSendOtp}
              />
            ) : (
              <LoginOtpForm
                otpCode={otpCode}
                error={error}
                statusMessage={statusMessage}
                submitting={submitting}
                onOtpCodeChange={(value) => {
                  setOtpCode(value.replace(/[^\d]/g, '').slice(0, 6));
                  if (error) setError(null);
                }}
                onSubmit={handleVerifyOtp}
                onUseDifferentEmail={() => {
                  setOtpSent(false);
                  setOtpCode('');
                  setError(null);
                  setStatusMessage(null);
                }}
                onResend={() => void handleResendOtp()}
              />
            )}

            <LoginOrDivider />

            <LoginGoogleButton
              loading={googleLoading}
              onClick={() => void handleGoogleSignIn()}
            />
          </>
        ) : (
          <>
            <LoginFallbackForm
              contact={contact}
              error={error}
              onContactChange={(value) => {
                setContact(value);
                if (error) setError(null);
              }}
              onSubmit={handleFallbackSubmit}
            />

            <LoginOrDivider />

            <LoginDemoButton onClick={handleDemoSignIn} />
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
