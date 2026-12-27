import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CreatePasswordStep } from '../components/onboarding/CreatePasswordStep';
import { EmailVerifyStep } from '../components/onboarding/EmailVerifyStep';
import { NameStep } from '../components/onboarding/NameStep';
import { OnboardingHeader } from '../components/onboarding/OnboardingHeader';
import { RoleStep } from '../components/onboarding/RoleStep';
import { SignUpMethodStep } from '../components/onboarding/SignUpMethodStep';
import { useAuthSession, useAccount } from '../store/auth';
import { useAuthActions } from '../store/useAuthActions';
import type { UserRole } from '../../shared/types';
import { useAuthFormState } from '../hooks/useAuthFormState';
import { useEmailOtp } from '../hooks/useEmailOtp';
import { useExistingAccountKeepingSaved } from '../hooks/useExistingAccountKeepingSaved';
import { useProviderSignIn } from '../hooks/useProviderSignIn';
import { useSignInProviders } from '../hooks/useSignInProviders';
import { LoadingScreen } from '../components/LoadingScreen';
import {
  appendRedirectQuery,
  resolveAuthRedirect,
} from '../../shared/utils/navigation';
import {
  FormPerUser,
  type OnboardingFormProps,
} from '../components/onboarding/FormPerUser';
import {
  evaluatePasswordRules,
  passwordsMatch,
} from '../utils/passwordValidation';
import { isPasswordPending } from '../utils/passwordPending';
import {
  getSignInMethod,
  isSocialOnlyUser,
  type SignInMethod,
} from '../utils/signInMethod';
import { EXAMPLE_GUEST_EMAIL } from '../utils/emailContactValidation';
import { useAccountTranslation } from '../i18n/useAccountTranslation';
import { usePageTitle } from '../hooks/usePageTitle';

type FlowStep = 'signup' | 'verify' | 'password' | 'name' | 'role';

function OnboardingForm({
  draft,
  draftOwner,
  holdThroughSignOut,
  startAgain,
}: OnboardingFormProps) {
  const { t } = useAccountTranslation();
  usePageTitle(t('login.signUp'));
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuthSession();
  const { dbProfile } = useAccount();
  const { sendEmailOtp, verifyEmailOtp, updatePassword, sendPasswordCode } =
    useAuthActions();
  const providers = useSignInProviders();
  const hydratedRef = useRef(false);

  const redirectPath = resolveAuthRedirect(location.search, location.state);

  const [authMethod, setAuthMethod] = useState<SignInMethod>(
    () => draft?.authMethod ?? getSignInMethod(user),
  );
  const [email, setEmail] = useState(
    () => draft?.email || user?.email?.trim() || dbProfile?.email?.trim() || '',
  );
  const [name, setName] = useState(
    () => draft?.name || dbProfile?.display_name?.trim() || '',
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<UserRole | null>(null);
  const [codeNeeded, setCodeNeeded] = useState(false);
  const [passwordCode, setPasswordCode] = useState('');
  const [resendingCode, setResendingCode] = useState(false);

  const [step, setStep] = useState<FlowStep>(() => {
    if (draft?.step === 'role' && draft.name.trim()) {
      return 'role';
    }
    if (draft?.step === 'name' || draft?.step === 'account') {
      return 'name';
    }
    if (user) {
      return 'name';
    }
    return 'signup';
  });

  // Derived, so it also holds when the saved session arrives after the first render
  const needsPassword =
    isPasswordPending(user) && !dbProfile?.onboarding_completed;
  const shownStep: FlowStep =
    needsPassword && step !== 'verify' ? 'password' : step;

  const form = useAuthFormState();
  const { error, setError, statusMessage, setStatusMessage, setSubmitting } =
    form;
  const signInWithProvider = useProviderSignIn(form, redirectPath);
  const existingAccount = useExistingAccountKeepingSaved(
    redirectPath,
    holdThroughSignOut,
  );
  const offerExistingAccount =
    isSocialOnlyUser(user) && dbProfile?.onboarding_completed === false;
  const otp = useEmailOtp({
    form,
    exampleEmail: EXAMPLE_GUEST_EMAIL,
    sendOtp: (address) => sendEmailOtp(address, redirectPath),
    verifyOtp: verifyEmailOtp,
    trimCode: false,
    shortCodeMessage: 'Enter the 6-digit code sent to your email.',
    resendInfo: (address) =>
      t('resendInfo', { email: address.trim().toLowerCase() }),
    clearInfoOnResend: true,
    onOwnerChanged: startAgain,
  });

  useEffect(() => {
    if (hydratedRef.current) return;
    const dbName = dbProfile?.display_name?.trim() || '';
    const dbEmail = user?.email?.trim() || dbProfile?.email?.trim() || '';
    if (!dbName && !dbEmail) return;
    hydratedRef.current = true;
    if (!name && dbName) setName(dbName);
    if (!email && dbEmail) setEmail(dbEmail);
    if (user && step === 'signup') {
      setStep('name');
    }
  }, [dbProfile, user, name, email, step]);

  const loginHref = appendRedirectQuery('/login', redirectPath);

  const handleBack = () => {
    setError(null);
    setStatusMessage(null);
    if (shownStep === 'role') {
      setStep('name');
      return;
    }
    if (shownStep === 'name') {
      if (user) {
        navigate('/discover', { replace: true });
        return;
      }
      setStep(authMethod === 'email' ? 'password' : 'signup');
      return;
    }
    if (shownStep === 'password') {
      // The email code already signed the User in, so there is no code step to go back to
      navigate('/discover', { replace: true });
      return;
    }
    if (shownStep === 'verify') {
      otp.setCode('');
      setStep('signup');
      return;
    }
    navigate('/discover', { replace: true });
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

  const requestPasswordCode = async (userId: string) => {
    setError(null);
    setStatusMessage(null);
    const { error: sendError, ownerChanged } = await sendPasswordCode(userId);
    // FormPerUser starts the form again for the new User, so they get no message
    if (sendError && !ownerChanged) setError(sendError);
    return !sendError;
  };

  const handleResendPasswordCode = async () => {
    if (!user) return;
    setResendingCode(true);
    if (await requestPasswordCode(user.id)) {
      setPasswordCode('');
      setStatusMessage(
        t('resendInfo', { email: user?.email?.trim() || email.trim() }),
      );
    }
    setResendingCode(false);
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
    setStatusMessage(null);
    if (user) {
      setSubmitting(true);
      const result = await updatePassword(
        user.id,
        password,
        codeNeeded ? passwordCode : undefined,
      );
      if (result.ownerChanged) {
        setSubmitting(false);
        return;
      }
      if (result.needsCode) {
        setCodeNeeded(true);
        setPasswordCode('');
        await requestPasswordCode(user.id);
        setSubmitting(false);
        return;
      }
      setSubmitting(false);
      if (result.error) {
        setError(result.error);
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
        ...draftOwner,
      },
    });
  };

  const progressPercent =
    shownStep === 'name' ? 33 : shownStep === 'role' ? 59 : undefined;

  const backLabel = t(
    shownStep === 'signup'
      ? 'back.discover'
      : shownStep === 'verify'
        ? 'back.signUp'
        : shownStep === 'password'
          ? 'back.discover'
          : shownStep === 'name'
            ? 'back.previousStep'
            : 'back.name',
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <OnboardingHeader
        onBack={handleBack}
        backLabel={backLabel}
        backDisabled={existingAccount.pending}
        progressPercent={progressPercent}
      />

      {shownStep === 'signup' && !providers && (
        <LoadingScreen message={t('common:loading')} />
      )}

      {shownStep === 'signup' && providers && (
        <SignUpMethodStep
          email={email}
          submitting={form.submitting}
          providers={providers}
          loadingProvider={form.loadingProvider}
          error={error}
          oauthError={form.oauthError}
          loginHref={loginHref}
          onChangeEmail={(value) => {
            setEmail(value);
            form.clearErrorOnEdit();
          }}
          onSelectProvider={(provider) => void signInWithProvider(provider)}
          onSubmitEmail={(e) => void handleSubmitEmail(e)}
        />
      )}

      {shownStep === 'verify' && (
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

      {shownStep === 'password' && (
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
          emailCode={
            codeNeeded
              ? {
                  email: user?.email?.trim() || email.trim(),
                  value: passwordCode,
                  statusMessage,
                  resending: resendingCode,
                  onChange: (value) => {
                    setPasswordCode(value);
                    form.clearErrorOnEdit();
                  },
                  onResend: () => void handleResendPasswordCode(),
                }
              : undefined
          }
        />
      )}

      {shownStep === 'name' && (
        <NameStep
          name={name}
          onChangeName={setName}
          onContinue={() => setStep('role')}
          loginHref={loginHref}
          // Sign-out ends the offer before the page moves on; the held form and this keep it
          existingAccount={
            offerExistingAccount || existingAccount.pending
              ? existingAccount
              : undefined
          }
        />
      )}

      {shownStep === 'role' && (
        <RoleStep
          role={role}
          onSelectRole={setRole}
          onContinue={handleContinueRole}
          showLoginLink
          loginHref={loginHref}
        />
      )}
    </div>
  );
}

export function OnboardingPage() {
  return <FormPerUser form={OnboardingForm} />;
}

export default OnboardingPage;
