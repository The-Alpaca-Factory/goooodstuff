import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  GoogleAccountPickerModal,
  type MockGoogleAccount,
} from '../components/auth/GoogleAccountPickerModal';
import { CreatePasswordStep } from '../components/onboarding/CreatePasswordStep';
import { EmailVerifyStep } from '../components/onboarding/EmailVerifyStep';
import { NameStep } from '../components/onboarding/NameStep';
import { OnboardingHeader } from '../components/onboarding/OnboardingHeader';
import { RoleStep } from '../components/onboarding/RoleStep';
import { SignUpMethodStep } from '../components/onboarding/SignUpMethodStep';
import { useAuth } from '../store/auth';
import type { UserRole } from '../types';
import { validateEmailAddress } from '../utils/emailContactValidation';
import { appendRedirectQuery, resolveAuthRedirect } from '../utils/navigation';
import { readOnboardingDraft } from '../utils/onboardingDraft';
import {
  evaluatePasswordRules,
  passwordsMatch,
} from '../utils/passwordValidation';

type FlowStep = 'signup' | 'verify' | 'password' | 'name' | 'role';

export function OnboardingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    isSupabaseConfigured,
    user,
    dbProfile,
    sendEmailOtp,
    verifyEmailOtp,
    updatePassword,
    signInWithGoogle,
  } = useAuth();
  const hydratedRef = useRef(false);

  const initialDraft = readOnboardingDraft(location.state);
  const redirectPath = resolveAuthRedirect(location.search, location.state);

  const [authMethod, setAuthMethod] = useState<'email' | 'google'>(
    () => initialDraft?.authMethod ?? (user ? 'google' : 'email'),
  );
  const [email, setEmail] = useState(
    () =>
      initialDraft?.email ||
      user?.email?.trim() ||
      dbProfile?.email?.trim() ||
      '',
  );
  const [name, setName] = useState(
    () => initialDraft?.name || dbProfile?.display_name?.trim() || '',
  );
  const [otpCode, setOtpCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<UserRole | null>(null);

  const [step, setStep] = useState<FlowStep>(() => {
    if (initialDraft?.step === 'role' && initialDraft.name.trim()) {
      return 'role';
    }
    if (initialDraft?.step === 'name' || initialDraft?.step === 'account') {
      return 'name';
    }
    if (isSupabaseConfigured && user) {
      return 'name';
    }
    return 'signup';
  });

  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showGooglePicker, setShowGooglePicker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (hydratedRef.current) return;
    const dbName = dbProfile?.display_name?.trim() || '';
    const dbEmail = user?.email?.trim() || dbProfile?.email?.trim() || '';
    if (!dbName && !dbEmail) return;
    hydratedRef.current = true;
    if (!name && dbName) setName(dbName);
    if (!email && dbEmail) setEmail(dbEmail);
    if (isSupabaseConfigured && user && step === 'signup') {
      setStep('name');
    }
  }, [dbProfile, user, name, email, isSupabaseConfigured, step]);

  const loginHref = appendRedirectQuery('/login', redirectPath);

  const handleBack = () => {
    setError(null);
    setStatusMessage(null);
    if (step === 'role') {
      setStep('name');
      return;
    }
    if (step === 'name') {
      if (isSupabaseConfigured && user) {
        navigate('/');
        return;
      }
      setStep(authMethod === 'email' ? 'password' : 'signup');
      return;
    }
    if (step === 'password') {
      setStep('verify');
      return;
    }
    if (step === 'verify') {
      setOtpCode('');
      setStep('signup');
      return;
    }
    navigate('/');
  };

  const handleGoogleSignUp = async () => {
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
    setAuthMethod('google');
    setEmail(account.email);
    setStep('name');
  };

  const handleSubmitEmail = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateEmailAddress(email, 'mint@example.com');
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    setStatusMessage(null);
    setAuthMethod('email');

    if (isSupabaseConfigured) {
      setSubmitting(true);
      const { error: sendError } = await sendEmailOtp(email, redirectPath);
      setSubmitting(false);
      if (sendError) {
        setError(sendError);
        return;
      }
    }

    setOtpCode('');
    setStep('verify');
  };

  const handleVerifyOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (otpCode.length < 6) {
      setError('Enter the 6-digit code sent to your email.');
      return;
    }

    setError(null);
    if (isSupabaseConfigured) {
      setSubmitting(true);
      const { error: verifyError } = await verifyEmailOtp(email, otpCode);
      setSubmitting(false);
      if (verifyError) {
        setError(verifyError);
        return;
      }
    }

    setStep('password');
  };

  const handleResendOtp = async () => {
    setError(null);
    setStatusMessage(null);

    if (isSupabaseConfigured) {
      setSubmitting(true);
      const { error: resendError } = await sendEmailOtp(email, redirectPath);
      setSubmitting(false);
      if (resendError) {
        setError(resendError);
        return;
      }
    }

    setStatusMessage(
      `A new 6-digit code was sent to ${email.trim().toLowerCase()}.`,
    );
  };

  const handleSubmitPassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const rules = evaluatePasswordRules(password);
    if (!rules.isValid) {
      setError('Please meet all password requirements.');
      return;
    }
    if (!passwordsMatch(password, confirmPassword)) {
      setError('Passwords do not match.');
      return;
    }

    setError(null);
    if (isSupabaseConfigured && user) {
      setSubmitting(true);
      const { error: passwordError } = await updatePassword(password);
      setSubmitting(false);
      if (passwordError) {
        setError(passwordError);
        return;
      }
    }

    setStep('name');
  };

  const handleContinueRole = () => {
    if (!role) return;
    const targetBase =
      role === 'host' ? '/onboarding/host' : '/onboarding/explore';
    navigate(appendRedirectQuery(targetBase, redirectPath), {
      state: {
        name: name.trim(),
        email: email.trim(),
        authMethod,
      },
    });
  };

  const progressPercent =
    step === 'name' ? 33 : step === 'role' ? 59 : undefined;

  const backLabel =
    step === 'signup'
      ? 'Back to welcome'
      : step === 'verify'
        ? 'Back to sign up'
        : step === 'password'
          ? 'Back to email verification'
          : step === 'name'
            ? 'Back to previous step'
            : 'Back to your name';

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <OnboardingHeader
        onBack={handleBack}
        backLabel={backLabel}
        progressPercent={progressPercent}
      />

      {step === 'signup' && (
        <SignUpMethodStep
          email={email}
          submitting={submitting}
          googleLoading={googleLoading}
          error={error}
          oauthError={oauthError}
          loginHref={loginHref}
          onChangeEmail={(value) => {
            setEmail(value);
            if (error) setError(null);
          }}
          onGoogleSignUp={() => void handleGoogleSignUp()}
          onSubmitEmail={(e) => void handleSubmitEmail(e)}
        />
      )}

      {step === 'verify' && (
        <EmailVerifyStep
          email={email.trim()}
          otpCode={otpCode}
          submitting={submitting}
          error={error}
          statusMessage={statusMessage}
          onChangeOtp={(value) => {
            setOtpCode(value);
            if (error) setError(null);
          }}
          onResend={() => void handleResendOtp()}
          onSubmit={(e) => void handleVerifyOtp(e)}
        />
      )}

      {step === 'password' && (
        <CreatePasswordStep
          password={password}
          confirmPassword={confirmPassword}
          submitting={submitting}
          error={error}
          onChangePassword={(value) => {
            setPassword(value);
            if (error) setError(null);
          }}
          onChangeConfirmPassword={(value) => {
            setConfirmPassword(value);
            if (error) setError(null);
          }}
          onSubmit={(e) => void handleSubmitPassword(e)}
        />
      )}

      {step === 'name' && (
        <NameStep
          name={name}
          onChangeName={setName}
          onContinue={() => setStep('role')}
          loginHref={loginHref}
        />
      )}

      {step === 'role' && (
        <RoleStep
          role={role}
          onSelectRole={setRole}
          onContinue={handleContinueRole}
          showLoginLink
          loginHref={loginHref}
        />
      )}

      <GoogleAccountPickerModal
        open={showGooglePicker}
        mode="signup"
        onSelect={handlePickMockGoogleAccount}
        onClose={() => setShowGooglePicker(false)}
      />
    </div>
  );
}

export default OnboardingPage;
