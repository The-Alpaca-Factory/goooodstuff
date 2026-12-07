import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  ShieldCheck,
  Sparkles,
  Store,
} from 'lucide-react';
import { useAppStore } from '../store/appStore';
import { parseCustomCategories } from '../utils/personalization';
import { useAuth } from '../store/auth';
import { ALL_CATEGORIES } from '../data/listings';
import type { ListingCategory } from '../types';
import type { StudioVerificationStatus } from '../lib/supabase';
import { submitHostApplication } from '../services/studioService';
import { AccountStep } from '../components/onboarding/AccountStep';
import { HostStudioStep } from '../components/onboarding/HostStudioStep';
import { HostCategoriesStep } from '../components/onboarding/HostCategoriesStep';
import { CatOnHillIllustration, GooodStuffLogo } from '../components/Brand';
import { CategoryIcon } from '../components/CategoryIcon';

type HostStep = 1 | 2 | 3 | 4;

type SummaryPill =
  | { kind: 'area'; label: string }
  | { kind: 'interest'; label: ListingCategory }
  | { kind: 'custom'; label: string };

function validateEmailAddress(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Please enter your email address.';
  }
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return emailPattern.test(trimmed)
    ? null
    : 'Please enter a valid email address (e.g. ploy@goooodstuff.th).';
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
      (cat): cat is ListingCategory => valid.has(cat)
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
        : [...prev, category]
    );
  };

  const handleToggleOtherCategory = () => {
    setOtherCategorySelected((prev) => !prev);
  };

  const handleSendOtp = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const validationError = validateEmailAddress(authEmail);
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
      `We sent a 6-digit verification code to ${authEmail.trim().toLowerCase()}.`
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
        setSubmitError('Please sign in first to submit your Studio application.');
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
          studioRes.error ?? 'Could not submit your Studio application. Please try again.'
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
    const firstName = name.trim().split(/\s+/)[0] || 'Host';
    const cleanStudio = studioName.trim() || firstName;
    const allPills: SummaryPill[] = [
      { kind: 'area', label: cleanPrimaryArea },
      ...teachingCategories.map(
        (label): SummaryPill => ({ kind: 'interest', label })
      ),
      ...parsedCustomCategories.map(
        (label): SummaryPill => ({ kind: 'custom', label })
      ),
    ];
    const visiblePills = allPills.slice(0, 5);
    const remainingCount = Math.max(0, allPills.length - visiblePills.length);

    const isApproved = submittedStatus === 'approved';
    const triggerWelcomeToast = () => {
      showToast(
        isApproved
          ? `Welcome to Host Studio, ${cleanStudio}!`
          : `${cleanStudio} submitted for Host Verification!`
      );
    };

    return (
      <main className="flex min-h-0 flex-1 flex-col items-center justify-between overflow-y-auto bg-[var(--brand)] px-6 pb-8 pt-8 text-[var(--brand-foreground)]">
        <div className="mt-1 flex shrink-0 flex-col items-center">
          <GooodStuffLogo color="white" size="md" showTagline />
        </div>

        <div className="my-auto flex flex-col items-center py-2">
          <CatOnHillIllustration className="h-auto w-[224px] max-w-full" />

          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-3.5 py-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.08em] text-[var(--brand)] shadow-xs">
            {isApproved ? (
              <ShieldCheck size={13} strokeWidth={2.5} aria-hidden="true" />
            ) : (
              <Clock size={13} strokeWidth={2.5} aria-hidden="true" />
            )}
            <span>
              {isApproved
                ? 'Host Verification · Approved'
                : 'Host Verification · Submitted'}
            </span>
          </span>

          <h1 className="gs-title mt-3 text-center text-[36px] leading-[1.02] text-[var(--brand-foreground)]">
            {isApproved
              ? `Ready to host, ${cleanStudio}!`
              : `Application sent, ${cleanStudio}!`}
          </h1>

          <p className="mt-2.5 max-w-[320px] text-center text-[14px] font-bold leading-[1.48] tracking-[-0.01em] text-[var(--brand-foreground)]">
            {isApproved
              ? 'Your Studio is verified. Create your next workshop, add your PromptPay QR, and go live on Discover.'
              : 'Your Studio is submitted for one-time Host Verification. You can draft your first workshop right away — it will be ready to publish once approved!'}
          </p>

          {visiblePills.length > 0 && (
            <div
              aria-label="Your studio summary"
              className="mt-4 flex max-w-[340px] flex-wrap items-center justify-center gap-1.5"
            >
              {visiblePills.map((pill) => (
                <span
                  key={`${pill.kind}-${pill.label}`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)]/14 px-3 py-1 text-[12px] font-bold text-[var(--brand-foreground)] ring-1 ring-[var(--ink)]/10"
                >
                  {pill.kind === 'interest' ? (
                    <CategoryIcon
                      category={pill.label}
                      size={12}
                      strokeWidth={2.3}
                    />
                  ) : pill.kind === 'custom' ? (
                    <Sparkles size={11} strokeWidth={2.4} aria-hidden="true" />
                  ) : (
                    <MapPin size={11} strokeWidth={2.4} aria-hidden="true" />
                  )}
                  <span>{pill.label}</span>
                </span>
              ))}

              {remainingCount > 0 && (
                <span className="inline-flex items-center rounded-full bg-[var(--ink)]/20 px-2.5 py-1 text-[12px] font-bold text-[var(--brand-foreground)]">
                  +{remainingCount} more
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex w-full shrink-0 flex-col items-center gap-3 pt-4">
          <button
            type="button"
            onClick={() => {
              triggerWelcomeToast();
              navigate('/host/new', { replace: true });
            }}
            className="gs-btn w-full bg-[var(--ink)] text-[var(--ink-foreground)] shadow-lg hover:opacity-95"
          >
            <span>
              {isApproved ? 'Create First Workshop' : 'Draft First Workshop'}
            </span>
            <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerWelcomeToast();
              navigate('/host', { replace: true });
            }}
            className="py-1 text-[13.5px] font-bold text-[var(--brand-foreground)] underline decoration-[var(--brand-foreground)]/60 decoration-2 underline-offset-4 transition hover:opacity-80"
          >
            Go to Host Studio
          </button>
        </div>
      </main>
    );
  }

  const progressPercent = step === 1 ? 33 : step === 2 ? 66 : 100;
  const showSkip = step === 3 && !submitting;
  const needsAuthOnStep1 = isSupabaseConfigured && !user;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="shrink-0 px-5 pb-3 pt-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            aria-label={step === 1 ? 'Back to role chooser' : 'Previous step'}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/85 text-foreground transition hover:bg-secondary active:scale-95"
          >
            <ArrowLeft size={19} strokeWidth={2.2} aria-hidden="true" />
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[12px] font-bold tracking-wide text-foreground">
            <Store
              size={13}
              strokeWidth={2.3}
              className="text-success"
              aria-hidden="true"
            />
            <span>Host · Step {step} of 3</span>
          </span>

          {showSkip ? (
            <button
              type="button"
              onClick={() => {
                void handleFinishHostSetup(true);
              }}
              className="flex h-10 items-center justify-center rounded-full px-3 text-[13px] font-bold text-muted-foreground transition hover:bg-secondary hover:text-foreground active:scale-95"
            >
              Skip
            </button>
          ) : (
            <div className="h-10 w-10 shrink-0" aria-hidden="true" />
          )}
        </div>

        <div
          role="progressbar"
          aria-label="Host sign up progress"
          aria-valuenow={step}
          aria-valuemin={1}
          aria-valuemax={3}
          className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="h-full rounded-full bg-[var(--brand)] transition-all duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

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
          <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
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
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 overflow-y-auto px-6 pb-6 pt-3">
              <h1 className="gs-title text-[36px] leading-[1.03] text-foreground">
                {otpSent ? 'Verify your email' : 'Sign in to apply as a Host'}
              </h1>
              <p className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">
                {otpSent
                  ? 'Enter the 6-digit code we emailed you so we can link your Studio application to your Goooodstuff account.'
                  : 'We use one Goooodstuff login for hosting and booking. Verify your email to submit your Studio for one-time Host Verification.'}
              </p>

              {!otpSent ? (
                <form
                  onSubmit={handleSendOtp}
                  noValidate
                  className="mt-6 space-y-4"
                >
                  <div>
                    <label
                      htmlFor="host-auth-email"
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
                        id="host-auth-email"
                        type="email"
                        value={authEmail}
                        onChange={(e) => {
                          setAuthEmail(e.target.value);
                          if (authError) setAuthError(null);
                        }}
                        placeholder="ploy@goooodstuff.th"
                        autoComplete="email"
                        autoFocus
                        aria-invalid={Boolean(authError)}
                        className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[15px] font-medium text-foreground placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                          authError
                            ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                            : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                        }`}
                      />
                    </div>
                  </div>

                  {authError && (
                    <p
                      role="alert"
                      className="text-[12.5px] font-medium text-destructive"
                    >
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95"
                  >
                    {authSubmitting ? (
                      <>
                        <Loader2 size={17} className="animate-spin" />
                        <span>Sending code...</span>
                      </>
                    ) : (
                      <>
                        <span>Send 6-Digit Code</span>
                        <ArrowRight size={17} strokeWidth={2.4} />
                      </>
                    )}
                  </button>

                  <div className="relative py-2">
                    <div
                      className="absolute inset-0 flex items-center"
                      aria-hidden="true"
                    >
                      <div className="w-full border-t border-border" />
                    </div>
                    <div className="relative flex justify-center">
                      <span className="bg-background px-3 text-[12px] font-semibold uppercase tracking-wider text-muted-foreground">
                        or
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void handleGoogleSignIn();
                    }}
                    disabled={googleLoading}
                    className="flex h-13 w-full cursor-pointer items-center justify-center gap-2.5 rounded-2xl border border-border bg-white px-4 text-[14.5px] font-bold text-foreground transition hover:border-[var(--ink)]/40 active:scale-[0.985] disabled:opacity-50"
                  >
                    {googleLoading ? (
                      <Loader2 size={17} className="animate-spin" />
                    ) : (
                      <GoogleIcon />
                    )}
                    <span>Continue with Google</span>
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={handleVerifyOtp}
                  noValidate
                  className="mt-6 space-y-4"
                >
                  {authInfo && (
                    <div className="rounded-2xl border border-border bg-secondary/55 px-4 py-3 text-[13px] font-medium text-foreground">
                      {authInfo}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="host-auth-otp"
                      className="mb-2 block text-[13px] font-bold tracking-tight text-foreground"
                    >
                      6-Digit Email Code
                    </label>
                    <div className="relative">
                      <KeyRound
                        size={17}
                        strokeWidth={2}
                        aria-hidden="true"
                        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                      />
                      <input
                        id="host-auth-otp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={otpCode}
                        onChange={(e) => {
                          setOtpCode(e.target.value);
                          if (authError) setAuthError(null);
                        }}
                        placeholder="123456"
                        autoFocus
                        aria-invalid={Boolean(authError)}
                        className={`h-13.5 w-full rounded-2xl border bg-white pl-11 pr-4 text-[17px] font-bold tracking-[0.22em] text-foreground placeholder:tracking-normal placeholder:text-muted-foreground/75 transition focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-secondary disabled:text-muted-foreground ${
                          authError
                            ? 'border-destructive focus:border-destructive focus:ring-destructive/15'
                            : 'border-border focus:border-[var(--ink)] focus:ring-[var(--ink)]/10'
                        }`}
                      />
                    </div>
                  </div>

                  {authError && (
                    <p
                      role="alert"
                      className="text-[12.5px] font-medium text-destructive"
                    >
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="gs-btn w-full bg-[var(--ink)] text-[var(--ink-foreground)] hover:opacity-95"
                  >
                    {authSubmitting ? (
                      <>
                        <Loader2 size={17} className="animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <span>Verify & Continue</span>
                        <ArrowRight size={17} strokeWidth={2.4} />
                      </>
                    )}
                  </button>

                  <div className="flex items-center justify-between pt-1 text-[13px]">
                    <button
                      type="button"
                      onClick={() => {
                        setOtpSent(false);
                        setOtpCode('');
                        setAuthError(null);
                      }}
                      className="font-semibold text-muted-foreground underline underline-offset-4 hover:text-foreground"
                    >
                      Change email
                    </button>
                    <button
                      type="button"
                      disabled={authSubmitting}
                      onClick={() => {
                        void handleResendOtp();
                      }}
                      className="font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 hover:opacity-80"
                    >
                      Resend code
                    </button>
                  </div>
                </form>
              )}

              <p className="mt-6 text-center text-[13px] text-muted-foreground">
                Prefer the full sign-in screen?{' '}
                <Link
                  to="/login"
                  className="font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 hover:opacity-80"
                >
                  Open Login
                </Link>
              </p>
            </div>
          </div>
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
