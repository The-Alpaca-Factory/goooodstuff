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
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatListingPriceLabel, formatPrice } from '../../utils/format';
import { createListingNavState } from '../../utils/navigation';
import {
  getCancellationChipLabel,
  type HostGuestMetrics,
} from '../../utils/hostDashboardMetrics';
import { CategoryIcon } from '../CategoryIcon';
import type { Listing } from '../../types';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';
import {
  useListingCategoryLabel,
  useNeighborhoodLabel,
} from '../../i18n/useLabels';

interface HostListingCardProps {
  listing: Listing;
  metrics: HostGuestMetrics;
  isBusy: boolean;
  isPublishing?: boolean;
  isDuplicating?: boolean;
  onPublish: (listing: Listing) => void;
  onDuplicate: (listing: Listing) => void;
  onDelete: (listing: Listing) => void;
  // Given only when the Listing's schedule can be shared
  onShare?: (listing: Listing) => void;
  shareFallbackLink?: string | null;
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
  onShare,
  shareFallbackLink,
}: HostListingCardProps) {
  const language = useLanguage();
  const { t } = useHostDashboardTranslation();
  const categoryName = useListingCategoryLabel();
  const neighborhoodName = useNeighborhoodLabel();
  const isDraft = listing.status === 'paused';
  const priceLabel = formatListingPriceLabel(listing, language);
  const isFree = priceLabel === formatPrice(0, language);
  const {
    bookedGuests,
    checkedInGuests,
    pendingSlipsCount,
    overdueSlipsCount,
  } = metrics;
  const coverUrl = listing.images[0]?.url ?? '';
  const policyChip = {
    'Reschedule ≥48h': t('card.policyReschedule'),
    'Non-refundable': t('card.policyNonRefundable'),
    '24h free cancel': t('card.policyFree24'),
  }[getCancellationChipLabel(listing)];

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
              {categoryName(listing)}
            </span>

            {isDraft ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-bold text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground" />
                {t('card.draft')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-bold text-brand-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                {t('card.published')}
              </span>
            )}

            {isFree && (
              <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                {priceLabel}
              </span>
            )}

            <span className="inline-flex items-center rounded-full border border-border bg-secondary/50 px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
              {policyChip}
            </span>

            {Boolean(listing.promptPayQr?.qrImageUrl) && (
              <span className="inline-flex items-center gap-1 rounded-full bg-promptpay/10 px-2 py-0.5 text-[11px] font-bold text-promptpay">
                <QrCode size={10} />
                {t('card.promptPay')}
              </span>
            )}

            {pendingSlipsCount > 0 && (
              <Link
                to={`/host/${listing.slug}/guests`}
                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-extrabold text-amber-900 transition hover:bg-amber-100"
              >
                <Hourglass size={10} />
                {t('card.pendingSlips', { count: pendingSlipsCount })}
              </Link>
            )}

            {overdueSlipsCount > 0 && (
              <Link
                to={`/host/${listing.slug}/guests`}
                className="inline-flex items-center gap-1 rounded-full border border-orange-300 bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-950 transition hover:bg-orange-200"
              >
                <AlertTriangle size={10} />
                {t('card.overdue')}
              </Link>
            )}
          </div>

          <h2 className="gs-title mt-1.5 line-clamp-2 text-[22px] leading-[1.08] text-foreground">
            {listing.title}
          </h2>

          <p className="mt-1 truncate text-[12px] font-medium text-muted-foreground">
            {neighborhoodName(listing.neighborhood)} ·{' '}
            {getNextSlotLabel(listing, language)} ·{' '}
            <span className="font-bold text-foreground">{priceLabel}</span>
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex items-center justify-between gap-2 rounded-2xl bg-secondary/75 px-3.5 py-2.5 text-[12px]">
        <span className="flex items-center gap-1.5 font-semibold text-foreground">
          <Users size={14} className="text-muted-foreground" />
          <span>{t('card.booked', { count: bookedGuests })}</span>
        </span>
        <span className="text-border">·</span>
        <span className="flex items-center gap-1.5 font-semibold text-foreground">
          <CheckCircle2
            size={14}
            className={
              checkedInGuests > 0 ? 'text-success' : 'text-muted-foreground'
            }
          />
          <span>{t('card.checkedIn', { count: checkedInGuests })}</span>
        </span>
      </div>

      <div className="mt-3.5 flex items-center gap-2">
        <Link
          to={`/host/${listing.slug}/guests`}
          className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-2.5 text-[12px] font-bold text-ink-foreground transition hover:opacity-90 active:scale-[0.98]"
        >
          {/* A draft row has a third button, so the icon makes room for the label */}
          {!isDraft && <Users size={14} />}
          <span>{t('card.guestList')}</span>
          <span className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-brand-foreground">
            {bookedGuests}
          </span>
        </Link>

        <Link
          to={`/host/${listing.slug}/edit`}
          className="inline-flex h-10 items-center justify-center gap-1 rounded-full border border-border bg-card px-3 text-[12px] font-bold text-foreground transition hover:bg-secondary active:scale-95"
        >
          <Pencil size={13} />
          <span>{t('card.edit')}</span>
        </Link>

        {onShare && (
          <button
            type="button"
            onClick={() => onShare(listing)}
            aria-label={t('card.shareScheduleNamed', { title: listing.title })}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95"
          >
            <Share2 size={16} aria-hidden="true" />
          </button>
        )}

        {isDraft && (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onPublish(listing)}
            aria-label={t('card.publishNamed', { title: listing.title })}
            className="inline-flex h-10 items-center justify-center gap-1 rounded-full border border-brand/60 bg-brand/20 px-3 text-[12px] font-bold text-brand-foreground transition hover:bg-brand/30 active:scale-95 disabled:opacity-50"
          >
            {isPublishing ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <Play size={12} />
            )}
            <span>{t('card.publish')}</span>
          </button>
        )}
      </div>

      {shareFallbackLink && (
        <div className="mt-2 rounded-2xl border border-border bg-background p-3 text-sm">
          <p className="text-muted-foreground">{t('copyToShare')}</p>
          <p className="mt-1 select-all break-all font-medium text-ink">
            {shareFallbackLink}
          </p>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border/70 pt-2">
        <Link
          to={`/listings/${listing.slug}`}
          state={createListingNavState('/host')}
          className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[12px] font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        >
          <ExternalLink size={13} />
          <span>{t('card.viewListing')}</span>
        </Link>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDuplicate(listing)}
            aria-label={t('card.duplicateNamed', { title: listing.title })}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-semibold text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50"
          >
            {isDuplicating ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Copy size={13} />
            )}
            <span>
              {isDuplicating ? t('card.duplicating') : t('card.duplicate')}
            </span>
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDelete(listing)}
            aria-label={t('card.deleteNamed', { title: listing.title })}
            className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-semibold text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
          >
            <Trash2 size={13} />
            <span>{t('card.delete')}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
