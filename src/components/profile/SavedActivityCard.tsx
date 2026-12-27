import { ChevronRight, Heart, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Listing } from '../../../shared/types';
import { formatDuration, formatPrice } from '../../../shared/utils/format';
import {
  createListingNavState,
  type ListingOrigin,
} from '../../../shared/utils/navigation';
import { useNeighborhoodLabel } from '../../i18n/useLabels';
import { useLanguage } from '../../i18n/useLanguage';
import { useProfileTranslation } from '../../i18n/useProfileTranslation';

export interface SavedActivityCardProps {
  listing: Listing;
  originPath: ListingOrigin;
  onRemove: (slug: string) => void;
}

export function SavedActivityCard({
  listing,
  originPath,
  onRemove,
}: SavedActivityCardProps) {
  const language = useLanguage();
  const { t } = useProfileTranslation();
  const neighborhoodName = useNeighborhoodLabel();

  return (
    <Link
      to={`/listings/${listing.slug}`}
      state={createListingNavState(originPath)}
      className="flex items-center gap-3 rounded-3xl border border-border bg-card p-3 transition hover:bg-secondary/50 active:scale-[0.99]"
    >
      <img
        src={listing.images[0]?.url}
        alt={listing.title}
        loading="lazy"
        decoding="async"
        width={64}
        height={64}
        className="h-16 w-16 shrink-0 rounded-2xl object-cover"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <p className="truncate text-[15px] font-bold leading-5 text-foreground">
          {listing.title}
        </p>
        <p className="flex items-center gap-[5px] text-[12px] leading-4 text-muted-foreground">
          <span className="inline-flex shrink-0 items-center gap-[3px] font-semibold text-foreground">
            <Star
              size={11}
              className="fill-star text-star"
              aria-hidden="true"
            />
            {listing.rating.toFixed(1)}
          </span>
          <span className="truncate font-medium">
            · {neighborhoodName(listing.neighborhood)} ·{' '}
            {formatDuration(listing.durationHours, language)}
          </span>
        </p>
        <p className="flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-[13px] font-bold leading-[18px] text-foreground">
            {formatPrice(listing.price, language)}
          </span>
          <span className="text-[11px] font-medium leading-[15px] text-muted-foreground">
            {t('saved.perPerson')}
          </span>
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={t('saved.remove', { title: listing.title })}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onRemove(listing.slug);
          }}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary transition hover:bg-border/70 active:scale-95"
        >
          <Heart
            size={16}
            className="fill-success text-success"
            aria-hidden="true"
          />
        </button>
        <ChevronRight
          size={16}
          className="text-muted-foreground"
          aria-hidden="true"
        />
      </div>
    </Link>
  );
}
