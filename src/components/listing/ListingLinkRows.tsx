import { ChevronRight, Star } from 'lucide-react';
import type { ListingAbout } from '../../../shared/types';
import { useListingTranslation } from '../../i18n/useListingTranslation';

interface ListingLinkRowsProps {
  about: ListingAbout;
  displayedRating: number;
  displayedReviewCount: number;
  canSubmitReview: boolean;
  onOpenAbout: () => void;
  onOpenReviews: () => void;
}

function buildAboutSubtitle(
  about: ListingAbout,
  t: ReturnType<typeof useListingTranslation>['t'],
): string {
  const parts: string[] = [];
  if (about.steps.length > 0) parts.push(t('rows.whatYouDo'));
  if (about.included.length > 0) parts.push(t('rows.included'));
  if (about.goodToKnow.length > 0) parts.push(t('rows.goodToKnow'));
  return parts.join(', ');
}

export function ListingLinkRows({
  about,
  displayedRating,
  displayedReviewCount,
  canSubmitReview,
  onOpenAbout,
  onOpenReviews,
}: ListingLinkRowsProps) {
  const { t } = useListingTranslation();
  const aboutSubtitle = buildAboutSubtitle(about, t);
  const showAboutRow = Boolean(aboutSubtitle);

  return (
    <div className="space-y-2.5">
      {showAboutRow && (
        <button
          type="button"
          onClick={onOpenAbout}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition hover:bg-secondary/60 active:scale-[0.99]"
        >
          <div>
            <p className="text-[15px] font-bold text-foreground">
              {t('rows.aboutTitle')}
            </p>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              {aboutSubtitle}
            </p>
          </div>
          <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
        </button>
      )}

      <button
        type="button"
        onClick={onOpenReviews}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition hover:bg-secondary/60 active:scale-[0.99]"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/20">
            <Star size={15} className="fill-star text-star" />
          </span>
          <div>
            <p className="text-[15px] font-bold text-foreground">
              {displayedReviewCount > 0
                ? `${displayedRating.toFixed(1)} · ${t('reviewCount', {
                    count: displayedReviewCount,
                  })}`
                : t('rows.noReviews')}
            </p>
            <p className="text-[12px] text-muted-foreground">
              {canSubmitReview ? t('rows.writeHint') : t('rows.verifiedHint')}
            </p>
          </div>
        </div>
        <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
      </button>
    </div>
  );
}
