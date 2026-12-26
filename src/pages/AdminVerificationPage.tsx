import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LoadingScreen } from '../components/LoadingScreen';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuthSession, useAccount } from '../store/auth';
import { useAppStore } from '../store/appStore';
import { queryKeys } from '../lib/queryKeys';
import { ownRead } from '../lib/ownRead';
import { unwrapService } from '../lib/queryResult';
import type { StudioVerificationStatus } from '../lib/supabase';
import {
  approveStudio,
  listStudioApplications,
  rejectStudio,
  type StudioApplication,
} from '../services/studioService';
import { AdminAccessRestricted } from '../components/admin/AdminAccessRestricted';
import { StudioApplicationCard } from '../components/admin/StudioApplicationCard';
import { StudioApplicationFilterTabs } from '../components/admin/StudioApplicationFilterTabs';
import {
  countApplicationsByStatus,
  filterAdminQueueApplications,
} from '../utils/studioApplicationDisplay';
import {
  adminErrorKey,
  type AdminErrorKey,
} from '../components/admin/adminErrorKey';
import { useAdminTranslation } from '../i18n/useAdminTranslation';
import { useUserChangeKey } from '../hooks/useUserChangeKey';
import { usePageTitle } from '../hooks/usePageTitle';

export function AdminVerificationPage() {
  return <UserVerificationQueue key={useUserChangeKey()} />;
}

function UserVerificationQueue() {
  const { t } = useAdminTranslation();
  usePageTitle(t('title'));
  const { authLoading, user, getUserId } = useAuthSession();
  const { dbProfile } = useAccount();
  const { showToast } = useAppStore();

  const isAdmin = Boolean(user && dbProfile?.is_admin);

  const [filter, setFilter] = useState<StudioVerificationStatus>('pending');
  const [busyStudioId, setBusyStudioId] = useState<string | null>(null);
  const [rejectingStudioId, setRejectingStudioId] = useState<string | null>(
    null,
  );
  const [rejectionDraft, setRejectionDraft] = useState('');
  const [rejectionError, setRejectionError] = useState<AdminErrorKey | null>(
    null,
  );

  const queryClient = useQueryClient();
  const queueKey = queryKeys.adminStudioQueue(user?.id ?? '');
  const queue = useQuery({
    queryKey: queueKey,
    queryFn: async (context) =>
      filterAdminQueueApplications(
        (await unwrapService(ownRead(context, () => listStudioApplications())))
          .applications,
      ),
    enabled: !authLoading && isAdmin,
    staleTime: 0,
  });
  const applications = useMemo(() => queue.data ?? [], [queue.data]);
  const loading = queue.isFetching;
  const loadError =
    loading || !queue.error
      ? null
      : adminErrorKey(queue.error.message, 'error.loadFailed');

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      queryClient.removeQueries({ queryKey: queueKey });
    }
  }, [authLoading, isAdmin, queryClient, queueKey]);

  const storeUpdatedStudio = async (updated: StudioApplication) => {
    const readInFlight = queryClient.isFetching({ queryKey: queueKey }) > 0;
    await queryClient.cancelQueries({ queryKey: queueKey });
    queryClient.setQueryData<StudioApplication[]>(queueKey, (prev) =>
      prev?.map((item) => (item.id === updated.id ? updated : item)),
    );
    // The cancelled read may hold a new Studio, so read again.
    if (readInFlight)
      void queryClient.invalidateQueries({ queryKey: queueKey });
  };

  const counts = useMemo(
    () => (queue.data ? countApplicationsByStatus(queue.data) : null),
    [queue.data],
  );

  // The tabs never select unverified
  const emptyKey = filter === 'unverified' ? 'pending' : filter;

  const filteredApplications = useMemo(
    () => applications.filter((app) => app.verification_status === filter),
    [applications, filter],
  );

  const handleApprove = async (studio: StudioApplication) => {
    if (busyStudioId) return;
    setBusyStudioId(studio.id);
    const startedBy = getUserId();
    const {
      studio: updated,
      error,
      notification,
    } = await approveStudio(studio.id);
    setBusyStudioId(null);

    if (error || !updated) {
      if (getUserId() !== startedBy) return;
      showToast(t(adminErrorKey(error, 'error.approveFailed')));
      return;
    }

    await storeUpdatedStudio(updated);
    if (getUserId() !== startedBy) return;
    if (rejectingStudioId === studio.id) {
      setRejectingStudioId(null);
      setRejectionDraft('');
      setRejectionError(null);
    }
    showToast(
      notification.error
        ? t('toast.emailFailed')
        : t('toast.approved', { name: updated.name }),
    );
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
      setRejectionError('error.noteRequired');
      return;
    }

    setRejectionError(null);
    setBusyStudioId(studio.id);
    const startedBy = getUserId();
    const {
      studio: updated,
      error,
      notification,
    } = await rejectStudio(studio.id, cleanNote);
    setBusyStudioId(null);

    if (error || !updated) {
      setRejectionError(adminErrorKey(error, 'error.rejectFailed'));
      return;
    }

    await storeUpdatedStudio(updated);
    if (getUserId() !== startedBy) return;
    setRejectingStudioId(null);
    setRejectionDraft('');
    setRejectionError(null);
    showToast(
      notification.error
        ? t('toast.emailFailed')
        : t('toast.rejected', { name: updated.name }),
    );
  };

  const filterTabs: Array<{
    id: StudioVerificationStatus;
    label: string;
    count: number | null;
  }> = [
    {
      id: 'pending',
      label: t('status.pending'),
      count: counts?.pending ?? null,
    },
    {
      id: 'approved',
      label: t('status.approved'),
      count: counts?.approved ?? null,
    },
    {
      id: 'rejected',
      label: t('status.rejected'),
      count: counts?.rejected ?? null,
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="relative flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <Link
          to="/discover"
          aria-label={t('back')}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={19} strokeWidth={2.2} aria-hidden="true" />
        </Link>

        <h1 className="gs-title text-[26px] text-foreground">{t('title')}</h1>

        {isAdmin ? (
          <button
            type="button"
            onClick={() => {
              void queue.refetch();
            }}
            disabled={loading}
            aria-label={t('refresh')}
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
        <LoadingScreen message={t('checkingPermissions')} />
      ) : !isAdmin ? (
        <AdminAccessRestricted hasUser={Boolean(user)} />
      ) : (
        <>
          <StudioApplicationFilterTabs
            tabs={filterTabs}
            filter={filter}
            onChange={setFilter}
          />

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
                <span className="flex-1">{t(loadError)}</span>
                <button
                  type="button"
                  onClick={() => void queue.refetch()}
                  className="shrink-0 font-bold underline underline-offset-4"
                >
                  {t('common:retry')}
                </button>
              </div>
            )}

            {/* No data and no error: also a dropped first read, which is not fetching */}
            {(loading && applications.length === 0) ||
            (queue.data === undefined && !loadError) ? (
              <div className="mt-10 flex flex-col items-center justify-center py-8 text-center">
                <Loader2
                  size={26}
                  className="animate-spin text-[var(--ink)]"
                  aria-hidden="true"
                />
                <p className="mt-3 text-[13.5px] font-medium text-muted-foreground">
                  {t('loading')}
                </p>
              </div>
            ) : queue.data ===
              undefined ? null : filteredApplications.length === 0 ? (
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
                  {t(`empty.${emptyKey}Title`)}
                </p>
                <p className="mt-1.5 text-[13px] text-muted-foreground">
                  {t(`empty.${emptyKey}Body`)}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredApplications.map((studio) => (
                  <StudioApplicationCard
                    key={studio.id}
                    studio={studio}
                    isBusy={busyStudioId === studio.id}
                    isRejectOpen={rejectingStudioId === studio.id}
                    rejectionDraft={rejectionDraft}
                    rejectionError={rejectionError && t(rejectionError)}
                    onApprove={() => {
                      void handleApprove(studio);
                    }}
                    onStartReject={() => handleStartReject(studio.id)}
                    onCancelReject={handleCancelReject}
                    onConfirmReject={() => {
                      void handleConfirmReject(studio);
                    }}
                    onRejectionDraftChange={(value) => {
                      setRejectionDraft(value);
                      if (rejectionError) setRejectionError(null);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default AdminVerificationPage;
