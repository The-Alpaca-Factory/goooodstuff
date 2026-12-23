import { useLanguage } from '../../i18n/useLanguage';
import { formatReviewDate } from '../../utils/format';
import { useState, type FormEvent } from 'react';
import { CheckCircle2, MessageSquare, Star } from 'lucide-react';
import type { ListingReview } from '../../types/index';
import { useListingTranslation } from '../../i18n/useListingTranslation';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Fair',
  3: 'Good',
  4: 'Great',
  5: 'Loved it',
};

interface ReviewsListProps {
  rating: number;
  reviewCount: number;
  reviews: ListingReview[];
  loading?: boolean;
  canSubmitReview?: boolean;
  hasReviewed?: boolean;
  onSubmitReview?: (
    rating: number,
    comment: string,
  ) => Promise<{ error: string | null }>;
}

export function ReviewsList({
  rating,
  reviewCount,
  reviews,
  loading = false,
  canSubmitReview = false,
  hasReviewed = false,
  onSubmitReview,
}: ReviewsListProps) {
  const { t } = useListingTranslation();
  const [selectedRating, setSelectedRating] = useState<number>(0);
  const [hoveredRating, setHoveredRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const language = useLanguage();

  const activeStarValue = hoveredRating || selectedRating;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSubmitReview || submitting) return;

    if (selectedRating < 1 || selectedRating > 5) {
      setSubmitError('Please select a star rating from 1 to 5.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);

    try {
      const result = await onSubmitReview(selectedRating, comment.trim());
      if (result.error) {
        setSubmitError(result.error);
      } else {
        setSelectedRating(0);
        setHoveredRating(0);
        setComment('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <Star size={17} className="fill-star text-star" aria-hidden="true" />
          <span className="text-[15px] font-bold text-foreground">
            {reviewCount > 0
              ? `${rating.toFixed(1)} · ${t('reviewCount', {
                  count: reviewCount,
                })}`
              : t('reviews.none')}
          </span>
        </div>

        {hasReviewed && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <CheckCircle2 size={13} aria-hidden="true" />
            {t('reviews.youReviewed')}
          </span>
        )}
      </div>

      {canSubmitReview && !hasReviewed && onSubmitReview && (
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-border bg-card p-4 shadow-2xs"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold text-foreground">
                Write a Review
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Share your verified experience with future guests
              </p>
            </div>
            {activeStarValue > 0 && (
              <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-foreground">
                {activeStarValue}/5 · {RATING_LABELS[activeStarValue]}
              </span>
            )}
          </div>

          <div
            className="mt-3.5 flex items-center gap-1.5"
            role="group"
            aria-label="Select your star rating"
            onMouseLeave={() => setHoveredRating(0)}
          >
            {[1, 2, 3, 4, 5].map((starNum) => {
              const filled = starNum <= activeStarValue;
              return (
                <button
                  key={starNum}
                  type="button"
                  onClick={() => {
                    setSelectedRating(starNum);
                    if (submitError) setSubmitError(null);
                  }}
                  onMouseEnter={() => setHoveredRating(starNum)}
                  aria-label={`Rate ${starNum} out of 5 stars`}
                  aria-pressed={selectedRating === starNum}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white transition hover:border-foreground/30 active:scale-95"
                >
                  <Star
                    size={20}
                    className={
                      filled
                        ? 'fill-star text-star transition-colors'
                        : 'fill-transparent text-muted-foreground/50 transition-colors'
                    }
                  />
                </button>
              );
            })}
          </div>

          <div className="mt-3.5">
            <label htmlFor="listing-review-comment" className="sr-only">
              Review comment (optional)
            </label>
            <textarea
              id="listing-review-comment"
              rows={3}
              maxLength={2000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="What stood out about the host, vibe, or what you made? (optional)"
              className="w-full resize-none rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:border-foreground focus:outline-none"
            />
          </div>

          {submitError && (
            <p
              role="alert"
              className="mt-2.5 rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
            >
              {submitError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || selectedRating < 1}
            className="gs-btn mt-3.5 w-full bg-brand px-5 text-brand-foreground shadow-2xs transition hover:brightness-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'SUBMITTING...' : 'SUBMIT REVIEW'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="space-y-3.5" aria-label={t('reviews.loading')}>
          {[1, 2].map((idx) => (
            <div
              key={idx}
              className="animate-pulse rounded-3xl border border-border bg-card p-4"
            >
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-secondary" />
                <div className="space-y-1.5">
                  <div className="h-3.5 w-28 rounded bg-secondary" />
                  <div className="h-3 w-20 rounded bg-secondary" />
                </div>
              </div>
              <div className="mt-4 h-3.5 w-full rounded bg-secondary" />
              <div className="mt-2 h-3.5 w-2/3 rounded bg-secondary" />
            </div>
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-border bg-secondary/40 px-5 py-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-foreground shadow-2xs">
            <MessageSquare size={18} aria-hidden="true" />
          </div>
          <p className="mt-3 text-[14px] font-semibold leading-relaxed text-foreground">
            {t('reviews.empty')}
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {reviews.map((review) => {
            const filledStars = Math.round(review.rating);
            const hasComment = review.text.trim().length > 0;
            return (
              <article
                key={review.id}
                className="rounded-3xl border border-border bg-card p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-foreground">
                      {review.initials}
                    </div>
                    <div>
                      <p className="text-[15px] font-bold leading-tight text-foreground">
                        {review.author === 'Guest'
                          ? t('reviews.guestAuthor')
                          : review.author}
                      </p>
                      <div
                        className="mt-1 flex items-center gap-0.5"
                        aria-label={t('reviews.rated', {
                          rating: review.rating,
                        })}
                      >
                        {[1, 2, 3, 4, 5].map((starNum) => (
                          <Star
                            key={starNum}
                            size={12}
                            className={
                              starNum <= filledStars
                                ? 'fill-star text-star'
                                : 'fill-border text-border'
                            }
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-1 text-xs font-bold text-ink-foreground">
                    <Star
                      size={11}
                      className="fill-white text-white"
                      aria-hidden="true"
                    />
                    {review.rating.toFixed(1)}
                  </span>
                </div>

                {hasComment && (
                  <p className="mt-3.5 whitespace-pre-line break-words text-[14px] leading-relaxed text-foreground/90">
                    {review.text}
                  </p>
                )}
                {review.createdAt && (
                  <p className="mt-3 text-xs font-medium text-muted-foreground">
                    {formatReviewDate(review.createdAt, language)}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
