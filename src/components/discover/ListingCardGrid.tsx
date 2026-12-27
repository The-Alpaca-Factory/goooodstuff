import { useLanguage } from '../../i18n/useLanguage';
import { Link } from 'react-router-dom';
import { SearchX, Sparkles, Star } from 'lucide-react';
import {
  formatListingPriceLabel,
  formatSeatsLeft,
} from '../../../shared/utils/format';
import { CategoryIcon } from '../CategoryIcon';
import { useDiscoverTranslation } from '../../i18n/useDiscoverTranslation';
import {
  useListingCategoryLabel,
  useNeighborhoodLabel,
} from '../../i18n/useLabels';
import type { Listing } from '../../../shared/types';
import { getActivityImageSrcSet } from '../../../shared/utils/responsiveImage';
import {
  createListingNavState,
  getListingPath,
} from '../../../shared/utils/navigation';
import {
  getRemainingSeats,
  getSessionLabelForDate,
} from '../../../shared/utils/listingCardLabels';

// Loaded on first intent so the prefetch module and its mappers stay out of the entry chunk
function prefetchListingOnIntent(slug: string) {
  void import('../../services/listingPrefetch').then((m) =>
    m.prefetchListing(slug),
  );
}

interface ListingCardGridProps {
  listings: Listing[];
  selectedDate: string | null;
  matchedSlugs?: Set<string>;
  hasActiveFilters?: boolean;
  onResetFilters: () => void;
}

export function ListingCardGrid({
  listings,
  selectedDate,
  matchedSlugs,
  hasActiveFilters = true,
  onResetFilters,
}: ListingCardGridProps) {
  const language = useLanguage();
  const { t } = useDiscoverTranslation();
  const listingCategoryLabel = useListingCategoryLabel();
  const neighborhoodName = useNeighborhoodLabel();
  if (listings.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl bg-secondary/70 px-6 py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-muted-foreground shadow-xs">
          {hasActiveFilters ? (
            <SearchX size={22} strokeWidth={1.9} />
          ) : (
            <Sparkles size={22} strokeWidth={1.9} />
          )}
        </div>
        <h3 className="gs-title mt-3.5 text-2xl text-foreground">
          {t(hasActiveFilters ? 'noResultsTitle' : 'noListingsTitle')}
        </h3>
        <p className="mt-1 max-w-[250px] text-xs leading-relaxed text-muted-foreground">
          {t(hasActiveFilters ? 'noResultsBody' : 'noListingsBody')}
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-4 rounded-full bg-[var(--ink)] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95"
          >
            {t('resetFilters')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3.5">
      {listings.map((listing, index) => {
        const sessionTimeLabel = getSessionLabelForDate(
          listing,
          selectedDate,
          language,
        );
        const seats = getRemainingSeats(listing, selectedDate);
        const heroImage = listing.images[0];
        const listingUrl = getListingPath(listing.slug);

        return (
          <Link
            key={listing.slug}
            to={listingUrl}
            state={createListingNavState('/discover')}
            onPointerDown={() => prefetchListingOnIntent(listing.slug)}
            onFocus={() => prefetchListingOnIntent(listing.slug)}
            className="group flex flex-col overflow-hidden rounded-[24px] bg-secondary/75 transition-all duration-200 hover:bg-secondary active:scale-[0.985]"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[22px] bg-slate-200">
              {heroImage?.url && (
                <img
                  src={heroImage.url}
                  srcSet={getActivityImageSrcSet(heroImage.url)}
                  sizes="(min-width: 448px) 200px, 45vw"
                  alt={heroImage.alt}
                  loading={index < 2 ? 'eager' : 'lazy'}
                  fetchPriority={index === 0 ? 'high' : undefined}
                  decoding="async"
                  width={1200}
                  height={900}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              )}
              <span
                className="absolute left-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-foreground shadow-xs"
                title={listingCategoryLabel(listing)}
              >
                <CategoryIcon
                  category={listing.category}
                  size={15}
                  strokeWidth={2}
                />
              </span>
              {matchedSlugs?.has(listing.slug) && (
                <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[var(--ink)]/85 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-xs backdrop-blur-xs">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[var(--brand)]"
                    aria-hidden="true"
                  />
                  {t('forYouBadge')}
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col justify-between px-3 pb-3 pt-2.5">
              <div>
                <h3 className="gs-title line-clamp-2 text-[18px] text-foreground">
                  {listing.title}
                </h3>
                <p className="mt-0.5 truncate text-[11.5px] font-medium text-muted-foreground">
                  {neighborhoodName(listing.neighborhood)} · {sessionTimeLabel}
                </p>
                {seats !== null && (
                  <p
                    className={`mt-0.5 truncate text-[11px] font-semibold ${
                      seats === 0 ? 'text-destructive' : 'text-foreground/75'
                    }`}
                  >
                    {formatSeatsLeft(seats, language)}
                  </p>
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-1">
                <span className="text-[13.5px] font-bold text-foreground">
                  {formatListingPriceLabel(listing, language)}
                </span>

                <span className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-slate-600">
                  <Star
                    size={11}
                    className="fill-slate-500 text-slate-500"
                    aria-hidden="true"
                  />
                  {listing.rating > 0
                    ? listing.rating.toFixed(1)
                    : t('newRating')}
                </span>
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
