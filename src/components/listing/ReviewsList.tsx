import { useTranslation } from 'react-i18next';
import { useLanguage } from '../../i18n/useLanguage';
import { formatReviewDate } from '../../../shared/utils/format';
import { WriteReviewForm } from './WriteReviewForm';
import { CheckCircle2, MessageSquare, RefreshCw, Star } from 'lucide-react';
import type { ListingReview } from '../../../shared/types/index';
import { useListingTranslation } from '../../i18n/useListingTranslation';

interface ReviewsListProps {
  rating: number;
  reviewCount: number;
  reviews: ListingReview[];
  loading?: boolean;
  failed?: boolean;
  onRetry?: () => unknown;
  canSubmitReview?: boolean;
  hasReviewed?: boolean;
  // Why this Guest cannot write a Review yet
  blocked?: 'checkInFirst' | 'opensAfterEnd';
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
  failed = false,
  onRetry,
  canSubmitReview = false,
  hasReviewed = false,
  blocked,
  onSubmitReview,
}: ReviewsListProps) {
  const { t } = useListingTranslation();
  const language = useLanguage();
  const { t: tCommon } = useTranslation('common');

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
        <WriteReviewForm onSubmitReview={onSubmitReview} />
      )}

      {blocked && (
        <p className="rounded-2xl border border-border bg-secondary/40 px-4 py-3 text-[13px] font-semibold leading-relaxed text-foreground">
          {t(`reviews.${blocked}`)}
        </p>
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
      ) : failed ? (
        <div className="rounded-3xl border border-dashed border-border bg-secondary/40 px-5 py-8 text-center">
          <p className="text-[14px] font-semibold text-foreground">
            {tCommon('connectionFailed.title')}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {tCommon('connectionFailed.body')}
          </p>
          <button
            type="button"
            onClick={() => void onRetry?.()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-ink-foreground transition hover:opacity-90 active:scale-95"
          >
            <RefreshCw size={13} aria-hidden="true" />
            {tCommon('tryAgain')}
          </button>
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
