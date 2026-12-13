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
import { useAuthSession, useAccount } from '../store/auth';
import { useAuthActions } from '../store/useAuthActions';
import type { UserRole } from '../types';
import { useAuthFormState } from '../hooks/useAuthFormState';
import { useEmailOtp } from '../hooks/useEmailOtp';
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
  const { isSupabaseConfigured, user } = useAuthSession();
  const { dbProfile } = useAccount();
  const { sendEmailOtp, verifyEmailOtp, updatePassword, signInWithGoogle } =
    useAuthActions();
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

  const [showGooglePicker, setShowGooglePicker] = useState(false);
  const form = useAuthFormState();
  const {
    error,
    setError,
    setOauthError,
    setStatusMessage,
    setSubmitting,
    setGoogleLoading,
  } = form;
  const otp = useEmailOtp({
    form,
    remote: isSupabaseConfigured,
    exampleEmail: 'mint@example.com',
    sendOtp: (address) => sendEmailOtp(address, redirectPath),
    verifyOtp: verifyEmailOtp,
    trimCode: false,
    shortCodeMessage: 'Enter the 6-digit code sent to your email.',
    resendInfo: (address) =>
      `A new 6-digit code was sent to ${address.trim().toLowerCase()}.`,
    clearInfoOnResend: true,
  });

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
      otp.setCode('');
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
    const sent = await otp.send(email, () => setAuthMethod('email'));
    if (sent) setStep('verify');
  };

  const handleVerifyOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (await otp.verify(email)) setStep('password');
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
          submitting={form.submitting}
          googleLoading={form.googleLoading}
          error={error}
          oauthError={form.oauthError}
          loginHref={loginHref}
          onChangeEmail={(value) => {
            setEmail(value);
            form.clearErrorOnEdit();
          }}
          onGoogleSignUp={() => void handleGoogleSignUp()}
          onSubmitEmail={(e) => void handleSubmitEmail(e)}
        />
      )}

      {step === 'verify' && (
        <EmailVerifyStep
          email={email.trim()}
          otpCode={otp.code}
          submitting={form.submitting}
          error={error}
          statusMessage={form.statusMessage}
          onChangeOtp={otp.changeCode}
          onResend={() => void otp.resend(email)}
          onSubmit={(e) => void handleVerifyOtp(e)}
        />
      )}

      {step === 'password' && (
        <CreatePasswordStep
          password={password}
          confirmPassword={confirmPassword}
          submitting={form.submitting}
          error={error}
          onChangePassword={(value) => {
            setPassword(value);
            form.clearErrorOnEdit();
          }}
          onChangeConfirmPassword={(value) => {
            setConfirmPassword(value);
            form.clearErrorOnEdit();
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
