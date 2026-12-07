import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { parseCustomCategories } from '../utils/personalization';
import { useAuth } from '../store/auth';
import { ALL_CATEGORIES } from '../data/listings';
import type { ListingCategory } from '../types';
import type { StudioVerificationStatus } from '../lib/supabase';
import { submitHostApplication } from '../services/studioService';
import { validateEmailAddress } from '../utils/emailContactValidation';
import {
  buildHostSummaryPills,
  getHostFirstName,
} from '../utils/hostOnboardingSummary';
import { AccountStep } from '../components/onboarding/AccountStep';
import { HostStudioStep } from '../components/onboarding/HostStudioStep';
import { HostCategoriesStep } from '../components/onboarding/HostCategoriesStep';
import { HostEmailAuthStep } from '../components/onboarding/HostEmailAuthStep';
import { HostApplicationSentStep } from '../components/onboarding/HostApplicationSentStep';
import { HostOnboardingHeader } from '../components/onboarding/HostOnboardingHeader';

type HostStep = 1 | 2 | 3 | 4;

export function HostOnboardingPage() {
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

  const [step, setStep] = useState<HostStep>(1);
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [studioName, setStudioName] = useState('');
  const [primaryArea, setPrimaryArea] = useState('Ari');
  const [hostBio, setHostBio] = useState('');
  const [teachingCategories, setTeachingCategories] = useState<
    ListingCategory[]
  >([]);
  const [otherCategorySelected, setOtherCategorySelected] = useState(false);
  const [customCategoryText, setCustomCategoryText] = useState('');

  const [authEmail, setAuthEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedStatus, setSubmittedStatus] =
    useState<StudioVerificationStatus>('pending');

  useEffect(() => {
    if (!dbProfile || hydratedProfileRef.current) return;
    hydratedProfileRef.current = true;
    if (dbProfile.display_name.trim()) {
      setName(dbProfile.display_name.trim());
    }
    if (dbProfile.contact_phone_or_line?.trim()) {
      setContact(dbProfile.contact_phone_or_line.trim());
    }
  }, [dbProfile]);

  useEffect(() => {
    if (!dbStudio || hydratedStudioRef.current) return;
    hydratedStudioRef.current = true;
    if (dbStudio.name.trim()) {
      setStudioName(dbStudio.name.trim());
    }
    if (dbStudio.primary_neighborhood.trim()) {
      setPrimaryArea(dbStudio.primary_neighborhood.trim());
    }
    if (dbStudio.bio.trim()) {
      setHostBio(dbStudio.bio.trim());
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
    setSubmittedStatus(dbStudio.verification_status);
  }, [dbStudio]);

  const handleBack = () => {
    if (step === 1) {
      if (otpSent && isSupabaseConfigured && !user) {
        setOtpSent(false);
        setOtpCode('');
        setAuthError(null);
        setAuthInfo(null);
        return;
      }
      navigate('/onboarding');
      return;
    }
    if (step > 1 && step <= 3) {
      setSubmitError(null);
      setStep((prev) => (prev - 1) as HostStep);
    }
  };

  const handleToggleCategory = (category: ListingCategory) => {
    setTeachingCategories((prev) =>
      prev.includes(category)
        ? prev.filter((item) => item !== category)
        : [...prev, category],
    );
  };

  const handleToggleOtherCategory = () => {
    setOtherCategorySelected((prev) => !prev);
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
    showToast('Email verified — continue setting up your Studio!');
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

  const cleanPrimaryArea = primaryArea.trim() || 'Ari';
  const parsedCustomCategories = otherCategorySelected
    ? parseCustomCategories(customCategoryText)
    : [];

  const handleFinishHostSetup = async (skipCustom = false) => {
    if (submitting) return;
    const customCategories = skipCustom ? [] : parsedCustomCategories;
    if (skipCustom) {
      setOtherCategorySelected(false);
      setCustomCategoryText('');
    }

    const cleanName = name.trim();
    const cleanContact = contact.trim();
    const cleanStudioName = studioName.trim();
    const cleanBio = hostBio.trim();

    if (isSupabaseConfigured) {
      if (!user) {
        setSubmitError(
          'Please sign in first to submit your Studio application.',
        );
        setStep(1);
        return;
      }

      setSubmitting(true);
      setSubmitError(null);

      const profileRes = await saveProfileToDb({
        display_name: cleanName,
        contact_phone_or_line: cleanContact || null,
        interests: teachingCategories,
        custom_categories: customCategories,
        favorite_neighborhoods: [cleanPrimaryArea],
        onboarding_completed: true,
      });

      if (profileRes.error) {
        setSubmitting(false);
        setSubmitError(profileRes.error);
        return;
      }

      const studioRes = await submitHostApplication({
        name: cleanStudioName,
        bio: cleanBio,
        primaryNeighborhood: cleanPrimaryArea,
        teachingCategories,
        customCategories,
      });

      if (studioRes.error || !studioRes.studio) {
        setSubmitting(false);
        setSubmitError(
          studioRes.error ??
            'Could not submit your Studio application. Please try again.',
        );
        return;
      }

      setSubmittedStatus(studioRes.studio.verification_status);
      await refreshProfileAndStudio();
      setSubmitting(false);
      clearToast();
      setStep(4);
      return;
    }

    // Graceful local fallback when Supabase env vars are not configured
    completeHostOnboarding({
      name: cleanName,
      contact: cleanContact,
      studioName: cleanStudioName,
      hostBio: cleanBio || undefined,
      primaryArea: cleanPrimaryArea,
      teachingCategories,
      customCategories,
    });
    setSubmittedStatus('pending');
    clearToast();
    setStep(4);
  };

  if (step === 4) {
    const firstName = getHostFirstName(name);
    const cleanStudio = studioName.trim() || firstName;
    const { visiblePills, remainingCount } = buildHostSummaryPills(
      cleanPrimaryArea,
      teachingCategories,
      parsedCustomCategories,
    );

    const isApproved = submittedStatus === 'approved';
    const triggerWelcomeToast = () => {
      showToast(
        isApproved
          ? `Welcome to Host Studio, ${cleanStudio}!`
          : `${cleanStudio} submitted for Host Verification!`,
      );
    };

    return (
      <HostApplicationSentStep
        cleanStudio={cleanStudio}
        isApproved={isApproved}
        visiblePills={visiblePills}
        remainingCount={remainingCount}
        onCreateFirstWorkshop={() => {
          triggerWelcomeToast();
          navigate('/host/new', { replace: true });
        }}
        onGoToHostStudio={() => {
          triggerWelcomeToast();
          navigate('/host', { replace: true });
        }}
      />
    );
  }

  const showSkip = step === 3 && !submitting;
  const needsAuthOnStep1 = isSupabaseConfigured && !user;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <HostOnboardingHeader
        step={step}
        showSkip={showSkip}
        onBack={handleBack}
        onSkip={() => {
          void handleFinishHostSetup(true);
        }}
      />

      {step === 2 &&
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

      {step === 1 &&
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
          <AccountStep
            variant="host"
            name={name}
            contact={contact}
            onChangeName={setName}
            onChangeContact={setContact}
            onContinue={() => setStep(2)}
          />
        ))}

      {step === 2 && (
        <HostStudioStep
          studioName={studioName}
          primaryArea={primaryArea}
          hostBio={hostBio}
          onChangeStudioName={setStudioName}
          onChangePrimaryArea={setPrimaryArea}
          onChangeHostBio={setHostBio}
          onContinue={() => setStep(3)}
        />
      )}

      {step === 3 && (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <HostCategoriesStep
            selectedCategories={teachingCategories}
            otherSelected={otherCategorySelected}
            customCategoryText={customCategoryText}
            onToggleCategory={handleToggleCategory}
            onToggleOther={handleToggleOtherCategory}
            onChangeCustomCategoryText={setCustomCategoryText}
            onFinish={() => {
              void handleFinishHostSetup(false);
            }}
          />
          {submitting && (
            <div
              aria-live="polite"
              className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-background/85 backdrop-blur-xs"
            >
              <Loader2
                size={28}
                className="animate-spin text-[var(--ink)]"
                aria-hidden="true"
              />
              <p className="mt-3 text-[14px] font-bold text-foreground">
                Submitting your Studio for Host Verification...
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default HostOnboardingPage;
