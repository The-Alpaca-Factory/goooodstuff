import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { Sparkles } from 'lucide-react';
import { ALL_CATEGORIES } from '../../../shared/data/listings';
import { CategoryIcon } from '../CategoryIcon';
import type { ListingCategory, UserProfile } from '../../../shared/types';

interface InterestsSectionProps {
  profile: UserProfile;
  onToggleInterest: (category: ListingCategory) => void;
  onRemoveCustomCategory: (label: string) => void;
}

export function InterestsSection({
  profile,
  onToggleInterest,
  onRemoveCustomCategory,
}: InterestsSectionProps) {
  const { t } = useProfileTranslation();

  return (
    <section aria-label={t('interests.title')}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold leading-[22px] text-foreground">
          {t('interests.title')}
        </h3>
        <span className="text-[12px] font-medium leading-4 text-muted-foreground">
          {t('interests.hint')}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {ALL_CATEGORIES.map((category) => {
          const selected = profile.interests.includes(category);
          return (
            <button
              key={category}
              type="button"
              onClick={() => onToggleInterest(category)}
              aria-pressed={selected}
              className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-semibold leading-[18px] transition active:scale-95 ${
                selected
                  ? 'border-[1.5px] border-success bg-brand/10 text-foreground'
                  : 'border border-border bg-card text-foreground hover:border-ink/40'
              }`}
            >
              <CategoryIcon
                category={category}
                size={14}
                className={
                  selected ? 'text-success-foreground' : 'text-muted-foreground'
                }
              />
              <span>{t(`common:category.${category}`)}</span>
            </button>
          );
        })}

        {(profile.customCategories ?? []).map((customLabel) => (
          <button
            key={`custom-${customLabel}`}
            type="button"
            onClick={() => onRemoveCustomCategory(customLabel)}
            aria-pressed={true}
            title={t('interests.remove')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-[1.5px] border-success bg-brand/10 px-4 py-2.5 text-[13px] font-semibold leading-[18px] text-foreground transition active:scale-95"
          >
            <Sparkles
              size={14}
              strokeWidth={2}
              className="text-success-foreground"
              aria-hidden="true"
            />
            <span>{customLabel}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
