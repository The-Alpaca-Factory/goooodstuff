import { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, Menu, Plus, Share2, Store } from 'lucide-react';
import { invalidateListingCache } from '../../services/listingPrefetch';
import { useAppStore } from '../../store/appStore';
import { useAuthSession } from '../../store/auth';
import { useUserChangeKey } from '../../hooks/useUserChangeKey';
import { useShareSchedule } from '../../hooks/useShareSchedule';
import { useOwnDbStudio } from '../../store/useMyStudio';
import {
  hostBookingSummariesQuery,
  hostListingsQuery,
  storeDeletedListing,
  storeDuplicatedListing,
  storeSavedListing,
} from '../../lib/hostQueries';
import {
  deleteListing,
  duplicateListing,
  toggleListingStatus,
} from '../../services/hostListingsService';
import { NavDrawer } from '../../components/NavDrawer';
import { DeleteListingModal } from '../../components/host/DeleteListingModal';
import { HostListingCard } from '../../components/host/HostListingCard';
import { ShareFallbackLink } from '../../components/host/ShareFallbackLink';
import { ScheduleShareSheet } from '../../components/host/ScheduleShareSheet';
import {
  ActionErrorNotice,
  HostFirstListingPrompt,
  HostSignInPrompt,
  HostStudioOnboardingPrompt,
  VerificationOptionalNotice,
  VerificationPendingNotice,
  VerificationRejectedNotice,
} from '../../components/host/HostDashboardNotices';
import { NotificationBell } from '../../components/notifications/NotificationBell';
import { InstallCard } from '../../components/install/InstallCard';
import { PushCard } from '../../components/push/PushCard';
import { LoadingScreen } from '../../components/LoadingScreen';
import {
  countListingsByStatus,
  filterListingsByStatus,
  getDraftPublishValidation,
  getLiveGuestMetrics,
  type HostStatusFilter,
} from '../../utils/hostDashboardMetrics';
import { getStatusBadgeConfig } from '../../utils/studioApplicationDisplay';
import type { Listing } from '../../../shared/types';
import {
  canShareListingSchedule,
  canShareStudioSchedule,
} from '../../utils/listingSchedule';
import {
  getListingPath,
  getStudioSchedulePath,
} from '../../../shared/utils/navigation';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import { hostErrorText } from '../../i18n/hostText';
import { useNeighborhoodLabel } from '../../i18n/useLabels';
import { usePageTitle } from '../../hooks/usePageTitle';

interface DashboardErrorState {
  message: string;
  fallback?:
    | 'publishFailed'
    | 'duplicateFailed'
    | 'deleteFailed'
    | 'loadFailed';
  action?: { label: string; to: string };
}

interface BusyListingAction {
  id: string;
  action: 'publish' | 'duplicate' | 'delete';
}

export default function HostDashboardPage() {
  const userKey = useUserChangeKey();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <UserDashboard key={userKey} onOpenMenu={() => setDrawerOpen(true)} />
      {/* Outside the key: a visitor's feedback text must survive a sign-in */}
      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}

function UserDashboard({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { showToast } = useAppStore();
  const { t } = useHostDashboardTranslation();
  usePageTitle(t('title'));
  const { share, fallback } = useShareSchedule();
  const neighborhoodName = useNeighborhoodLabel();
  const { user, authLoading, getUserId } = useAuthSession();
  const dbStudio = useOwnDbStudio();
  const location = useLocation();
  const navigate = useNavigate();
  const [justOnboarded] = useState(() =>
    Boolean(
      (location.state as { justOnboarded?: boolean } | null)?.justOnboarded,
    ),
  );

  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const closeShareSheet = useCallback(() => setShareSheetOpen(false), []);
  const [filter, setFilter] = useState<HostStatusFilter>('all');
  const [listingToDelete, setListingToDelete] = useState<Listing | null>(null);

  const [actionError, setActionError] = useState<DashboardErrorState | null>(
    null,
  );
  const [dismissedLoadErrorAt, setDismissedLoadErrorAt] = useState(0);
  const [busyAction, setBusyAction] = useState<BusyListingAction | null>(null);

  const queryClient = useQueryClient();
  const userId = user?.id ?? '';
  const readEnabled = !authLoading && Boolean(user);

  const listingsQuery = useQuery({
    ...hostListingsQuery(userId),
    enabled: readEnabled,
  });
  const dbListings = useMemo(
    () => listingsQuery.data?.listings ?? [],
    [listingsQuery.data],
  );
  const studio = listingsQuery.data?.studio ?? dbStudio;
  const queriedStudioId = listingsQuery.data?.studio?.id ?? '';

  // The summaries have their own query, so a failure here still shows the Listings
  const summariesQuery = useQuery({
    ...hostBookingSummariesQuery(userId, queriedStudioId),
    enabled: readEnabled && Boolean(queriedStudioId),
  });
  // After a failed read the cards use the Listing's own numbers, as before; old counts would look current
  const bookingSummaries = summariesQuery.isError
    ? undefined
    : summariesQuery.data?.summariesByListingId;

  const loading =
    readEnabled &&
    (listingsQuery.isPending ||
      (Boolean(queriedStudioId) && summariesQuery.isPending));

  const loadError =
    listingsQuery.isError &&
    listingsQuery.errorUpdatedAt !== dismissedLoadErrorAt
      ? listingsQuery.error.message
      : null;
  const shownError: DashboardErrorState | null =
    actionError ??
    (loadError ? { message: loadError, fallback: 'loadFailed' } : null);

  const clearErrors = () => {
    setActionError(null);
    setDismissedLoadErrorAt(listingsQuery.errorUpdatedAt);
  };

  const counts = useMemo(() => countListingsByStatus(dbListings), [dbListings]);

  const filteredListings = useMemo(
    () => filterListingsByStatus(dbListings, filter),
    [dbListings, filter],
  );

  const getGuestMetrics = (listing: Listing) =>
    getLiveGuestMetrics(
      listing,
      listing.id ? bookingSummaries?.[listing.id] : undefined,
    );

  const handlePublishDraft = async (listing: Listing) => {
    clearErrors();
    if (!listing.id || listing.status !== 'paused') return;

    const issue = getDraftPublishValidation(listing, studio);
    if (issue) {
      setActionError({
        message: issue.message,
        action: {
          label: t('completeStep', { step: issue.step }),
          to: `/host/${listing.slug}/edit?step=${issue.step}`,
        },
      });
      showToast(hostErrorText(issue.message));
      return;
    }

    setBusyAction({ id: listing.id, action: 'publish' });
    const startedBy = getUserId();
    const userChanged = () => getUserId() !== startedBy;
    try {
      const { listing: updated, error } = await toggleListingStatus(
        listing.id,
        'published',
      );

      if (error || !updated) {
        if (userChanged()) return;
        const msg = error || 'Unable to publish workshop.';
        setActionError({ message: msg, fallback: 'publishFailed' });
        showToast(hostErrorText(msg, t('publishFailed')));
        return;
      }

      await storeSavedListing(queryClient, userId, updated, listing.slug);
      invalidateListingCache(listing.slug);
      if (userChanged()) return;
      showToast(t('publishedToDiscover'));
    } catch (err) {
      if (userChanged()) return;
      const msg =
        err instanceof Error ? err.message : 'Unable to publish workshop.';
      setActionError({ message: msg, fallback: 'publishFailed' });
      showToast(hostErrorText(msg, t('publishFailed')));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDuplicate = async (listing: Listing) => {
    clearErrors();
    if (!listing.id) return;

    setBusyAction({ id: listing.id, action: 'duplicate' });
    const startedBy = getUserId();
    const userChanged = () => getUserId() !== startedBy;
    try {
      const { listing: duplicated, error } = await duplicateListing(
        listing.id,
        {
          queryClient,
          userId,
        },
      );

      if (error || !duplicated) {
        if (userChanged()) return;
        const msg = error || 'Unable to duplicate workshop.';
        setActionError({ message: msg, fallback: 'duplicateFailed' });
        showToast(hostErrorText(msg, t('duplicateFailed')));
        return;
      }

      if (userId) {
        await storeDuplicatedListing(queryClient, userId, duplicated);
      }
      if (userChanged()) return;
      navigate(`/host/${duplicated.slug}/edit?step=2`);
    } catch (err) {
      if (userChanged()) return;
      const msg =
        err instanceof Error ? err.message : 'Unable to duplicate workshop.';
      setActionError({ message: msg, fallback: 'duplicateFailed' });
      showToast(hostErrorText(msg, t('duplicateFailed')));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDelete = async (slug: string) => {
    clearErrors();
    const target = dbListings.find((w) => w.slug === slug);
    setListingToDelete(null);
    if (!target?.id) return;

    setBusyAction({ id: target.id, action: 'delete' });
    const startedBy = getUserId();
    const userChanged = () => getUserId() !== startedBy;
    try {
      const { error } = await deleteListing(target.id);

      if (error) {
        if (userChanged()) return;
        setActionError({ message: error, fallback: 'deleteFailed' });
        showToast(hostErrorText(error, t('deleteFailed')));
        return;
      }

      await storeDeletedListing(queryClient, userId, target);
      invalidateListingCache(slug);
      if (userChanged()) return;
      showToast(t('deleted'));
    } catch (err) {
      if (userChanged()) return;
      const msg =
        err instanceof Error ? err.message : 'Unable to delete workshop.';
      setActionError({ message: msg, fallback: 'deleteFailed' });
      showToast(hostErrorText(msg, t('deleteFailed')));
    } finally {
      setBusyAction(null);
    }
  };

  const filterTabs: Array<{
    id: HostStatusFilter;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: t('tabs.all'), count: counts.all },
    { id: 'published', label: t('tabs.published'), count: counts.published },
    { id: 'drafts', label: t('tabs.drafts'), count: counts.paused },
  ];

  const needsAuth = !authLoading && !user;
  const needsStudioOnboarding =
    !authLoading && !loading && Boolean(user) && !studio;
  const isDashboardReady =
    !loading && !authLoading && !needsAuth && !needsStudioOnboarding;
  const hasStudio = Boolean(studio);
  const studioDisplayName = studio?.name;
  const studioNeighborhood = studio?.primary_neighborhood;
  const effectiveStatus = studio?.verification_status ?? 'unverified';
  const statusBadge = getStatusBadgeConfig(effectiveStatus);
  const studioSchedulePath =
    studio?.slug &&
    canShareStudioSchedule(dbListings, studio.verification_status)
      ? getStudioSchedulePath(studio.slug)
      : null;

  return (
    <>
      <header className="relative flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label={t('openMenu')}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <Menu size={20} />
        </button>

        <h1 className="gs-title text-[26px] text-foreground">{t('title')}</h1>

        <div className="flex items-center gap-2">
          <NotificationBell from="/host" />
          <Link
            to={needsStudioOnboarding ? '/onboarding/host' : '/host/new'}
            className="inline-flex h-10 items-center gap-1 rounded-full bg-brand px-3.5 text-[12px] font-extrabold uppercase tracking-wider text-brand-foreground shadow-xs transition hover:brightness-95 active:scale-95"
          >
            <Plus size={15} strokeWidth={2.75} />
            <span>{t('new')}</span>
          </Link>
        </div>
      </header>

      {isDashboardReady && (
        <div className="shrink-0 px-5 pb-2.5">
          {/* The Link's overlay makes the whole card open the profile, so the share button is its sibling */}
          <div className="relative flex items-center gap-1.5 rounded-2xl border border-border bg-card px-3.5 py-2.5 transition hover:bg-secondary/50 has-[a:active]:scale-[0.99]">
            <Link
              to="/host/studio"
              className="flex min-w-0 flex-1 items-center justify-between gap-3 after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ink"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground">
                  <Store size={17} strokeWidth={2} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-bold text-foreground">
                    {studioDisplayName}
                  </p>
                  <p className="truncate text-[11.5px] font-medium text-muted-foreground">
                    {hasStudio
                      ? t('studioLine', {
                          neighborhood: studioNeighborhood
                            ? neighborhoodName(studioNeighborhood)
                            : t('bangkok'),
                        })
                      : t('setUpStudio')}
                  </p>
                </div>
              </div>
              {hasStudio && (
                <span
                  className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold ${statusBadge.className}`}
                >
                  {t(`host:status.${effectiveStatus}`)}
                </span>
              )}
            </Link>
            {studioSchedulePath && (
              <button
                type="button"
                onClick={() => setShareSheetOpen(true)}
                aria-haspopup="dialog"
                aria-label={t('shareStudioSchedule')}
                className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95 after:absolute after:-inset-1.5 after:rounded-full"
              >
                <Share2 size={14} aria-hidden="true" />
              </button>
            )}
            <ChevronRight
              size={16}
              className="shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
          {studioSchedulePath && fallback?.path === studioSchedulePath && (
            <ShareFallbackLink url={fallback.url} />
          )}
        </div>
      )}

      {shareSheetOpen && studioSchedulePath && studio?.slug && (
        <ScheduleShareSheet
          slug={studio.slug}
          studioId={studio.id}
          userId={userId}
          onShareLink={() =>
            void share('studio', studio.name, studioSchedulePath)
          }
          onClose={closeShareSheet}
        />
      )}

      {isDashboardReady && hasStudio && justOnboarded && (
        <div className="shrink-0 px-5">
          <InstallCard surface="host_studio" flag="justOnboarded" />
          <PushCard
            surface="host_studio"
            flag="justOnboarded"
            copy={{
              title: t('pushTitle'),
              text: t('pushText'),
            }}
          />
        </div>
      )}

      {isDashboardReady && hasStudio && effectiveStatus === 'unverified' && (
        <VerificationOptionalNotice />
      )}

      {isDashboardReady && hasStudio && effectiveStatus === 'pending' && (
        <VerificationPendingNotice />
      )}

      {isDashboardReady && hasStudio && effectiveStatus === 'rejected' && (
        <VerificationRejectedNotice rejectionNote={studio?.rejection_note} />
      )}

      {shownError && (
        <ActionErrorNotice
          message={hostErrorText(
            shownError.message,
            shownError.fallback && t(shownError.fallback),
          )}
          action={shownError.action}
          onDismiss={clearErrors}
        />
      )}

      {loading || authLoading ? (
        <LoadingScreen message={t('loading')} />
      ) : needsAuth ? (
        <HostSignInPrompt />
      ) : needsStudioOnboarding ? (
        <HostStudioOnboardingPrompt />
      ) : dbListings.length === 0 ? (
        <HostFirstListingPrompt />
      ) : (
        <>
          <div className="shrink-0 px-5 pb-3 pt-1">
            <div
              className="grid grid-cols-3 rounded-full border border-border bg-white p-1"
              role="tablist"
              aria-label={t('filterLabel')}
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
                    className={`flex items-center justify-center gap-1.5 rounded-full border py-2 text-[13px] font-bold transition ${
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
            {filteredListings.length === 0 ? (
              <div className="mt-6 rounded-3xl border border-dashed border-border bg-secondary/40 px-6 py-10 text-center">
                <p className="gs-title text-[24px] text-foreground">
                  {filter === 'published' ? t('noPublished') : t('noDraft')}
                </p>
                <p className="mt-1.5 text-[13px] text-muted-foreground">
                  {filter === 'published'
                    ? t('noPublishedBody')
                    : t('noDraftBody')}
                </p>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="mt-4 inline-flex items-center justify-center rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground transition hover:opacity-90"
                >
                  {t('showAll')}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredListings.map((listing) => {
                  const isBusy = Boolean(
                    listing.id && busyAction?.id === listing.id,
                  );
                  const bookPath = getListingPath(listing.slug, 'book');
                  return (
                    <HostListingCard
                      key={listing.id ?? listing.slug}
                      listing={listing}
                      metrics={getGuestMetrics(listing)}
                      isBusy={isBusy}
                      isPublishing={isBusy && busyAction?.action === 'publish'}
                      isDuplicating={
                        isBusy && busyAction?.action === 'duplicate'
                      }
                      onPublish={(l) => void handlePublishDraft(l)}
                      onDuplicate={(l) => void handleDuplicate(l)}
                      onDelete={setListingToDelete}
                      onShare={
                        canShareListingSchedule(
                          listing,
                          studio?.verification_status,
                        )
                          ? (l) => void share('listing', l.title, bookPath)
                          : undefined
                      }
                      shareFallbackLink={
                        fallback?.path === bookPath ? fallback.url : null
                      }
                    />
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      <DeleteListingModal
        listing={listingToDelete}
        blockers={
          listingToDelete?.id
            ? bookingSummaries?.[listingToDelete.id]
            : undefined
        }
        onClose={() => setListingToDelete(null)}
        onConfirm={(s) => void handleConfirmDelete(s)}
      />
    </>
  );
}
