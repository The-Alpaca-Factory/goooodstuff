import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  Hourglass,
  Loader2,
  Menu,
  Pause,
  Pencil,
  Play,
  Plus,
  QrCode,
  ShieldAlert,
  Sparkles,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';
import { useAuth } from '../../store/auth';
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
import { formatPrice } from '../../data/listings';
import { NavDrawer } from '../../components/NavDrawer';
import {
  CategoryIcon,
} from '../../components/CategoryIcon';
import { getListingCategoryLabel } from '../../utils/category';
import { DeleteListingModal } from '../../components/host/DeleteListingModal';
import { createListingNavState } from '../../utils/navigation';
import type { Listing } from '../../types';

type StatusFilter = 'all' | 'published' | 'paused';

function getCancellationChipLabel(listing: Listing): string {
  if (
    listing.cancellationPolicyCode === 'non_refundable' ||
    /non-refundable/i.test(listing.cancellationPolicy)
  ) {
    return 'Non-refundable';
  }
  return '24h free cancel';
}

export default function HostDashboardPage() {
  const {
    hostListings: localHostListings,
    getBookingsForListing,
    toggleHostListingStatus: toggleLocalListingStatus,
    deleteHostListing: deleteLocalListing,
    refreshPublicListings,
    showToast,
  } = useAppStore();
  const { user, dbStudio, authLoading } = useAuth();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>('all');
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
          result.studio.id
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

  const counts = useMemo(() => {
    const published = hostListings.filter((w) => w.status !== 'paused').length;
    const paused = hostListings.filter((w) => w.status === 'paused').length;
    return {
      all: hostListings.length,
      published,
      paused,
    };
  }, [hostListings]);

  const filteredListings = useMemo(() => {
    if (filter === 'all') return hostListings;
    if (filter === 'published') {
      return hostListings.filter((w) => w.status !== 'paused');
    }
    return hostListings.filter((w) => w.status === 'paused');
  }, [hostListings, filter]);

  const getGuestMetrics = (listing: Listing) => {
    if (isSupabaseConfigured) {
      const liveSummary = listing.id ? bookingSummaries[listing.id] : undefined;
      const bookedFromSessions = Array.isArray(listing.sessions)
        ? listing.sessions.reduce((sum, s) => sum + (s.bookedSeats || 0), 0)
        : 0;
      return {
        bookedGuests: liveSummary?.bookedSeats ?? bookedFromSessions,
        checkedInGuests: liveSummary?.checkedInSeats ?? 0,
        pendingSlipsCount: liveSummary?.pendingSlipsCount ?? 0,
        overdueSlipsCount: liveSummary?.overdueSlipsCount ?? 0,
      };
    }

    const listingBookings = getBookingsForListing(listing.slug);
    let bookedGuests = 0;
    let checkedInGuests = 0;

    for (const b of listingBookings) {
      if (b.status === 'cancelled') continue;
      const count = b.adults + b.youths;
      bookedGuests += count;
      if (b.checkedIn || b.status === 'completed') {
        checkedInGuests += count;
      }
    }

    return {
      bookedGuests,
      checkedInGuests,
      pendingSlipsCount: 0,
      overdueSlipsCount: 0,
    };
  };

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

    const { listing: updated, error } = await toggleListingStatus(listing.id, nextStatus);
    setBusyListingId(null);

    if (error || !updated) {
      const msg = error || 'Unable to update listing status.';
      setActionError(msg);
      showToast(msg);
      return;
    }

    setDbListings((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    await refreshPublicListings();
    showToast(
      nextStatus === 'published'
        ? 'Workshop published to Discover'
        : 'Workshop paused'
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

  const filterTabs: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'published', label: 'Published', count: counts.published },
    { id: 'paused', label: 'Paused', count: counts.paused },
  ];

  const verificationStatus = studio?.verification_status;
  const needsAuth = isSupabaseConfigured && !authLoading && !user;
  const needsStudioOnboarding =
    isSupabaseConfigured && !authLoading && !loading && Boolean(user) && !studio;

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

      {isSupabaseConfigured && verificationStatus === 'pending' && (
        <div className="shrink-0 px-5 pb-2.5">
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-amber-50 px-3.5 py-3 text-[12px] leading-relaxed text-amber-950"
          >
            <Clock size={16} className="mt-0.5 shrink-0 text-amber-700" />
            <p className="font-semibold">
              Host Verification pending — you can draft workshops now and
              publish once approved
            </p>
          </div>
        </div>
      )}

      {isSupabaseConfigured && verificationStatus === 'rejected' && (
        <div className="shrink-0 px-5 pb-2.5">
          <div
            role="alert"
            className="rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-[12px] leading-relaxed text-foreground"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                size={16}
                className="mt-0.5 shrink-0 text-destructive"
              />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-destructive">
                  Host Verification needs updates
                </p>
                {studio?.rejection_note && (
                  <p className="mt-1 text-foreground/85">
                    {studio.rejection_note}
                  </p>
                )}
                <Link
                  to="/onboarding/host"
                  className="mt-2 inline-flex items-center gap-1 font-bold text-ink underline underline-offset-2 hover:opacity-80"
                >
                  <span>Update Studio in Host Onboarding</span>
                  <ArrowRight size={12} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {actionError && (
        <div className="shrink-0 px-5 pb-2.5">
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-[12px] font-semibold text-destructive"
          >
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <p className="flex-1">{actionError}</p>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="shrink-0 rounded-full p-0.5 hover:bg-destructive/10"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {loading || (isSupabaseConfigured && authLoading) ? (
        <div className="flex flex-1 flex-col items-center justify-center px-5 pb-10 text-center">
          <Loader2 size={28} className="animate-spin text-muted-foreground" />
          <p className="mt-3 text-[13px] font-semibold text-muted-foreground">
            Loading your Host Studio...
          </p>
        </div>
      ) : needsAuth ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
          <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
            <h2 className="gs-title text-[30px] leading-[1.06] text-foreground">
              Sign in to manage your Studio
            </h2>
            <p className="mx-auto mt-3 max-w-[280px] text-[14px] leading-relaxed text-muted-foreground">
              Sign in to draft workshops, manage sessions, and track guest
              bookings in Bangkok.
            </p>
            <Link
              to="/login"
              className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              SIGN IN
            </Link>
          </div>
        </div>
      ) : needsStudioOnboarding ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
          <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/25 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-brand-foreground">
              <Sparkles size={12} />
              HOST ONBOARDING
            </span>
            <h2 className="gs-title mt-5 text-[30px] leading-[1.06] text-foreground">
              Set up your Studio first
            </h2>
            <p className="mx-auto mt-3 max-w-[285px] text-[14px] leading-relaxed text-muted-foreground">
              Tell us your Studio name and Bangkok neighborhood to start
              drafting workshops.
            </p>
            <Link
              to="/onboarding/host"
              className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              START HOST ONBOARDING
            </Link>
          </div>
        </div>
      ) : hostListings.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-10 pt-2">
          <div className="w-full rounded-[32px] border border-border bg-secondary/45 px-6 py-9 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/25 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] text-brand-foreground">
              <Sparkles size={12} />
              HOST CRM
            </span>

            <div className="relative mx-auto mt-6 flex h-20 w-20 items-center justify-center rounded-[26px] bg-ink text-brand shadow-md">
              <Store size={32} strokeWidth={1.8} />
              <span
                aria-hidden="true"
                className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-background bg-brand text-brand-foreground shadow-xs"
              >
                <Plus size={14} strokeWidth={3} />
              </span>
            </div>

            <h2 className="gs-title mt-6 text-[32px] leading-[1.04] text-foreground">
              Host your first workshop
            </h2>
            <p className="mx-auto mt-3 max-w-[285px] text-[14px] leading-relaxed text-muted-foreground">
              Create a Bangkok experience and publish it live to Discover.
              Manage sessions and check in guests right from your phone.
            </p>

            <Link
              to="/host/new"
              className="gs-btn mt-7 w-full bg-brand px-6 text-brand-foreground shadow-sm hover:brightness-[0.98]"
            >
              CREATE WORKSHOP
            </Link>

            <Link
              to="/discover"
              className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-bold text-foreground/80 transition hover:text-foreground"
            >
              <span>Explore Discover</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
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
                {filteredListings.map((listing) => {
                  const isPaused = listing.status === 'paused';
                  const isFree = listing.price === 0;
                  const isBusy = Boolean(
                    listing.id && busyListingId === listing.id
                  );
                  const {
                    bookedGuests,
                    checkedInGuests,
                    pendingSlipsCount,
                    overdueSlipsCount,
                  } = getGuestMetrics(listing);
                  const coverUrl = listing.images[0]?.url ?? '';
                  const policyChip = getCancellationChipLabel(listing);

                  return (
                    <article
                      key={listing.id ?? listing.slug}
                      className="rounded-3xl border border-border bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="relative h-[78px] w-[78px] shrink-0 overflow-hidden rounded-2xl bg-secondary">
                          {coverUrl ? (
                            <img
                              src={coverUrl}
                              alt={listing.title}
                              className={`h-full w-full object-cover ${
                                isPaused ? 'opacity-70 grayscale-[25%]' : ''
                              }`}
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                              <CategoryIcon
                                category={listing.category}
                                size={22}
                              />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-foreground">
                              <CategoryIcon
                                category={listing.category}
                                size={11}
                              />
                              {getListingCategoryLabel(listing)}
                            </span>

                            {isPaused ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                                <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                                Paused
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-bold text-brand-foreground">
                                <span className="h-1.5 w-1.5 rounded-full bg-published" />
                                Published
                              </span>
                            )}

                            {isFree && (
                              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                                Free
                              </span>
                            )}

                            <span className="inline-flex items-center rounded-full border border-border bg-secondary/50 px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                              {policyChip}
                            </span>

                            {Boolean(listing.promptPayQr?.qrImageUrl) && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-promptpay/10 px-2 py-0.5 text-[11px] font-bold text-promptpay">
                                <QrCode size={10} />
                                PromptPay QR
                              </span>
                            )}

                            {pendingSlipsCount > 0 && (
                              <Link
                                to={`/host/${listing.slug}/guests`}
                                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-900 transition hover:bg-amber-100"
                              >
                                <Hourglass size={10} />
                                {pendingSlipsCount} pending{' '}
                                {pendingSlipsCount === 1 ? 'slip' : 'slips'}
                              </Link>
                            )}

                            {overdueSlipsCount > 0 && (
                              <Link
                                to={`/host/${listing.slug}/guests`}
                                className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-950 transition hover:bg-orange-200"
                              >
                                <AlertTriangle size={10} />
                                Overdue (&gt;12h)
                              </Link>
                            )}
                          </div>

                          <h2 className="gs-title mt-1.5 line-clamp-2 text-[22px] leading-[1.08] text-foreground">
                            {listing.title}
                          </h2>

                          <p className="mt-1 truncate text-[12px] font-medium text-muted-foreground">
                            {listing.neighborhood} · {listing.nextSlotLabel} ·{' '}
                            <span className="font-bold text-foreground">
                              {formatPrice(listing.price)}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="mt-3.5 flex items-center justify-between gap-2 rounded-2xl bg-secondary/75 px-3.5 py-2.5 text-[12px]">
                        <span className="flex items-center gap-1.5 font-semibold text-foreground">
                          <Users size={14} className="text-muted-foreground" />
                          <span>
                            {bookedGuests}{' '}
                            {bookedGuests === 1 ? 'guest' : 'guests'} booked
                          </span>
                        </span>
                        <span className="text-border">·</span>
                        <span className="flex items-center gap-1.5 font-semibold text-foreground">
                          <CheckCircle2
                            size={14}
                            className={
                              checkedInGuests > 0
                                ? 'text-positive'
                                : 'text-muted-foreground'
                            }
                          />
                          <span>{checkedInGuests} checked in</span>
                        </span>
                      </div>

                      <div className="mt-3.5 flex items-center gap-2">
                        <Link
                          to={`/host/${listing.slug}/guests`}
                          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full bg-ink px-3.5 text-[12px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-[0.98]"
                        >
                          <Users size={14} />
                          <span>Guest List</span>
                          <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-brand-foreground">
                            {bookedGuests}
                          </span>
                        </Link>

                        <Link
                          to={`/host/${listing.slug}/edit`}
                          className="inline-flex h-10 items-center justify-center gap-1 rounded-full border border-border bg-card px-3 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-95"
                        >
                          <Pencil size={13} />
                          <span>Edit</span>
                        </Link>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleStatus(listing)}
                          aria-label={
                            isPaused
                              ? `Publish ${listing.title}`
                              : `Pause ${listing.title}`
                          }
                          className={`inline-flex h-10 items-center justify-center gap-1 rounded-full border px-3 text-[12px] font-bold transition active:scale-95 disabled:opacity-50 ${
                            isPaused
                              ? 'border-brand/60 bg-brand/20 text-brand-foreground hover:bg-brand/30'
                              : 'border-border bg-card text-foreground hover:bg-secondary'
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : isPaused ? (
                            <Play size={12} />
                          ) : (
                            <Pause size={12} />
                          )}
                          <span>{isPaused ? 'Publish' : 'Pause'}</span>
                        </button>
                      </div>

                      <div className="mt-2 flex items-center justify-between border-t border-border/70 pt-2">
                        <Link
                          to={`/listings/${listing.slug}`}
                          state={createListingNavState('/host')}
                          className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[12px] font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                        >
                          <ExternalLink size={13} />
                          <span>View listing</span>
                        </Link>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setListingToDelete(listing)}
                          aria-label={`Delete ${listing.title}`}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-semibold text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                        >
                          <Trash2 size={13} />
                          <span>Delete</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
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
