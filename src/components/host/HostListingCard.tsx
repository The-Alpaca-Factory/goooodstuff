import { getNextSlotLabel } from '../../utils/listingCardLabels';
import { useLanguage } from '../../i18n/useLanguage';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Hourglass,
  Loader2,
  Pencil,
  Play,
  QrCode,
  Trash2,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatPrice } from '../../utils/format';
import { createListingNavState } from '../../utils/navigation';
import { getListingCategoryLabel } from '../../utils/category';
import {
  getCancellationChipLabel,
  type HostGuestMetrics,
} from '../../utils/hostDashboardMetrics';
import { CategoryIcon } from '../CategoryIcon';
import type { Listing } from '../../types';

interface HostListingCardProps {
  listing: Listing;
  metrics: HostGuestMetrics;
  isBusy: boolean;
  isPublishing?: boolean;
  isDuplicating?: boolean;
  onPublish: (listing: Listing) => void;
  onDuplicate: (listing: Listing) => void;
  onDelete: (listing: Listing) => void;
}

export function HostListingCard({
  listing,
  metrics,
  isBusy,
  isPublishing = false,
  isDuplicating = false,
  onPublish,
  onDuplicate,
  onDelete,
}: HostListingCardProps) {
  const language = useLanguage();
  const isDraft = listing.status === 'paused';
  const isFree = listing.price === 0;
  const {
    bookedGuests,
    checkedInGuests,
    pendingSlipsCount,
    overdueSlipsCount,
  } = metrics;
  const coverUrl = listing.images[0]?.url ?? '';
  const policyChip = getCancellationChipLabel(listing);

  return (
    <article className="rounded-3xl border border-border bg-white p-4 shadow-xs">
      <div className="flex items-start gap-3.5">
        <div className="relative h-[78px] w-[78px] shrink-0 overflow-hidden rounded-2xl bg-secondary">
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={listing.title}
              loading="lazy"
              decoding="async"
              width={78}
              height={78}
              className={`h-full w-full object-cover ${
                isDraft ? 'opacity-70 grayscale-[25%]' : ''
              }`}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
              <CategoryIcon category={listing.category} size={22} />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-foreground">
              <CategoryIcon category={listing.category} size={11} />
              {getListingCategoryLabel(listing)}
            </span>

            {isDraft ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                Draft
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-bold text-brand-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                Published
              </span>
            )}

            {isFree && (
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                {formatPrice(0, language)}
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
            {listing.neighborhood} · {getNextSlotLabel(listing, language)} ·{' '}
            <span className="font-bold text-foreground">
              {formatPrice(listing.price, language)}
            </span>
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 rounded-2xl bg-secondary/75 px-3.5 py-2.5 text-[12px]">
        <span className="flex items-center gap-1.5 font-semibold text-foreground">
          <Users size={14} className="text-muted-foreground" />
          <span>
            {bookedGuests} {bookedGuests === 1 ? 'guest' : 'guests'} booked
          </span>
        </span>
        <span className="text-border">·</span>
        <span className="flex items-center gap-1.5 font-semibold text-foreground">
          <CheckCircle2
            size={14}
            className={
              checkedInGuests > 0 ? 'text-success' : 'text-muted-foreground'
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

        {isDraft && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onPublish(listing)}
            aria-label={`Publish ${listing.title}`}
            className="inline-flex h-10 items-center justify-center gap-1 rounded-full border border-brand/60 bg-brand/20 px-3 text-[12px] font-bold text-brand-foreground transition hover:bg-brand/30 active:scale-95 disabled:opacity-50"
          >
            {isPublishing ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Play size={12} />
            )}
            <span>Publish</span>
          </button>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border/70 pt-2">
        <Link
          to={`/listings/${listing.slug}`}
          state={createListingNavState('/host')}
          className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[12px] font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        >
          <ExternalLink size={13} />
          <span>View listing</span>
        </Link>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDuplicate(listing)}
            aria-label={`Duplicate ${listing.title}`}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            {isDuplicating ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Copy size={13} />
            )}
            <span>{isDuplicating ? 'Duplicating…' : 'Duplicate'}</span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDelete(listing)}
            aria-label={`Delete ${listing.title}`}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-semibold text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
          >
            <Trash2 size={13} />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </article>
  );
}
