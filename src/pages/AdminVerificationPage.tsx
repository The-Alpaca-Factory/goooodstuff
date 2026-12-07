import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  User,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../store/auth';
import { useAppStore } from '../store/appStore';
import type { StudioVerificationStatus } from '../lib/supabase';
import {
  approveStudio,
  listStudioApplications,
  rejectStudio,
  type StudioApplication,
} from '../services/studioService';
import { CategoryIcon } from '../components/CategoryIcon';
import { ALL_CATEGORIES } from '../data/listings';
import type { ListingCategory } from '../types';

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getStatusBadgeConfig(status: StudioVerificationStatus): {
  label: string;
  className: string;
} {
  if (status === 'approved') {
    return {
      label: 'Approved',
      className:
        'border border-success/25 bg-[var(--brand)]/20 text-[var(--brand-foreground)]',
    };
  }
  if (status === 'rejected') {
    return {
      label: 'Rejected',
      className: 'border border-destructive/25 bg-destructive/10 text-destructive',
    };
  }
  return {
    label: 'Pending',
    className: 'border border-amber-500/30 bg-amber-50 text-amber-800',
  };
}

export function AdminVerificationPage() {
  const { isSupabaseConfigured, authLoading, user, dbProfile } = useAuth();
  const { showToast } = useAppStore();

  const isAdmin = Boolean(isSupabaseConfigured && user && dbProfile?.is_admin);

  const [filter, setFilter] = useState<StudioVerificationStatus>('pending');
  const [applications, setApplications] = useState<StudioApplication[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [busyStudioId, setBusyStudioId] = useState<string | null>(null);
  const [rejectingStudioId, setRejectingStudioId] = useState<string | null>(
    null
  );
  const [rejectionDraft, setRejectionDraft] = useState('');
  const [rejectionError, setRejectionError] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setLoadError(null);
    const { applications: rows, error } = await listStudioApplications();
    setLoading(false);
    if (error) {
      setLoadError(error);
      return;
    }
    setApplications(rows);
  }, [isAdmin]);

  useEffect(() => {
    if (!authLoading && isAdmin) {
      void loadApplications();
    } else if (!isAdmin) {
      setApplications([]);
      setLoadError(null);
    }
  }, [authLoading, isAdmin, loadApplications]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const app of applications) {
      if (app.verification_status === 'approved') approved += 1;
      else if (app.verification_status === 'rejected') rejected += 1;
      else pending += 1;
    }
    return { pending, approved, rejected };
  }, [applications]);

  const filteredApplications = useMemo(
    () => applications.filter((app) => app.verification_status === filter),
    [applications, filter]
  );

  const handleApprove = async (studio: StudioApplication) => {
    if (busyStudioId) return;
    setBusyStudioId(studio.id);
    const { studio: updated, error } = await approveStudio(studio.id);
    setBusyStudioId(null);

    if (error || !updated) {
      showToast(error ?? 'Could not approve Studio');
      return;
    }

    setApplications((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    if (rejectingStudioId === studio.id) {
      setRejectingStudioId(null);
      setRejectionDraft('');
      setRejectionError(null);
    }
    showToast(`Approved "${updated.name}"`);
  };

  const handleStartReject = (studioId: string) => {
    setRejectingStudioId(studioId);
    setRejectionDraft('');
    setRejectionError(null);
  };

  const handleCancelReject = () => {
    setRejectingStudioId(null);
    setRejectionDraft('');
    setRejectionError(null);
  };

  const handleConfirmReject = async (studio: StudioApplication) => {
    if (busyStudioId) return;
    const cleanNote = rejectionDraft.trim();
    if (!cleanNote) {
      setRejectionError(
        'Please enter a short note explaining what the Host should update.'
      );
      return;
    }

    setRejectionError(null);
    setBusyStudioId(studio.id);
    const { studio: updated, error } = await rejectStudio(studio.id, cleanNote);
    setBusyStudioId(null);

    if (error || !updated) {
      setRejectionError(error ?? 'Could not reject Studio.');
      return;
    }

    setApplications((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    setRejectingStudioId(null);
    setRejectionDraft('');
    setRejectionError(null);
    showToast(`Rejected "${updated.name}" with note`);
  };

  const filterTabs: Array<{
    id: StudioVerificationStatus;
    label: string;
    count: number;
  }> = [
    { id: 'pending', label: 'Pending', count: counts.pending },
    { id: 'approved', label: 'Approved', count: counts.approved },
    { id: 'rejected', label: 'Rejected', count: counts.rejected },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="relative flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <Link
          to="/discover"
          aria-label="Back to Discover"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={19} strokeWidth={2.2} aria-hidden="true" />
        </Link>

        <h1 className="gs-title text-[26px] text-foreground">
          Host Verification
        </h1>

        {isAdmin ? (
          <button
            type="button"
            onClick={() => {
              void loadApplications();
            }}
            disabled={loading}
            aria-label="Refresh applications"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-50"
          >
            <RefreshCw
              size={17}
              strokeWidth={2.2}
              className={loading ? 'animate-spin' : ''}
              aria-hidden="true"
            />
          </button>
        ) : (
          <div className="h-10 w-10 shrink-0" aria-hidden="true" />
        )}
      </header>

      {authLoading ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
          <Loader2
            size={28}
            className="animate-spin text-[var(--ink)]"
            aria-hidden="true"
          />
          <p className="mt-3 text-[13.5px] font-medium text-muted-foreground">
            Checking admin permissions...
          </p>
        </div>
      ) : !isAdmin ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
          <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)]/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-foreground">
              <ShieldAlert size={12} aria-hidden="true" />
              ADMIN ONLY
            </span>

            <div className="mx-auto mt-6 flex h-20 w-20 items-center justify-center rounded-[26px] bg-ink text-brand shadow-md">
              <Lock size={30} strokeWidth={1.9} aria-hidden="true" />
            </div>

            <h2 className="gs-title mt-6 text-[32px] leading-[1.04] text-foreground">
              Access Restricted
            </h2>
            <p className="mx-auto mt-3 max-w-[290px] text-[14px] leading-relaxed text-muted-foreground">
              {!isSupabaseConfigured
                ? 'Host Verification requires a live Supabase connection and platform admin credentials.'
                : !user
                  ? 'Please sign in with a platform admin account to review pending Studio applications.'
                  : 'Your account does not have platform admin access to review Studio applications.'}
            </p>

            <Link
              to="/discover"
              className="gs-btn mt-7 w-full bg-[var(--ink)] px-6 text-[var(--ink-foreground)] shadow-sm hover:opacity-95"
            >
              Back to Discover
            </Link>

            {isSupabaseConfigured && !user && (
              <Link
                to="/login"
                className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-foreground underline decoration-[var(--brand)] decoration-2 underline-offset-4 transition hover:opacity-80"
              >
                Sign in with admin account
              </Link>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="shrink-0 px-5 pb-3 pt-1">
            <div
              className="grid grid-cols-3 rounded-full border border-border bg-white p-1"
              role="tablist"
              aria-label="Filter Studio applications by verification status"
            >
              {filterTabs.map(({ id, label, count }) => {
                const active = filter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(id)}
                    className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-full border py-2 text-[13px] font-bold transition ${
                      active
                        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                        : 'border-transparent text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                        active
                          ? 'bg-brand text-brand-foreground'
                          : 'bg-secondary text-foreground'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-8 pt-1">
            {loadError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/8 px-4 py-3 text-[13px] font-medium text-destructive"
              >
                <AlertCircle
                  size={16}
                  className="mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{loadError}</span>
              </div>
            )}

            {loading && applications.length === 0 ? (
              <div className="mt-10 flex flex-col items-center justify-center py-8 text-center">
                <Loader2
                  size={26}
                  className="animate-spin text-[var(--ink)]"
                  aria-hidden="true"
                />
                <p className="mt-3 text-[13.5px] font-medium text-muted-foreground">
                  Loading Studio applications...
                </p>
              </div>
            ) : filteredApplications.length === 0 ? (
              <div className="mt-6 rounded-3xl border border-dashed border-border bg-secondary/40 px-6 py-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-muted-foreground shadow-2xs ring-1 ring-border">
                  {filter === 'pending' ? (
                    <ShieldCheck size={22} aria-hidden="true" />
                  ) : filter === 'approved' ? (
                    <CheckCircle2 size={22} aria-hidden="true" />
                  ) : (
                    <XCircle size={22} aria-hidden="true" />
                  )}
                </div>
                <p className="gs-title mt-4 text-[24px] text-foreground">
                  No {filter} studios
                </p>
                <p className="mt-1.5 text-[13px] text-muted-foreground">
                  {filter === 'pending'
                    ? 'You are all caught up — no Studios are waiting for Host Verification.'
                    : filter === 'approved'
                      ? 'Approved Studios will appear here once verified.'
                      : 'Rejected Studio applications with feedback notes will appear here.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredApplications.map((studio) => {
                  const statusBadge = getStatusBadgeConfig(
                    studio.verification_status
                  );
                  const isBusy = busyStudioId === studio.id;
                  const isRejectOpen = rejectingStudioId === studio.id;
                  const contact = studio.owner.contact_phone_or_line?.trim();
                  const contactLooksLikePhone =
                    Boolean(contact) && /^[+\d]/.test(contact ?? '');

                  return (
                    <article
                      key={studio.id}
                      className="rounded-3xl border border-border bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink text-brand">
                              <Store size={15} strokeWidth={2.2} aria-hidden="true" />
                            </span>
                            <h2 className="truncate text-[16px] font-extrabold leading-tight text-foreground">
                              {studio.name}
                            </h2>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold text-muted-foreground">
                            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-foreground">
                              <MapPin size={11} strokeWidth={2.3} aria-hidden="true" />
                              {studio.primary_neighborhood}
                            </span>

                            <span className="inline-flex items-center gap-1">
                              <Clock size={11} strokeWidth={2.2} aria-hidden="true" />
                              {formatTimestamp(studio.created_at)}
                            </span>

                            {studio.draftListingCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-foreground">
                                <FileText size={11} strokeWidth={2.2} aria-hidden="true" />
                                {studio.draftListingCount}{' '}
                                {studio.draftListingCount === 1
                                  ? 'draft'
                                  : 'drafts'}
                              </span>
                            )}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider ${statusBadge.className}`}
                        >
                          {statusBadge.label}
                        </span>
                      </div>

                      <div className="mt-3.5 space-y-1.5 rounded-2xl bg-secondary/55 px-3.5 py-3 text-[12.5px]">
                        <div className="flex items-center gap-2 text-foreground">
                          <User
                            size={13}
                            strokeWidth={2.2}
                            className="shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                          <span className="font-bold">
                            {studio.owner.display_name.trim() || 'Unnamed Host'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Mail
                            size={13}
                            strokeWidth={2.2}
                            className="shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {studio.owner.email || 'No email on profile'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-muted-foreground">
                          {contactLooksLikePhone ? (
                            <Phone
                              size={13}
                              strokeWidth={2.2}
                              className="shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <MessageCircle
                              size={13}
                              strokeWidth={2.2}
                              className="shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">
                            {contact || 'No Thai phone or LINE ID'}
                          </span>
                        </div>
                      </div>

                      {(studio.teaching_categories.length > 0 ||
                        studio.custom_categories.length > 0) && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {studio.teaching_categories.map((cat) => (
                            <span
                              key={`cat-${studio.id}-${cat}`}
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

                          {studio.custom_categories.map((custom) => (
                            <span
                              key={`custom-${studio.id}-${custom}`}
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

                      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                        {studio.bio.trim() || 'No studio bio provided yet.'}
                      </p>

                      {studio.verification_status === 'rejected' &&
                        studio.rejection_note && (
                          <div className="mt-3 rounded-2xl border border-destructive/20 bg-destructive/5 px-3.5 py-2.5 text-[12.5px] leading-snug">
                            <p className="font-bold text-destructive">
                              Rejection note
                            </p>
                            <p className="mt-0.5 text-foreground">
                              {studio.rejection_note}
                            </p>
                          </div>
                        )}

                      {studio.verification_status === 'approved' &&
                        studio.verified_at && (
                          <div className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-success">
                            <CheckCircle2 size={14} aria-hidden="true" />
                            <span>
                              Verified {formatTimestamp(studio.verified_at)}
                            </span>
                          </div>
                        )}

                      {studio.verification_status === 'pending' && (
                        <div className="mt-4">
                          {!isRejectOpen ? (
                            <div className="grid grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  void handleApprove(studio);
                                }}
                                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-[var(--brand)] px-4 text-[13px] font-extrabold uppercase tracking-wider text-[var(--brand-foreground)] shadow-xs transition hover:brightness-95 active:scale-[0.98] disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <Loader2
                                    size={15}
                                    className="animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Check
                                    size={15}
                                    strokeWidth={2.8}
                                    aria-hidden="true"
                                  />
                                )}
                                <span>Approve</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleStartReject(studio.id)}
                                className="inline-flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-border bg-white px-4 text-[13px] font-extrabold uppercase tracking-wider text-foreground transition hover:border-destructive/50 hover:text-destructive active:scale-[0.98] disabled:opacity-50"
                              >
                                <XCircle
                                  size={15}
                                  strokeWidth={2.2}
                                  aria-hidden="true"
                                />
                                <span>Reject</span>
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2.5 rounded-2xl border border-border bg-secondary/45 p-3">
                              <label
                                htmlFor={`reject-note-${studio.id}`}
                                className="block text-[12px] font-bold text-foreground"
                              >
                                Rejection note{' '}
                                <span className="text-destructive">*</span>
                              </label>
                              <textarea
                                id={`reject-note-${studio.id}`}
                                rows={3}
                                value={rejectionDraft}
                                onChange={(e) => {
                                  setRejectionDraft(e.target.value);
                                  if (rejectionError) setRejectionError(null);
                                }}
                                placeholder="Explain what the Host should update (e.g. add studio bio or Bangkok neighborhood details)..."
                                autoFocus
                                className="w-full resize-none rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[13.5px] leading-relaxed text-foreground placeholder:text-muted-foreground/75 transition focus:border-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/10"
                              />
                              {rejectionError && (
                                <p
                                  role="alert"
                                  className="text-[12px] font-medium text-destructive"
                                >
                                  {rejectionError}
                                </p>
                              )}
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={handleCancelReject}
                                  className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl border border-border bg-white px-3 text-[12.5px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    void handleConfirmReject(studio);
                                  }}
                                  className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-destructive px-3 text-[12.5px] font-extrabold uppercase tracking-wider text-white transition hover:opacity-95 active:scale-[0.98] disabled:opacity-50"
                                >
                                  {isBusy ? (
                                    <Loader2
                                      size={14}
                                      className="animate-spin"
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <span>Confirm Reject</span>
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {studio.verification_status === 'rejected' && (
                        <div className="mt-4">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              void handleApprove(studio);
                            }}
                            className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-[var(--brand)] px-4 text-[13px] font-extrabold uppercase tracking-wider text-[var(--brand-foreground)] shadow-xs transition hover:brightness-95 active:scale-[0.98] disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2
                                size={15}
                                className="animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Check
                                size={15}
                                strokeWidth={2.8}
                                aria-hidden="true"
                              />
                            )}
                            <span>Approve</span>
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default AdminVerificationPage;
