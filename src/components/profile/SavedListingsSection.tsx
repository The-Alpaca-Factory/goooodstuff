import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { ChevronRight, Compass, Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { LoadingScreen } from '../LoadingScreen';
import { SavedActivityCard } from './SavedActivityCard';
import type { Listing } from '../../../shared/types';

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
  const { t } = useProfileTranslation();

  return (
    <section aria-label={t('saved.title')}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold leading-[22px] text-foreground">
          {t('saved.title')}
        </h3>
        {savedListings.length > 0 && (
          <Link
            to="/profile/saved"
            className="inline-flex items-center gap-0.5 text-[12px] font-semibold leading-4 text-foreground transition hover:opacity-75"
          >
            <span>{t('saved.seeAll', { count: savedListings.length })}</span>
            <ChevronRight size={13} strokeWidth={2.2} aria-hidden="true" />
          </Link>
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
            <Heart size={19} aria-hidden="true" />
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
          {savedListings.slice(0, 2).map((listing) => (
            <SavedActivityCard
              key={listing.slug}
              listing={listing}
              originPath="/profile"
              onRemove={onRemove}
            />
          ))}
        </div>
      )}
    </section>
  );
}
