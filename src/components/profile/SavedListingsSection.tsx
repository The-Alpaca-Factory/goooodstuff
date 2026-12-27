import { useLanguage } from '../../i18n/useLanguage';
import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { ChevronRight, Compass, Heart, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LoadingScreen } from '../LoadingScreen';
import { formatDuration, formatPrice } from '../../../shared/utils/format';
import { createListingNavState } from '../../../shared/utils/navigation';
import type { Listing } from '../../../shared/types';
import { useNeighborhoodLabel } from '../../i18n/useLabels';

interface SavedListingsSectionProps {
  savedListings: Listing[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  onRemove: (slug: string) => void;
}

export function SavedListingsSection({
  savedListings,
  loading,
  failed,
  onRetry,
  onRemove,
}: SavedListingsSectionProps) {
  const language = useLanguage();
  const { t } = useProfileTranslation();
  const neighborhoodName = useNeighborhoodLabel();
  return (
    <section aria-label={t('saved.title')}>
      <div className="flex items-baseline justify-between">
        <h3 className="text-[15px] font-bold text-foreground">
          {t('saved.title')}
        </h3>
        {savedListings.length > 0 && (
          <span className="text-xs font-semibold text-muted-foreground">
            {t('saved.count', { count: savedListings.length })}
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-3 flex rounded-3xl border border-border bg-card py-7">
          <LoadingScreen message={t('saved.loading')} />
        </div>
      ) : failed ? (
        <div
          role="alert"
          className="mt-3 rounded-3xl border border-border bg-card px-5 py-7 text-center"
        >
          <p className="text-sm font-medium text-foreground">
            {t('saved.loadFailed')}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="gs-btn mt-4 bg-brand px-8 text-brand-foreground"
          >
            {t('common:retry')}
          </button>
        </div>
      ) : savedListings.length === 0 ? (
        <div className="mt-3 rounded-3xl border border-dashed border-border bg-secondary/40 px-5 py-7 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-card text-muted-foreground shadow-2xs">
            <Heart size={19} />
          </div>
          <p className="mt-3 text-[15px] font-bold text-foreground">
            {t('saved.emptyTitle')}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {t('saved.emptyBody')}
          </p>
          <Link
            to="/discover"
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold uppercase tracking-wider text-ink-foreground transition hover:opacity-90"
          >
            <Compass size={14} aria-hidden="true" />
            {t('saved.explore')}
          </Link>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          {savedListings.map((listing) => (
            <Link
              key={listing.slug}
              to={`/listings/${listing.slug}`}
              state={createListingNavState('/profile')}
              className="flex items-center gap-3.5 rounded-3xl border border-border bg-card p-3 transition hover:bg-secondary/50 active:scale-[0.99]"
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
              <div className="min-w-0 flex-1">
                <h4 className="truncate text-[15px] font-bold text-foreground">
                  {listing.title}
                </h4>
                <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                  <span className="inline-flex items-center gap-0.5 font-semibold text-foreground">
                    <Star
                      size={11}
                      className="fill-star text-star"
                      aria-hidden="true"
                    />
                    {listing.rating.toFixed(1)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">
                    {neighborhoodName(listing.neighborhood)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDuration(listing.durationHours, language)}</span>
                </p>
                <p className="mt-1 text-[13px] font-bold text-foreground">
                  {formatPrice(listing.price, language)}{' '}
                  <span className="text-[11px] font-medium text-muted-foreground">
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
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95"
                >
                  <Heart size={16} className="fill-brand text-brand" />
                </button>
                <ChevronRight
                  size={16}
                  className="text-muted-foreground"
                  aria-hidden="true"
                />
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
