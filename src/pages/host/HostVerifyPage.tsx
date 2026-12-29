import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useForm, useSelector } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import { LoadingScreen } from '../../components/LoadingScreen';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Sparkles } from 'lucide-react';
import { submitStudioVerification } from '../../services/studioService';
import { useAppStore } from '../../store/appStore';
import { useAuthSession, useAccount } from '../../store/auth';
import { storeSavedStudio } from '../../lib/hostQueries';
import { useMyStudio } from '../../store/useMyStudio';
import {
  buildLoginRedirectUrl,
  requiresUserSignIn,
} from '../../utils/authStatus';
import {
  buildStudioSummary,
  getStatusBadgeConfig,
} from '../../utils/studioApplicationDisplay';
import {
  getSafeExternalHttpUrl,
  validateStudioVerificationInput,
} from '../../utils/studioVerification';
import { PendingStatusCard } from '../../components/host/verify/PendingStatusCard';
import { StudioSummaryCard } from '../../components/host/verify/StudioSummaryCard';
import {
  VerificationForm,
  type VerificationFormValues,
} from '../../components/host/verify/VerificationForm';
import { VerifiedStatusCard } from '../../components/host/verify/VerifiedStatusCard';
import { useHostStudioTranslation } from '../../i18n/useHostStudioTranslation';
import { hostErrorText } from '../../i18n/hostText';
import { usePageTitle } from '../../hooks/usePageTitle';

// One form per User: typed text, errors and the loaded Studio never carry over to the next User
export function HostVerifyPage() {
  const { user } = useAuthSession();
  return <HostVerifyForm key={user?.id ?? 'signed-out'} />;
}

function HostVerifyForm() {
  const { showToast } = useAppStore();
  const { authLoading, user } = useAuthSession();
  const { dbProfile, refreshProfileAndStudio } = useAccount();
  const queryClient = useQueryClient();
  const { t } = useHostStudioTranslation();
  usePageTitle(t('verification.title'));

  const {
    studio: activeStudio,
    formStudio,
    loading: studioLoading,
    error: loadError,
  } = useMyStudio();

  const [submitError, setSubmitError] = useState<string | null>(null);
  // Stable on purpose: new defaultValues would replace the values of an untouched form on a later render
  const [defaultValues] = useState<VerificationFormValues>({
    contact: '',
    verificationLink: '',
    verificationNote: '',
  });

  const form = useForm({
    defaultValues,
    onSubmit: async ({ value }) => {
      const validated = validateStudioVerificationInput(value);
      if (!validated.valid) {
        setSubmitError(validated.error);
        return;
      }

      // The Host cannot act on a failed Admin email; the Studio still appears in the Admin queue
      const res = await submitStudioVerification(user?.id ?? '', {
        verificationLink: validated.verificationLink,
        verificationNote: validated.verificationNote,
        contact: validated.contact,
      });

      if (res.error || !res.studio) {
        setSubmitError(res.error ?? t('verify.submitFailed'));
        return;
      }

      if (user) await storeSavedStudio(queryClient, user.id, res.studio);
      await refreshProfileAndStudio();
      showToast(t('verify.submitted'));
    },
  });
  const submitting = useSelector(form.store, (state) => state.isSubmitting);

  const hydratedKeyRef = useRef<string | null>(null);
  const needsAuth = requiresUserSignIn({
    authLoading,
    hasSupabaseUser: Boolean(user),
  });

  const needsStudioOnboarding =
    !authLoading && !studioLoading && Boolean(user) && !activeStudio;

  const summary = useMemo(
    () => buildStudioSummary({ activeStudio, dbProfile }),
    [activeStudio, dbProfile],
  );

  // The form fills from the first read after it opened, never from the cache
  const formSummary = useMemo(
    () => buildStudioSummary({ activeStudio: formStudio ?? null, dbProfile }),
    [formStudio, dbProfile],
  );

  // Late data fills each field on its own and skips the ones the Host typed in
  useEffect(() => {
    if (!formSummary) return;
    const values: VerificationFormValues = {
      contact: formSummary.contact,
      verificationLink: formSummary.verificationLink ?? '',
      verificationNote: formSummary.verificationNote ?? '',
    };
    for (const name of Object.keys(values) as Array<keyof typeof values>) {
      if (form.getFieldMeta(name)?.isDirty) continue;
      form.setFieldValue(name, values[name], {
        dontUpdateMeta: true,
        dontValidate: true,
      });
    }
    const key = `${formStudio?.id ?? 'local'}:${formSummary.status}`;
    if (hydratedKeyRef.current !== key) {
      hydratedKeyRef.current = key;
      setSubmitError(null);
    }
  }, [formStudio?.id, formSummary, form]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (form.state.isSubmitting || !summary) return;
    setSubmitError(null);
    await form.handleSubmit();
  };

  const statusBadge = summary ? getStatusBadgeConfig(summary.status) : null;
  const safeSubmittedLink = getSafeExternalHttpUrl(summary?.verificationLink);
  const isResubmission = summary?.status === 'rejected';

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-background px-5 pb-3 pt-5">
        <Link
          to="/host/studio"
          aria-label={t('backToStudio')}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </Link>

        <h1 className="gs-title text-[26px] text-foreground [&:lang(th)]:text-[22px]">
          {t('verification.title')}
        </h1>

        {statusBadge ? (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-wider ${statusBadge.className}`}
          >
            {t(`host:status.${summary!.status}`)}
          </span>
        ) : (
          <div className="h-10 w-10 shrink-0" aria-hidden="true" />
        )}
      </header>

      {authLoading || studioLoading ? (
        <LoadingScreen message={t('verify.loading')} />
      ) : needsAuth ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
          <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
            <h2 className="gs-title text-[30px] leading-[1.06] text-foreground">
              {t('verify.signInTitle')}
            </h2>
            <p className="mx-auto mt-3 max-w-[280px] text-[14px] leading-relaxed text-muted-foreground">
              {t('verify.signInBody')}
            </p>
            <Link
              to={buildLoginRedirectUrl('/host/verify')}
              className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              {t('host:signIn')}
            </Link>
          </div>
        </div>
      ) : loadError && !summary ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 pb-10 text-center">
          <div
            role="alert"
            className="w-full rounded-3xl border border-destructive/30 bg-destructive/5 p-6 text-destructive"
          >
            <AlertCircle
              size={24}
              className="mx-auto mb-2.5"
              aria-hidden="true"
            />
            <p className="text-[14px] font-bold">
              {t('verify.loadFailedTitle')}
            </p>
            <p className="mt-1 text-[13px]">{hostErrorText(loadError)}</p>
            <Link
              to="/host/studio"
              className="mt-4 inline-flex items-center justify-center rounded-full bg-[var(--ink)] px-5 py-2.5 text-[12px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90"
            >
              {t('backToStudio')}
            </Link>
          </div>
        </div>
      ) : needsStudioOnboarding || !summary ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
          <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/25 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-brand-foreground">
              <Sparkles size={12} aria-hidden="true" />
              {t('host:prompt.onboardingBadge')}
            </span>
            <h2 className="gs-title mt-5 text-[30px] leading-[1.06] text-foreground">
              {t('host:prompt.onboardingTitle')}
            </h2>
            <p className="mx-auto mt-3 max-w-[285px] text-[14px] leading-relaxed text-muted-foreground">
              {t('verify.onboardingBody')}
            </p>
            <Link
              to="/onboarding/host"
              className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              {t('host:prompt.onboardingCta')}
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-10 pt-4">
          {loadError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-[12.5px] font-medium text-destructive"
            >
              <AlertCircle
                size={15}
                className="mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <span>{hostErrorText(loadError)}</span>
            </div>
          )}

          <StudioSummaryCard summary={summary} />

          {summary.status === 'approved' && (
            <VerifiedStatusCard
              verifiedAt={summary.verifiedAt}
              safeSubmittedLink={safeSubmittedLink}
            />
          )}

          {summary.status === 'pending' && (
            <PendingStatusCard
              safeSubmittedLink={safeSubmittedLink}
              verificationLink={summary.verificationLink}
              verificationNote={summary.verificationNote}
            />
          )}

          {(summary.status === 'unverified' ||
            summary.status === 'rejected') && (
            <VerificationForm
              isResubmission={isResubmission}
              rejectionNote={summary.rejectionNote}
              form={form}
              submitError={
                submitError
                  ? hostErrorText(submitError, t('verify.submitFailed'))
                  : null
              }
              submitting={submitting}
              onLinkChange={() => setSubmitError(null)}
              onSubmit={(e) => {
                void handleSubmit(e);
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

export default HostVerifyPage;
