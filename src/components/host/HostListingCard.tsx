import { Loader2, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  formatDatesTba,
  formatDayMonth,
  formatListingPriceLabel,
} from '../../../shared/utils/format';
import {
  getListingCardSlot,
  getListingTotalCapacity,
  isListingPast,
  type HostGuestMetrics,
} from '../../utils/hostDashboardMetrics';
import { CategoryIcon } from '../CategoryIcon';
import { HostListingOptionsMenu } from './HostListingOptionsMenu';
import { ShareFallbackLink } from './ShareFallbackLink';
import type { Listing } from '../../../shared/types';
import { useLanguage } from '../../i18n/useLanguage';
import { useHostDashboardTranslation } from '../../i18n/useHostDashboardTranslation';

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

const OUTLINE_PILL_CLASS =
  'inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[20px] border-[1.5px] border-border bg-card px-3.5 text-[12px] font-bold uppercase tracking-[0.08em] text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-50';

const GUEST_PILL_CLASS =
  'inline-flex h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[20px] border border-border bg-secondary/75 px-3.5 text-[12px] font-semibold text-foreground transition hover:bg-secondary active:scale-95';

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
  const isDraft = listing.status === 'paused';
  const isPast = !isDraft && isListingPast(listing);
  const priceLabel = formatListingPriceLabel(listing, language);
  const slot = getListingCardSlot(listing);
  const { bookedGuests } = metrics;
  const totalCapacity = getListingTotalCapacity(listing);
  const coverUrl = listing.images[0]?.url ?? '';

  return (
    <article className="rounded-3xl border border-border bg-card p-4 shadow-xs">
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
          <div className="flex items-center justify-between gap-2">
            {isDraft ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-[13px] font-semibold leading-4 tracking-[0.1px] text-foreground">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-muted-foreground"
                  aria-hidden="true"
                />
                {t('card.draft')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-[13px] font-semibold leading-4 tracking-[0.1px] text-success-foreground">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-success"
                  aria-hidden="true"
                />
                {t('card.published')}
              </span>
            )}

            <HostListingOptionsMenu
              listing={listing}
              isDraft={isDraft}
              isBusy={isBusy}
              isDuplicating={isDuplicating}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
              onShare={onShare}
            />
          </div>

          <h2 className="gs-title mt-1.5 line-clamp-2 text-[22px] leading-[22.44px] tracking-[-0.22px] text-foreground">
            {listing.title}
          </h2>

          <div className="mt-1 flex items-center justify-between gap-2 text-[12px] leading-[18px]">
            <div className="flex min-w-0 items-center gap-2 font-medium text-muted-foreground">
              {slot ? (
                <>
                  <span className="truncate">
                    {formatDayMonth(slot.dateIso, language)}
                  </span>
                  <span className="shrink-0">{slot.time}</span>
                </>
              ) : (
                <span className="truncate">{formatDatesTba(language)}</span>
              )}
            </div>
            <span className="shrink-0 font-bold text-foreground">
              {priceLabel}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-3.5">
        {isDraft ? (
          <>
            <Link
              to={`/host/${listing.slug}/edit`}
              className={OUTLINE_PILL_CLASS}
            >
              {t('card.edit')}
            </Link>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onPublish(listing)}
              aria-label={t('card.publishNamed', { title: listing.title })}
              className={OUTLINE_PILL_CLASS}
            >
              {isPublishing && (
                <Loader2
                  size={13}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>{t('card.publish')}</span>
            </button>
          </>
        ) : isPast ? (
          <>
            <Link
              to={`/host/${listing.slug}/guests`}
              aria-label={`${t('card.guestList')} ${bookedGuests}/${totalCapacity}`}
              className={`${GUEST_PILL_CLASS} shrink-0`}
            >
              <Users
                size={18}
                className="text-muted-foreground"
                aria-hidden="true"
              />
              <span>
                {bookedGuests}/{totalCapacity}
              </span>
            </Link>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onDuplicate(listing)}
              aria-label={t('card.duplicateNamed', { title: listing.title })}
              className={OUTLINE_PILL_CLASS}
            >
              {isDuplicating && (
                <Loader2
                  size={13}
                  className="animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>
                {isDuplicating ? t('card.duplicating') : t('card.duplicate')}
              </span>
            </button>
          </>
        ) : (
          <>
            <Link
              to={`/host/${listing.slug}/guests`}
              aria-label={`${t('card.guestList')} ${bookedGuests}/${totalCapacity}`}
              className={`${GUEST_PILL_CLASS} min-w-0 flex-1`}
            >
              <Users
                size={18}
                className="text-muted-foreground"
                aria-hidden="true"
              />
              <span>
                {bookedGuests}/{totalCapacity}
              </span>
            </Link>
            <Link
              to={`/host/${listing.slug}/edit`}
              className={OUTLINE_PILL_CLASS}
            >
              {t('card.edit')}
            </Link>
            <button
              type="button"
              onClick={() => {
                // Flow wired in a follow-up
              }}
              className={OUTLINE_PILL_CLASS}
            >
              {t('card.markAsFull')}
            </button>
          </>
        )}
      </div>

      {shareFallbackLink && <ShareFallbackLink url={shareFallbackLink} />}
    </article>
  );
}
