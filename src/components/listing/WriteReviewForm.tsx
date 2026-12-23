import { useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import { useReviewTranslation } from '../../i18n/useReviewTranslation';
import { reviewErrorText } from './reviewText';

interface WriteReviewFormProps {
  onSubmitReview: (
    rating: number,
    comment: string,
  ) => Promise<{ error: string | null }>;
}

export function WriteReviewForm({ onSubmitReview }: WriteReviewFormProps) {
  const { t } = useReviewTranslation();
  const [selectedRating, setSelectedRating] = useState<number>(0);
  const [hoveredRating, setHoveredRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const activeStarValue = hoveredRating || selectedRating;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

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
    <form
      onSubmit={handleSubmit}
      className="rounded-3xl border border-border bg-card p-4 shadow-2xs"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-bold text-foreground">
            {t('title')}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {t('subtitle')}
          </p>
        </div>
        {activeStarValue > 0 && (
          <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-foreground">
            {activeStarValue}/5 ·{' '}
            {t(`rating.${activeStarValue as 1 | 2 | 3 | 4 | 5}`)}
          </span>
        )}
      </div>

      <div
        className="mt-3.5 flex items-center gap-1.5"
        role="group"
        aria-label={t('starsLabel')}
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
              aria-label={t('rate', { count: starNum })}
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
          {t('commentLabel')}
        </label>
        <textarea
          id="listing-review-comment"
          rows={3}
          maxLength={2000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={t('commentPlaceholder')}
          className="w-full resize-none rounded-2xl border border-border bg-white px-3.5 py-2.5 text-[14px] leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:border-foreground focus:outline-none"
        />
      </div>

      {submitError && (
        <p
          role="alert"
          className="mt-2.5 rounded-xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
        >
          {reviewErrorText(submitError)}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting || selectedRating < 1}
        className="gs-btn mt-3.5 w-full bg-brand px-5 text-brand-foreground shadow-2xs transition hover:brightness-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? t('submitting') : t('submit')}
      </button>
    </form>
  );
}
