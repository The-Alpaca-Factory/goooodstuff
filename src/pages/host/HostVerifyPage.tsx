import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Loader2, Sparkles } from 'lucide-react';
import { isSupabaseConfigured, type StudioRow } from '../../lib/supabase';
import {
  fetchMyStudio,
  submitStudioVerification,
} from '../../services/studioService';
import { useAppStore } from '../../store/appStore';
import { useAuthSession, useAccount } from '../../store/auth';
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
import { VerificationForm } from '../../components/host/verify/VerificationForm';
import { VerifiedStatusCard } from '../../components/host/verify/VerifiedStatusCard';

export function HostVerifyPage() {
  const {
    profile,
    submitStudioVerification: submitLocalVerification,
    showToast,
  } = useAppStore();
  const { authLoading, user } = useAuthSession();
  const { dbProfile, dbStudio, refreshProfileAndStudio } = useAccount();

  const [studioState, setStudioState] = useState<StudioRow | null>(dbStudio);
  const [studioLoading, setStudioLoading] =
    useState<boolean>(isSupabaseConfigured);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [contact, setContact] = useState('');
  const [verificationLink, setVerificationLink] = useState('');
  const [verificationNote, setVerificationNote] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const hydratedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setStudioLoading(false);
      return;
    }
    if (authLoading) return;
    if (!user) {
      setStudioState(null);
      setLoadError(null);
      setStudioLoading(false);
      return;
    }

    let cancelled = false;
    setStudioLoading(true);
    setLoadError(null);

    void fetchMyStudio().then(({ studio, error }) => {
      if (cancelled) return;
      if (error) {
        setLoadError(error);
      } else {
        setStudioState(studio);
      }
      setStudioLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  useEffect(() => {
    if (dbStudio && !studioState) {
      setStudioState(dbStudio);
    }
  }, [dbStudio, studioState]);

  const activeStudio = isSupabaseConfigured ? (studioState ?? dbStudio) : null;

  const needsAuth = requiresUserSignIn({
    isSupabaseConfigured,
    authLoading,
    hasSupabaseUser: Boolean(user),
    isLocalAuthenticated: Boolean(profile.isAuthenticated),
  });

  const hasLocalStudio =
    profile.role === 'host' || Boolean(profile.studioName?.trim());
  const needsStudioOnboarding = isSupabaseConfigured
    ? !authLoading && !studioLoading && Boolean(user) && !activeStudio
    : !needsAuth && !hasLocalStudio;

  const summary = useMemo(
    () =>
      buildStudioSummary({
        isSupabaseConfigured,
        activeStudio,
        dbProfile,
        hasLocalStudio,
        profile,
      }),
    [activeStudio, dbProfile, hasLocalStudio, profile],
  );

  useEffect(() => {
    if (!summary) return;
    const key = `${activeStudio?.id ?? 'local'}:${summary.status}`;
    if (hydratedKeyRef.current === key) return;
    hydratedKeyRef.current = key;
    setContact(summary.contact);
    setVerificationLink(summary.verificationLink ?? '');
    setVerificationNote(summary.verificationNote ?? '');
    setSubmitError(null);
  }, [activeStudio?.id, summary]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting || !summary) return;

    const validated = validateStudioVerificationInput({
      verificationLink,
      verificationNote,
      contact,
    });
    if (!validated.valid) {
      setSubmitError(validated.error);
      return;
    }

    setSubmitError(null);

    if (!isSupabaseConfigured) {
      const localRes = submitLocalVerification({
        verificationLink: validated.verificationLink,
        verificationNote: validated.verificationNote,
        contact: validated.contact,
      });
      if (localRes.error) {
        setSubmitError(localRes.error);
        return;
      }
      showToast('Studio submitted for Host Verification');
      return;
    }

    setSubmitting(true);
    const res = await submitStudioVerification({
      verificationLink: validated.verificationLink,
      verificationNote: validated.verificationNote,
      contact: validated.contact,
    });
    setSubmitting(false);

    if (res.error || !res.studio) {
      setSubmitError(
        res.error ?? 'Could not submit verification request. Please try again.',
      );
      return;
    }

    setStudioState(res.studio);
    await refreshProfileAndStudio();
    showToast('Studio submitted for Host Verification');
  };

  const statusBadge = summary ? getStatusBadgeConfig(summary.status) : null;
  const safeSubmittedLink = getSafeExternalHttpUrl(summary?.verificationLink);
  const isResubmission = summary?.status === 'rejected';

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="flex shrink-0 items-center justify-between border-b border-border/70 bg-background px-5 pb-3 pt-5">
        <Link
          to="/host"
          aria-label="Back to Host Studio"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={18} />
        </Link>

        <h1 className="gs-title text-[26px] text-foreground">
          Host Verification
        </h1>

        {statusBadge ? (
          <span
            className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-wider ${statusBadge.className}`}
          >
            {statusBadge.label}
          </span>
        ) : (
          <div className="h-10 w-10 shrink-0" aria-hidden="true" />
        )}
      </header>

      {(isSupabaseConfigured && authLoading) || studioLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 pb-10 text-center">
          <Loader2
            size={28}
            className="animate-spin text-muted-foreground"
            aria-hidden="true"
          />
          <p className="mt-3 text-[13px] font-semibold text-muted-foreground">
            Loading your Studio...
          </p>
        </div>
      ) : needsAuth ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
          <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
            <h2 className="gs-title text-[30px] leading-[1.06] text-foreground">
              Sign in to verify your Studio
            </h2>
            <p className="mx-auto mt-3 max-w-[280px] text-[14px] leading-relaxed text-muted-foreground">
              Sign in to submit your Studio link for one-time Host Verification
              and unlock paid workshops.
            </p>
            <Link
              to={buildLoginRedirectUrl('/host/verify')}
              className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              SIGN IN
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
            <p className="text-[14px] font-bold">Could not load your Studio</p>
            <p className="mt-1 text-[13px]">{loadError}</p>
            <Link
              to="/host"
              className="mt-4 inline-flex items-center justify-center rounded-full bg-[var(--ink)] px-5 py-2.5 text-[12px] font-bold text-[var(--ink-foreground)] transition hover:opacity-90"
            >
              Back to Host Studio
            </Link>
          </div>
        </div>
      ) : needsStudioOnboarding || !summary ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
          <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/25 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-brand-foreground">
              <Sparkles size={12} aria-hidden="true" />
              HOST ONBOARDING
            </span>
            <h2 className="gs-title mt-5 text-[30px] leading-[1.06] text-foreground">
              Set up your Studio first
            </h2>
            <p className="mx-auto mt-3 max-w-[285px] text-[14px] leading-relaxed text-muted-foreground">
              Create your Studio profile before submitting a link for Host
              Verification.
            </p>
            <Link
              to="/onboarding/host"
              className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              START HOST ONBOARDING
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
              <span>{loadError}</span>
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
              contact={contact}
              verificationLink={verificationLink}
              verificationNote={verificationNote}
              submitError={submitError}
              submitting={submitting}
              onContactChange={setContact}
              onLinkChange={(value) => {
                setVerificationLink(value);
                if (submitError) setSubmitError(null);
              }}
              onNoteChange={setVerificationNote}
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
