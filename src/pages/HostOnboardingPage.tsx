import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { parseCustomCategories } from '../utils/personalization';
import { useAuth } from '../store/auth';
import { ALL_CATEGORIES } from '../data/listings';
import type { ListingCategory, StudioAddress } from '../types';
import { submitHostApplication } from '../services/studioService';
import { validateEmailAddress } from '../utils/emailContactValidation';
import { getHostFirstName } from '../utils/hostOnboardingSummary';
import { readOnboardingDraft } from '../utils/onboardingDraft';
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

type HostStep = 'account' | 'studioName' | 'categories' | 'location' | 'done';

export function HostOnboardingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { completeHostOnboarding, clearToast, showToast } = useAppStore();
  const {
    isSupabaseConfigured,
    authLoading,
    user,
    dbProfile,
    dbStudio,
    sendEmailOtp,
    verifyEmailOtp,
    signInWithGoogle,
    saveProfileToDb,
    refreshProfileAndStudio,
  } = useAuth();

  const hydratedProfileRef = useRef(false);
  const hydratedStudioRef = useRef(false);

  const initialDraft = readOnboardingDraft(location.state);
  const initialName =
    initialDraft?.name?.trim() || dbProfile?.display_name?.trim() || '';
  const initialEmail =
    initialDraft?.email?.trim() ||
    user?.email?.trim() ||
    dbProfile?.email?.trim() ||
    '';

  const [includeAccountStep] = useState<boolean>(
    () => (isSupabaseConfigured && !user) || !initialName,
  );
  const [step, setStep] = useState<HostStep>(() =>
    (isSupabaseConfigured && !user) || !initialName ? 'account' : 'studioName',
  );
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [studioName, setStudioName] = useState('');
  const [teachingCategories, setTeachingCategories] = useState<
    ListingCategory[]
  >([]);
  const [otherCategorySelected, setOtherCategorySelected] = useState(false);
  const [customCategoryText, setCustomCategoryText] = useState('');
  const [studioAddress, setStudioAddress] = useState<StudioAddress>({
    line1: '',
    line2: '',
    city: '',
    postalCode: '',
  });

  const [authEmail, setAuthEmail] = useState(initialEmail);
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!dbProfile || hydratedProfileRef.current) return;
    hydratedProfileRef.current = true;
    if (!name && dbProfile.display_name.trim()) {
      setName(dbProfile.display_name.trim());
    }
    const dbEmail = user?.email?.trim() || dbProfile.email?.trim() || '';
    if (!email && dbEmail) {
      setEmail(dbEmail);
    }
    if (!authEmail && dbEmail) {
      setAuthEmail(dbEmail);
    }
  }, [dbProfile, user, name, email, authEmail]);

  useEffect(() => {
    if (!dbStudio || hydratedStudioRef.current) return;
    hydratedStudioRef.current = true;
    if (dbStudio.name.trim()) {
      setStudioName(dbStudio.name.trim());
    }
    if (dbStudio.primary_neighborhood.trim() && !studioAddress.city) {
      setStudioAddress((prev) => ({
        ...prev,
        city: prev.city || dbStudio.primary_neighborhood.trim(),
      }));
    }
    const valid = new Set<string>(ALL_CATEGORIES);
    const dbCategories = (dbStudio.teaching_categories ?? []).filter(
      (cat): cat is ListingCategory => valid.has(cat),
    );
    if (dbCategories.length > 0) {
      setTeachingCategories(dbCategories);
    }
    if (dbStudio.custom_categories?.length > 0) {
      setOtherCategorySelected(true);
      setCustomCategoryText(dbStudio.custom_categories.join(', '));
    }
  }, [dbStudio, studioAddress.city]);

  const handleBack = () => {
    setSubmitError(null);
    if (step === 'account') {
      if (otpSent && isSupabaseConfigured && !user) {
        setOtpSent(false);
        setOtpCode('');
        setAuthError(null);
        setAuthInfo(null);
        return;
      }
      navigate('/onboarding', {
        state: {
          step: 'role',
          name,
          email,
          authMethod: initialDraft?.authMethod,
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
            authMethod: initialDraft?.authMethod,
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

  const handleToggleCategory = (category: ListingCategory) => {
    setTeachingCategories((prev) =>
      prev.includes(category)
        ? prev.filter((item) => item !== category)
        : [...prev, category],
    );
  };

  const handleSendOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateEmailAddress(
      authEmail,
      'ploy@goooodstuff.th',
    );
    if (validationError) {
      setAuthError(validationError);
      return;
    }
    setAuthError(null);
    setAuthInfo(null);
    setAuthSubmitting(true);
    const { error } = await sendEmailOtp(authEmail);
    setAuthSubmitting(false);
    if (error) {
      setAuthError(error);
      return;
    }
    setOtpSent(true);
    setAuthInfo(
      `We sent a 6-digit verification code to ${authEmail.trim().toLowerCase()}.`,
    );
  };

  const handleVerifyOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const cleaned = otpCode.trim().replace(/\s+/g, '');
    if (cleaned.length < 6) {
      setAuthError('Enter the 6-digit code from your email.');
      return;
    }
    setAuthError(null);
    setAuthSubmitting(true);
    const { error } = await verifyEmailOtp(authEmail, cleaned);
    setAuthSubmitting(false);
    if (error) {
      setAuthError(error);
      return;
    }
    const verifiedEmail = authEmail.trim().toLowerCase();
    if (!email.trim()) {
      setEmail(verifiedEmail);
    }
    showToast('Email verified — continue setting up your Studio!');
    if (name.trim()) {
      setStep('studioName');
    }
  };

  const handleResendOtp = async () => {
    setAuthError(null);
    setAuthSubmitting(true);
    const { error } = await sendEmailOtp(authEmail);
    setAuthSubmitting(false);
    if (error) {
      setAuthError(error);
      return;
    }
    setAuthInfo(`New code sent to ${authEmail.trim().toLowerCase()}.`);
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setGoogleLoading(true);
    const { error } = await signInWithGoogle();
    setGoogleLoading(false);
    if (error) {
      setAuthError(error);
    }
  };

  const parsedCustomCategories = otherCategorySelected
    ? parseCustomCategories(customCategoryText)
    : [];

  const handleFinishHostSetup = async () => {
    if (submitting) return;

    const cleanName = name.trim();
    const cleanEmail = email.trim();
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

    if (isSupabaseConfigured) {
      if (!user) {
        setSubmitError('Please sign in first to save your Studio Profile.');
        setStep('account');
        return;
      }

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

      const studioRes = await submitHostApplication({
        name: cleanStudioName,
        primaryNeighborhood: primaryArea,
        defaultMeetingPoint: formattedAddress,
        teachingCategories,
        customCategories: parsedCustomCategories,
      });

      if (studioRes.error || !studioRes.studio) {
        setSubmitting(false);
        setSubmitError(
          studioRes.error ??
            'Could not save your Studio Profile. Please try again.',
        );
        return;
      }

      await refreshProfileAndStudio();
      setSubmitting(false);
      track('signup_completed', { role: 'host' });
      clearToast();
      setStep('done');
      return;
    }

    completeHostOnboarding({
      name: cleanName,
      email: cleanEmail,
      studioName: cleanStudioName,
      defaultMeetingPoint: formattedAddress || undefined,
      primaryArea,
      studioAddress: cleanAddress,
      teachingCategories,
      customCategories: parsedCustomCategories,
    });
    track('signup_completed', { role: 'host' });
    clearToast();
    setStep('done');
  };

  if (step === 'done') {
    const firstName = getHostFirstName(name);
    const cleanStudio = studioName.trim() || `${firstName}'s Studio`;
    const primaryArea = derivePrimaryAreaFromAddress(studioAddress);

    const readyMessage = `${cleanStudio} Studio Profile created — publish free workshops now or verify later for paid workshops.`;

    return (
      <CelebrationStep
        name={firstName}
        role="host"
        studioName={cleanStudio}
        interests={teachingCategories}
        customCategories={parsedCustomCategories}
        savedAreas={[primaryArea]}
        primaryActionLabel="CREATE MY WORKSHOP"
        onPrimaryAction={() => {
          showToast(readyMessage);
          navigate('/host/new', { replace: true });
        }}
        onSecondaryAction={() => {
          showToast(readyMessage);
          navigate('/host', { replace: true });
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
  const needsAuthOnStep1 = isSupabaseConfigured && !user;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <OnboardingHeader
        onBack={handleBack}
        backLabel={
          step === 'studioName' && !includeAccountStep
            ? 'Back to choose your path'
            : 'Previous step'
        }
        progressPercent={progressPercent}
        progressLabel="Host sign up progress"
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
              <p className="font-bold text-destructive">
                Host Verification feedback
              </p>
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
          <span>{submitError}</span>
        </div>
      )}

      {step === 'account' &&
        (authLoading && isSupabaseConfigured ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
            <Loader2
              size={28}
              className="animate-spin text-[var(--ink)]"
              aria-hidden="true"
            />
            <p className="mt-3 text-[13.5px] font-medium text-muted-foreground">
              Checking your session...
            </p>
          </div>
        ) : needsAuthOnStep1 ? (
          <HostEmailAuthStep
            otpSent={otpSent}
            authEmail={authEmail}
            otpCode={otpCode}
            authError={authError}
            authInfo={authInfo}
            authSubmitting={authSubmitting}
            googleLoading={googleLoading}
            onAuthEmailChange={(value) => {
              setAuthEmail(value);
              if (authError) setAuthError(null);
            }}
            onOtpCodeChange={(value) => {
              setOtpCode(value);
              if (authError) setAuthError(null);
            }}
            onSendOtp={handleSendOtp}
            onVerifyOtp={handleVerifyOtp}
            onResendOtp={() => {
              void handleResendOtp();
            }}
            onGoogleSignIn={() => {
              void handleGoogleSignIn();
            }}
            onChangeEmail={() => {
              setOtpSent(false);
              setOtpCode('');
              setAuthError(null);
            }}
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
          onChangeStudioName={setStudioName}
          onContinue={() => setStep('categories')}
        />
      )}

      {step === 'categories' && (
        <HostCategoriesStep
          selectedCategories={teachingCategories}
          otherSelected={otherCategorySelected}
          customCategoryText={customCategoryText}
          onToggleCategory={handleToggleCategory}
          onToggleOther={() => setOtherCategorySelected((prev) => !prev)}
          onChangeCustomCategoryText={setCustomCategoryText}
          onContinue={() => setStep('location')}
        />
      )}

      {step === 'location' && (
        <HostLocationStep
          address={studioAddress}
          submitting={submitting}
          onChangeAddress={(patch) =>
            setStudioAddress((prev) => ({ ...prev, ...patch }))
          }
          onFinish={() => {
            void handleFinishHostSetup();
          }}
        />
      )}
    </div>
  );
}

export default HostOnboardingPage;
