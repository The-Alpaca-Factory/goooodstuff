import { useState, type FormEvent } from 'react';
import { LoadingScreen } from '../components/LoadingScreen';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { useAuthFormState } from '../hooks/useAuthFormState';
import { useHostAccountForm } from '../hooks/useHostAccountForm';
import { useEmailOtp } from '../hooks/useEmailOtp';
import { useProviderSignIn } from '../hooks/useProviderSignIn';
import { useSignInProviders } from '../hooks/useSignInProviders';
import { useStudioOnboardingForm } from '../hooks/useStudioOnboardingForm';
import { useAuthSession, useAccount } from '../store/auth';
import type { StudioAddress } from '../../shared/types';
import { useAuthActions } from '../store/useAuthActions';
import { submitHostApplication } from '../services/studioService';
import { getHostFirstName } from '../utils/hostOnboardingSummary';
import {
  FormPerUser,
  type OnboardingFormProps,
} from '../components/onboarding/FormPerUser';
import {
  derivePrimaryAreaFromAddress,
  formatStudioAddress,
} from '../utils/studioAddress';
import { CelebrationStep } from '../components/onboarding/CelebrationStep';
import { HostCategoriesStep } from '../components/onboarding/HostCategoriesStep';
import { HostEmailAuthStep } from '../components/onboarding/HostEmailAuthStep';
import { HostLocationStep } from '../components/onboarding/HostLocationStep';
import { HostStudioNameStep } from '../components/onboarding/HostStudioNameStep';
import { NameStep } from '../components/onboarding/NameStep';
import { OnboardingHeader } from '../components/onboarding/OnboardingHeader';
import { track } from '../services/analytics';
import { EXAMPLE_HOST_EMAIL } from '../utils/emailContactValidation';
import { useAccountTranslation } from '../i18n/useAccountTranslation';
import { useAuthMessage } from '../i18n/useAuthMessage';
import { usePageTitle } from '../hooks/usePageTitle';

type HostStep = 'account' | 'studioName' | 'categories' | 'location' | 'done';

function HostOnboardingForm({
  draft,
  draftOwner,
  startAgain,
}: OnboardingFormProps) {
  const { t } = useAccountTranslation();
  usePageTitle(t('hostSignUp'));
  const authMessage = useAuthMessage();
  const navigate = useNavigate();
  const { clearToast, showToast } = useAppStore();
  const { authLoading, user, getUserId } = useAuthSession();
  const { dbProfile, dbStudio, saveProfileToDb, refreshProfileAndStudio } =
    useAccount();
  const { sendEmailOtp, verifyEmailOtp } = useAuthActions();
  const providers = useSignInProviders();

  const initialName =
    draft?.name?.trim() || dbProfile?.display_name?.trim() || '';
  const initialEmail =
    draft?.email?.trim() ||
    user?.email?.trim() ||
    dbProfile?.email?.trim() ||
    '';

  const [includeAccountStep] = useState<boolean>(() => !user || !initialName);
  const [step, setStep] = useState<HostStep>(() =>
    !user || !initialName ? 'account' : 'studioName',
  );
  const { name, setName, email, setEmail, authEmail, setAuthEmail } =
    useHostAccountForm(dbProfile, user, initialName, initialEmail);
  const studio = useStudioOnboardingForm(dbStudio);
  const {
    studioName,
    teachingCategories,
    studioAddress,
    parsedCustomCategories,
  } = studio;

  const form = useAuthFormState();
  const signInWithProvider = useProviderSignIn(form);
  const otp = useEmailOtp({
    form,
    exampleEmail: EXAMPLE_HOST_EMAIL,
    sendOtp: (address) => sendEmailOtp(address),
    verifyOtp: verifyEmailOtp,
    trimCode: true,
    shortCodeMessage: 'Enter the 6-digit code from your email.',
    sendInfo: (address) =>
      t('hostSendInfo', { email: address.trim().toLowerCase() }),
    resendInfo: (address) =>
      t('hostResendInfo', { email: address.trim().toLowerCase() }),
    clearInfoOnResend: false,
    onOwnerChanged: startAgain,
  });

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleBack = () => {
    setSubmitError(null);
    if (step === 'account') {
      if (otp.sent && !user) {
        otp.restart();
        form.setStatusMessage(null);
        return;
      }
      navigate('/onboarding', {
        state: {
          step: 'role',
          name,
          email,
          authMethod: draft?.authMethod,
          ...draftOwner,
        },
      });
      return;
    }
    if (step === 'studioName') {
      if (includeAccountStep) {
        setStep('account');
      } else {
        navigate('/onboarding', {
          state: {
            step: 'role',
            name,
            email,
            authMethod: draft?.authMethod,
            ...draftOwner,
          },
        });
      }
      return;
    }
    if (step === 'categories') {
      setStep('studioName');
      return;
    }
    if (step === 'location') {
      setStep('categories');
    }
  };

  const handleSendOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await otp.send(authEmail);
  };

  const handleVerifyOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!(await otp.verify(authEmail))) return;
    const verifiedEmail = authEmail.trim().toLowerCase();
    if (!email.trim()) {
      setEmail(verifiedEmail);
    }
    showToast(t('host.verifiedToast'));
    if (name.trim()) {
      setStep('studioName');
    }
  };

  const handleFinishHostSetup = async () => {
    if (submitting) return;

    const cleanName = name.trim();
    const cleanStudioName = studioName.trim();
    const cleanAddress: StudioAddress = {
      line1: studioAddress.line1.trim(),
      ...(studioAddress.line2?.trim()
        ? { line2: studioAddress.line2.trim() }
        : {}),
      city: studioAddress.city.trim(),
      postalCode: studioAddress.postalCode.trim(),
    };
    const primaryArea = derivePrimaryAreaFromAddress(cleanAddress);
    const formattedAddress = formatStudioAddress(cleanAddress);

    if (!user) {
      setSubmitError('Please sign in first to save your Studio Profile.');
      setStep('account');
      return;
    }

    const ownerId = user.id;
    setSubmitting(true);
    setSubmitError(null);

    const profileRes = await saveProfileToDb({
      display_name: cleanName,
      interests: teachingCategories,
      custom_categories: parsedCustomCategories,
      favorite_neighborhoods: [primaryArea],
      onboarding_completed: true,
    });

    if (profileRes.error) {
      setSubmitting(false);
      setSubmitError(profileRes.error);
      return;
    }

    // The Host cannot act on a failed Admin email; the Studio still appears in the Admin queue
    const studioRes = await submitHostApplication(ownerId, {
      name: cleanStudioName,
      primaryNeighborhood: primaryArea,
      defaultMeetingPoint: formattedAddress,
      teachingCategories,
      customCategories: parsedCustomCategories,
    });

    if (studioRes.error || !studioRes.studio) {
      setSubmitting(false);
      setSubmitError(
        getUserId() !== ownerId
          ? 'Please sign in first to save your Studio Profile.'
          : (studioRes.error ??
              'Could not save your Studio Profile. Please try again.'),
      );
      return;
    }

    await refreshProfileAndStudio();
    setSubmitting(false);
    // Another User must not get the celebration or the event of this sign-up
    if (getUserId() !== ownerId) return;
    track('signup_completed', { role: 'host' });
    clearToast();
    setStep('done');
  };

  if (step === 'done') {
    const firstName = getHostFirstName(name);
    const cleanStudio =
      studioName.trim() || t('celebration.studioOf', { name: firstName });
    const primaryArea = derivePrimaryAreaFromAddress(studioAddress);

    const readyMessage = t('host.readyToast', { studio: cleanStudio });

    return (
      <CelebrationStep
        name={firstName}
        role="host"
        studioName={cleanStudio}
        interests={teachingCategories}
        customCategories={parsedCustomCategories}
        savedAreas={[primaryArea]}
        primaryActionLabel={t('celebration.createWorkshop')}
        onPrimaryAction={() => {
          showToast(readyMessage);
          navigate('/host/new', {
            replace: true,
            state: { justOnboarded: true },
          });
        }}
        onSecondaryAction={() => {
          showToast(readyMessage);
          navigate('/host', { replace: true, state: { justOnboarded: true } });
        }}
      />
    );
  }

  const progressPercent =
    step === 'account'
      ? 33
      : step === 'studioName'
        ? 65
        : step === 'categories'
          ? 76
          : 100;
  const needsAuthOnStep1 = !user;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <OnboardingHeader
        onBack={handleBack}
        backLabel={t(
          step === 'studioName' && !includeAccountStep
            ? 'back.choosePath'
            : 'back.previous',
        )}
        progressPercent={progressPercent}
        progressLabel={t('header.hostProgress')}
      />

      {step === 'studioName' &&
        dbStudio?.verification_status === 'rejected' &&
        dbStudio.rejection_note && (
          <div className="mx-6 mt-1 flex items-start gap-2.5 rounded-2xl border border-destructive/25 bg-destructive/5 px-3.5 py-3 text-[12.5px] leading-snug text-foreground">
            <AlertCircle
              size={16}
              className="mt-0.5 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold text-destructive">{t('host.feedback')}</p>
              <p className="mt-0.5 text-muted-foreground">
                {dbStudio.rejection_note}
              </p>
            </div>
          </div>
        )}

      {submitError && (
        <div
          role="alert"
          className="mx-6 mt-2 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/8 px-3.5 py-2.5 text-[12.5px] font-medium text-destructive"
        >
          <AlertCircle
            size={15}
            className="mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <span>{authMessage(submitError)}</span>
        </div>
      )}

      {step === 'account' &&
        (authLoading || (needsAuthOnStep1 && !providers) ? (
          <LoadingScreen message={t('common:justAMoment')} />
        ) : needsAuthOnStep1 ? (
          <HostEmailAuthStep
            otpSent={otp.sent}
            authEmail={authEmail}
            otpCode={otp.code}
            authError={form.error}
            authInfo={form.statusMessage}
            authSubmitting={form.submitting}
            providers={providers ?? []}
            loadingProvider={form.loadingProvider}
            oauthError={form.oauthError}
            onAuthEmailChange={(value) => {
              setAuthEmail(value);
              form.clearErrorOnEdit();
            }}
            onOtpCodeChange={otp.changeCode}
            onSendOtp={handleSendOtp}
            onVerifyOtp={handleVerifyOtp}
            onResendOtp={() => {
              void otp.resend(authEmail);
            }}
            onSelectProvider={(provider) => {
              void signInWithProvider(provider);
            }}
            onChangeEmail={otp.restart}
          />
        ) : (
          <NameStep
            name={name}
            onChangeName={setName}
            onContinue={() => setStep('studioName')}
          />
        ))}

      {step === 'studioName' && (
        <HostStudioNameStep
          studioName={studioName}
          onChangeStudioName={studio.setStudioName}
          onContinue={() => setStep('categories')}
        />
      )}

      {step === 'categories' && (
        <HostCategoriesStep
          selectedCategories={teachingCategories}
          otherSelected={studio.otherCategorySelected}
          customCategoryText={studio.customCategoryText}
          onToggleCategory={studio.toggleCategory}
          onToggleOther={studio.toggleOtherCategory}
          onChangeCustomCategoryText={studio.setCustomCategoryText}
          onContinue={() => setStep('location')}
        />
      )}

      {step === 'location' && (
        <HostLocationStep
          address={studioAddress}
          submitting={submitting}
          onChangeAddress={studio.patchStudioAddress}
          onFinish={() => {
            void handleFinishHostSetup();
          }}
        />
      )}
    </div>
  );
}

export function HostOnboardingPage() {
  return <FormPerUser form={HostOnboardingForm} />;
}

export default HostOnboardingPage;
