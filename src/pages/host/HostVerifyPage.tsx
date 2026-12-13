import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Pencil,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
} from 'lucide-react';
import { ALL_CATEGORIES } from '../../data/listings';
import {
  isSupabaseConfigured,
  type StudioRow,
  type StudioVerificationStatus,
} from '../../lib/supabase';
import {
  fetchMyStudio,
  submitStudioVerification,
} from '../../services/studioService';
import { useAppStore } from '../../store/appStore';
import { useAuth } from '../../store/auth';
import type { ListingCategory } from '../../types';
import {
  buildLoginRedirectUrl,
  requiresUserSignIn,
} from '../../utils/authStatus';
import { getStatusBadgeConfig } from '../../utils/studioApplicationDisplay';
import { formatStudioTimestamp } from '../../utils/format';
import {
  getSafeExternalHttpUrl,
  resolveVerificationContactPrefill,
  validateStudioVerificationInput,
} from '../../utils/studioVerification';
import { CategoryIcon } from '../../components/CategoryIcon';

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

interface StudioSummaryView {
  name: string;
  neighborhood: string;
  bio: string;
  teachingCategories: string[];
  customCategories: string[];
  status: StudioVerificationStatus;
  verificationLink: string | null;
  verificationNote: string | null;
  rejectionNote: string | null;
  verifiedAt: string | null;
  contact: string;
}

export function HostVerifyPage() {
  const {
    profile,
    submitStudioVerification: submitLocalVerification,
    showToast,
  } = useAppStore();
  const { authLoading, user, dbProfile, dbStudio, refreshProfileAndStudio } =
    useAuth();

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

  const summary = useMemo<StudioSummaryView | null>(() => {
    if (isSupabaseConfigured) {
      if (!activeStudio) return null;
      return {
        name: activeStudio.name,
        neighborhood: activeStudio.primary_neighborhood || 'Bangkok',
        bio: activeStudio.bio ?? '',
        teachingCategories: activeStudio.teaching_categories ?? [],
        customCategories: activeStudio.custom_categories ?? [],
        status: activeStudio.verification_status,
        verificationLink: activeStudio.verification_link ?? null,
        verificationNote: activeStudio.verification_note ?? null,
        rejectionNote: activeStudio.rejection_note ?? null,
        verifiedAt: activeStudio.verified_at ?? null,
        contact: resolveVerificationContactPrefill({
          isSupabaseConfigured: true,
          dbContact: dbProfile?.contact_phone_or_line,
        }),
      };
    }

    if (!hasLocalStudio) return null;
    return {
      name: profile.studioName?.trim() || `${profile.name}'s Studio`,
      neighborhood: profile.savedAreas[0]?.trim() || 'Bangkok',
      bio: profile.hostBio?.trim() || '',
      teachingCategories: profile.interests ?? [],
      customCategories: profile.customCategories ?? [],
      status: profile.studioVerificationStatus ?? 'unverified',
      verificationLink: profile.studioVerificationLink ?? null,
      verificationNote: profile.studioVerificationNote ?? null,
      rejectionNote: profile.studioRejectionNote ?? null,
      verifiedAt: null,
      contact: resolveVerificationContactPrefill({
        isSupabaseConfigured: false,
        localContact: profile.contact,
      }),
    };
  }, [activeStudio, dbProfile, hasLocalStudio, profile]);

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

          <section
            aria-label="Studio summary"
            className="rounded-3xl border border-border bg-card p-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink text-brand">
                  <Store size={17} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-[16px] font-extrabold leading-tight text-foreground">
                    {summary.name}
                  </h2>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-muted-foreground">
                    <MapPin size={11} strokeWidth={2.3} aria-hidden="true" />
                    <span className="truncate">{summary.neighborhood}</span>
                  </p>
                </div>
              </div>

              <Link
                to="/host/studio"
                className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1.5 text-[11.5px] font-bold text-foreground transition hover:bg-border/60"
              >
                <Pencil size={11} strokeWidth={2.3} aria-hidden="true" />
                <span>Edit Studio</span>
              </Link>
            </div>

            <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
              {summary.bio.trim() || 'No studio bio added yet.'}
            </p>

            {(summary.teachingCategories.length > 0 ||
              summary.customCategories.length > 0) && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {summary.teachingCategories.map((cat) => (
                  <span
                    key={`cat-${cat}`}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-1 text-[11.5px] font-bold text-foreground"
                  >
                    {VALID_CATEGORIES.has(cat) && (
                      <CategoryIcon
                        category={cat as ListingCategory}
                        size={11}
                        strokeWidth={2.3}
                      />
                    )}
                    <span>{cat}</span>
                  </span>
                ))}

                {summary.customCategories.map((custom) => (
                  <span
                    key={`custom-${custom}`}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--ink)]/15 bg-secondary px-2.5 py-1 text-[11.5px] font-bold text-foreground"
                  >
                    <Sparkles
                      size={11}
                      strokeWidth={2.3}
                      className="text-success"
                      aria-hidden="true"
                    />
                    <span>{custom}</span>
                  </span>
                ))}
              </div>
            )}
          </section>

          {summary.status === 'approved' && (
            <section
              aria-label="Verified Studio status"
              className="rounded-3xl border border-success/30 bg-brand/12 p-5"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-foreground">
                  <ShieldCheck size={20} strokeWidth={2.3} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-success-foreground ring-1 ring-success/25">
                    <CheckCircle2 size={12} aria-hidden="true" />
                    <span>Verified Studio</span>
                  </span>
                  <h2 className="gs-title mt-2 text-[26px] leading-tight text-foreground">
                    Paid & free workshops unlocked
                  </h2>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-foreground/85">
                    Your Studio has passed one-time Host Verification. You can
                    publish both paid and free workshops live on Discover.
                  </p>
                  {summary.verifiedAt && (
                    <p className="mt-2 text-[12px] font-semibold text-success-foreground">
                      Verified {formatStudioTimestamp(summary.verifiedAt)}
                    </p>
                  )}
                </div>
              </div>

              {safeSubmittedLink && (
                <div className="mt-4 flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[12.5px]">
                  <Globe
                    size={14}
                    className="shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <a
                    href={safeSubmittedLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-w-0 flex-1 items-center gap-1 font-semibold text-foreground underline underline-offset-2"
                  >
                    <span className="truncate">{safeSubmittedLink}</span>
                    <ExternalLink
                      size={12}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                  </a>
                </div>
              )}

              <Link
                to="/host/new"
                className="gs-btn mt-5 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
              >
                <span>CREATE A WORKSHOP</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </section>
          )}

          {summary.status === 'pending' && (
            <section
              aria-label="Verification review in progress"
              className="rounded-3xl border border-amber-300/80 bg-amber-50 p-5 text-amber-950"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-amber-700 ring-1 ring-amber-300/70">
                  <Clock size={20} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="gs-title text-[26px] leading-tight text-amber-950">
                    Review in progress
                  </h2>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-amber-900">
                    Our team is reviewing your Studio submission. You can still
                    draft workshops and publish free (฿0) workshops while you
                    wait.
                  </p>
                </div>
              </div>

              <div className="mt-4 space-y-2.5 rounded-2xl border border-amber-200 bg-white px-3.5 py-3 text-[12.5px] text-foreground">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Submitted Studio link
                  </p>
                  {safeSubmittedLink ? (
                    <a
                      href={safeSubmittedLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex w-full min-w-0 items-center gap-1 font-semibold text-foreground underline underline-offset-2"
                    >
                      <span className="truncate">{safeSubmittedLink}</span>
                      <ExternalLink
                        size={12}
                        className="shrink-0"
                        aria-hidden="true"
                      />
                    </a>
                  ) : (
                    <p className="mt-1 text-muted-foreground">
                      {summary.verificationLink || 'Submitted'}
                    </p>
                  )}
                </div>

                {summary.verificationNote && (
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Your note for reviewers
                    </p>
                    <p className="mt-1 whitespace-pre-line text-foreground/90">
                      {summary.verificationNote}
                    </p>
                  </div>
                )}
              </div>

              <Link
                to="/host"
                className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 text-[13px] font-extrabold uppercase tracking-wider text-ink-foreground transition hover:opacity-90"
              >
                <span>Back to Host Studio</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </section>
          )}

          {(summary.status === 'unverified' ||
            summary.status === 'rejected') && (
            <section
              aria-label="Studio verification form"
              className="space-y-4"
            >
              {isResubmission && (
                <div
                  role="alert"
                  className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-[13px] leading-relaxed text-foreground"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert
                      size={17}
                      className="mt-0.5 shrink-0 text-destructive"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-destructive">
                        Verification needs updates
                      </p>
                      <p className="mt-1 text-foreground/90">
                        {summary.rejectionNote?.trim() ||
                          'Please review your Studio link and details, then submit again.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-3xl border border-border bg-secondary/45 p-4">
                <h2 className="gs-title text-[25px] leading-tight text-foreground">
                  {isResubmission
                    ? 'Update & resubmit for verification'
                    : 'Get verified to host paid workshops'}
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                  Free (฿0) workshops are already unlocked. Share your active
                  Studio social page, website, or Google Maps link for one-time
                  approval to publish paid workshops.
                </p>

                <form
                  onSubmit={(e) => {
                    void handleSubmit(e);
                  }}
                  noValidate
                  className="mt-4 space-y-4"
                >
                  <div>
                    <label
                      htmlFor="verify-contact"
                      className="block text-[12.5px] font-bold text-foreground"
                    >
                      Phone number or LINE ID
                    </label>
                    <input
                      id="verify-contact"
                      type="text"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="e.g. 081-234-5678 or @yourstudio"
                      autoComplete="tel"
                      className="mt-1.5 h-12 w-full rounded-2xl border border-border bg-white px-4 text-[14px] text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                    />
                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                      Optional if already on your profile. Used only if our team
                      needs to confirm Studio details.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="verify-link"
                      className="block text-[12.5px] font-bold text-foreground"
                    >
                      Studio link <span className="text-destructive">*</span>
                    </label>
                    <input
                      id="verify-link"
                      type="url"
                      inputMode="url"
                      required
                      value={verificationLink}
                      onChange={(e) => {
                        setVerificationLink(e.target.value);
                        if (submitError) setSubmitError(null);
                      }}
                      placeholder="https://instagram.com/yourstudio"
                      className="mt-1.5 h-12 w-full rounded-2xl border border-border bg-white px-4 text-[14px] text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                    />
                    <p className="mt-1 text-[11.5px] text-muted-foreground">
                      Instagram, Facebook, website, or Google Maps URL starting
                      with http:// or https://
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="verify-note"
                      className="block text-[12.5px] font-bold text-foreground"
                    >
                      Note for reviewers (optional)
                    </label>
                    <textarea
                      id="verify-note"
                      rows={3}
                      value={verificationNote}
                      onChange={(e) => setVerificationNote(e.target.value)}
                      placeholder="Share anything helpful, such as your teaching background, studio landmark, or website details..."
                      className="mt-1.5 w-full resize-none rounded-2xl border border-border bg-white px-4 py-3 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                    />
                  </div>

                  {submitError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/8 px-3.5 py-2.5 text-[12.5px] font-medium text-destructive"
                    >
                      <AlertCircle
                        size={15}
                        className="mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="gs-btn w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
                  >
                    {submitting ? (
                      <>
                        <Loader2
                          size={17}
                          className="animate-spin"
                          aria-hidden="true"
                        />
                        <span>SUBMITTING...</span>
                      </>
                    ) : (
                      <span>
                        {isResubmission
                          ? 'RESUBMIT FOR VERIFICATION'
                          : 'SUBMIT FOR VERIFICATION'}
                      </span>
                    )}
                  </button>
                </form>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export default HostVerifyPage;
