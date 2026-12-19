import { ChevronRight, Star } from 'lucide-react';
import type { ListingAbout } from '../../types';

interface ListingLinkRowsProps {
  about: ListingAbout;
  displayedRating: number;
  displayedReviewCount: number;
  canSubmitReview: boolean;
  onOpenAbout: () => void;
  onOpenReviews: () => void;
}

function buildAboutSubtitle(about: ListingAbout): string {
  const parts: string[] = [];
  if (about.steps.length > 0) parts.push("What you'll do");
  if (about.included.length > 0) parts.push("what's included");
  if (about.goodToKnow.length > 0) parts.push('good to know');
  if (parts.length === 0) return '';
  return parts
    .map((part, idx) =>
      idx === 0 ? part : part.charAt(0).toLowerCase() + part.slice(1),
    )
    .join(', ');
}

export function ListingLinkRows({
  about,
  displayedRating,
  displayedReviewCount,
  canSubmitReview,
  onOpenAbout,
  onOpenReviews,
}: ListingLinkRowsProps) {
  const aboutSubtitle = buildAboutSubtitle(about);
  const showAboutRow = Boolean(aboutSubtitle);

  return (
    <div className="space-y-2.5">
      {showAboutRow && (
        <button
          type="button"
          onClick={() => onOpenAbout()}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition hover:bg-secondary/60 active:scale-[0.99]"
        >
          <div>
            <p className="text-[15px] font-bold text-foreground">
              About this listing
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
        onClick={() => onOpenReviews()}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3.5 text-left transition hover:bg-secondary/60 active:scale-[0.99]"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/20">
            <Star size={15} className="fill-star text-star" />
          </span>
          <div>
            <p className="text-[15px] font-bold text-foreground">
              {displayedReviewCount > 0
                ? `${displayedRating.toFixed(1)} · ${displayedReviewCount} ${
                    displayedReviewCount === 1 ? 'review' : 'reviews'
                  }`
                : 'No reviews yet'}
            </p>
            <p className="text-[12px] text-muted-foreground">
              {canSubmitReview
                ? 'Tap to write your verified review'
                : 'Verified guests from Bangkok & beyond'}
            </p>
          </div>
        </div>
        <ChevronRight size={18} className="shrink-0 text-muted-foreground" />
      </button>
    </div>
  );
}
