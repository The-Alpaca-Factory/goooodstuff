import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Menu, Plus, Store } from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { useAuthSession, useAccount } from '../../store/auth';
import { isSupabaseConfigured, type StudioRow } from '../../lib/supabase';
import {
  deleteListing,
  fetchMyStudioListings,
  toggleListingStatus,
} from '../../services/hostListingsService';
import {
  fetchHostStudioBookingSummaries,
  type HostListingBookingSummary,
} from '../../services/hostGuestsService';
import { NavDrawer } from '../../components/NavDrawer';
import { DeleteListingModal } from '../../components/host/DeleteListingModal';
import { HostListingCard } from '../../components/host/HostListingCard';
import {
  ActionErrorNotice,
  HostFirstListingPrompt,
  HostSignInPrompt,
  HostStudioLoading,
  HostStudioOnboardingPrompt,
  VerificationOptionalNotice,
  VerificationPendingNotice,
  VerificationRejectedNotice,
} from '../../components/host/HostDashboardNotices';
import {
  countListingsByStatus,
  filterListingsByStatus,
  getLiveGuestMetrics,
  getLocalGuestMetrics,
  type HostStatusFilter,
} from '../../utils/hostDashboardMetrics';
import { getStatusBadgeConfig } from '../../utils/studioApplicationDisplay';
import { hasHostStudioProfile } from '../../utils/studioProfile';
import type { Listing } from '../../types';

export default function HostDashboardPage() {
  const {
    profile,
    hostListings: localHostListings,
    getBookingsForListing,
    toggleHostListingStatus: toggleLocalListingStatus,
    deleteHostListing: deleteLocalListing,
    refreshPublicListings,
    showToast,
  } = useAppStore();
  const { user, authLoading } = useAuthSession();
  const { dbStudio } = useAccount();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filter, setFilter] = useState<HostStatusFilter>('all');
  const [listingToDelete, setListingToDelete] = useState<Listing | null>(null);

  const [dbListings, setDbListings] = useState<Listing[]>([]);
  const [studio, setStudio] = useState<StudioRow | null>(dbStudio);
  const [bookingSummaries, setBookingSummaries] = useState<
    Record<string, HostListingBookingSummary>
  >({});
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyListingId, setBusyListingId] = useState<string | null>(null);

  const loadHostStudio = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    if (authLoading) return;
    if (!user) {
      setStudio(null);
      setDbListings([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const result = await fetchMyStudioListings();
    if (result.error) {
      setActionError(result.error);
    } else {
      setStudio(result.studio);
      setDbListings(result.listings);
      if (result.studio?.id) {
        const summariesRes = await fetchHostStudioBookingSummaries(
          result.studio.id,
        );
        if (!summariesRes.error) {
          setBookingSummaries(summariesRes.summariesByListingId);
        }
      } else {
        setBookingSummaries({});
      }
    }
    setLoading(false);
  }, [authLoading, user]);

  useEffect(() => {
    void loadHostStudio();
  }, [loadHostStudio]);

  useEffect(() => {
    if (dbStudio && !studio) {
      setStudio(dbStudio);
    }
  }, [dbStudio, studio]);

  const hostListings = isSupabaseConfigured ? dbListings : localHostListings;

  const counts = useMemo(
    () => countListingsByStatus(hostListings),
    [hostListings],
  );

  const filteredListings = useMemo(
    () => filterListingsByStatus(hostListings, filter),
    [hostListings, filter],
  );

  const getGuestMetrics = (listing: Listing) =>
    isSupabaseConfigured
      ? getLiveGuestMetrics(
          listing,
          listing.id ? bookingSummaries[listing.id] : undefined,
        )
      : getLocalGuestMetrics(getBookingsForListing(listing.slug));

  const deleteModalGuestCount = listingToDelete
    ? getGuestMetrics(listingToDelete).bookedGuests
    : 0;

  const handleToggleStatus = async (listing: Listing) => {
    setActionError(null);
    if (!isSupabaseConfigured) {
      toggleLocalListingStatus(listing.slug);
      return;
    }

    if (!listing.id) return;
    const nextStatus = listing.status === 'paused' ? 'published' : 'paused';
    setBusyListingId(listing.id);

    const { listing: updated, error } = await toggleListingStatus(
      listing.id,
      nextStatus,
    );
    setBusyListingId(null);

    if (error || !updated) {
      const msg = error || 'Unable to update listing status.';
      setActionError(msg);
      showToast(msg);
      return;
    }

    setDbListings((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
    await refreshPublicListings();
    showToast(
      nextStatus === 'published'
        ? 'Workshop published to Discover'
        : 'Workshop paused',
    );
  };

  const handleConfirmDelete = async (slug: string) => {
    setActionError(null);
    if (!isSupabaseConfigured) {
      deleteLocalListing(slug);
      setListingToDelete(null);
      return;
    }

    const target = dbListings.find((w) => w.slug === slug);
    setListingToDelete(null);
    if (!target?.id) return;

    setBusyListingId(target.id);
    const { error } = await deleteListing(target.id);
    setBusyListingId(null);

    if (error) {
      setActionError(error);
      showToast(error);
      return;
    }

    setDbListings((prev) => prev.filter((item) => item.id !== target.id));
    await refreshPublicListings();
    showToast('Workshop deleted');
  };

  const filterTabs: Array<{
    id: HostStatusFilter;
    label: string;
    count: number;
  }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'published', label: 'Published', count: counts.published },
    { id: 'paused', label: 'Paused', count: counts.paused },
  ];

  const needsAuth = isSupabaseConfigured && !authLoading && !user;
  const needsStudioOnboarding =
    isSupabaseConfigured &&
    !authLoading &&
    !loading &&
    Boolean(user) &&
    !studio;
  const isDashboardReady =
    !loading &&
    !(isSupabaseConfigured && authLoading) &&
    !needsAuth &&
    !needsStudioOnboarding;
  const hasStudio = hasHostStudioProfile(isSupabaseConfigured, profile, studio);
  const studioDisplayName = isSupabaseConfigured
    ? studio?.name
    : profile.studioName?.trim() || 'Your Studio Profile';
  const studioNeighborhood = isSupabaseConfigured
    ? studio?.primary_neighborhood
    : profile.savedAreas?.[0];
  const effectiveStatus =
    (isSupabaseConfigured
      ? studio?.verification_status
      : profile.studioVerificationStatus) ?? 'unverified';
  const statusBadge = getStatusBadgeConfig(effectiveStatus);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <header className="relative flex shrink-0 items-center justify-between px-5 pb-3 pt-5">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open menu"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
        >
          <Menu size={20} />
        </button>

        <h1 className="gs-title text-[26px] text-foreground">Host Studio</h1>

        <Link
          to={needsStudioOnboarding ? '/onboarding/host' : '/host/new'}
          className="inline-flex h-10 items-center gap-1 rounded-full bg-brand px-3.5 text-[12px] font-extrabold uppercase tracking-wider text-brand-foreground shadow-xs transition hover:brightness-95 active:scale-95"
        >
          <Plus size={15} strokeWidth={2.75} />
          <span>New</span>
        </Link>
      </header>

      {isDashboardReady && (
        <div className="shrink-0 px-5 pb-2.5">
          <Link
            to="/host/studio"
            className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3.5 py-2.5 transition hover:bg-secondary/50 active:scale-[0.99]"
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
                    ? `${studioNeighborhood || 'Bangkok'} · Studio Profile`
                    : 'Set up your Studio Profile'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {hasStudio && (
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold ${statusBadge.className}`}
                >
                  {statusBadge.label}
                </span>
              )}
              <ChevronRight
                size={16}
                className="text-muted-foreground"
                aria-hidden="true"
              />
            </div>
          </Link>
        </div>
      )}

      {isDashboardReady && hasStudio && effectiveStatus === 'unverified' && (
        <VerificationOptionalNotice />
      )}

      {isDashboardReady && hasStudio && effectiveStatus === 'pending' && (
        <VerificationPendingNotice />
      )}

      {isDashboardReady && hasStudio && effectiveStatus === 'rejected' && (
        <VerificationRejectedNotice
          rejectionNote={
            isSupabaseConfigured
              ? studio?.rejection_note
              : profile.studioRejectionNote
          }
        />
      )}

      {actionError && (
        <ActionErrorNotice
          message={actionError}
          onDismiss={() => setActionError(null)}
        />
      )}

      {loading || (isSupabaseConfigured && authLoading) ? (
        <HostStudioLoading />
      ) : needsAuth ? (
        <HostSignInPrompt />
      ) : needsStudioOnboarding ? (
        <HostStudioOnboardingPrompt />
      ) : hostListings.length === 0 ? (
        <HostFirstListingPrompt />
      ) : (
        <>
          <div className="shrink-0 px-5 pb-3 pt-1">
            <div
              className="grid grid-cols-3 rounded-full border border-border bg-white p-1"
              role="tablist"
              aria-label="Filter host workshops by status"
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
                  No {filter} workshops
                </p>
                <p className="mt-1.5 text-[13px] text-muted-foreground">
                  {filter === 'paused'
                    ? 'All your workshops are currently live on Discover.'
                    : 'Unpause a workshop or create a new one to go live.'}
                </p>
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="mt-4 inline-flex items-center justify-center rounded-full bg-ink px-4 py-2 text-[12px] font-bold text-ink-foreground transition hover:opacity-90"
                >
                  Show all workshops
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredListings.map((listing) => (
                  <HostListingCard
                    key={listing.id ?? listing.slug}
                    listing={listing}
                    metrics={getGuestMetrics(listing)}
                    isBusy={Boolean(listing.id && busyListingId === listing.id)}
                    onToggleStatus={(l) => void handleToggleStatus(l)}
                    onDelete={setListingToDelete}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}

      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />

      <DeleteListingModal
        listing={listingToDelete}
        activeGuestCount={deleteModalGuestCount}
        onClose={() => setListingToDelete(null)}
        onConfirm={(s) => void handleConfirmDelete(s)}
      />
    </div>
  );
}
