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
      <div className="flex items-baseline justify-between">
        <h3 className="text-[15px] font-bold text-foreground">
          {t('interests.title')}
        </h3>
        <span className="text-xs font-medium text-muted-foreground">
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
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[13px] font-semibold transition active:scale-95 ${
                selected
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
              }`}
            >
              <CategoryIcon
                category={category}
                size={14}
                className={
                  selected ? 'text-[var(--brand)]' : 'text-muted-foreground'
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
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ink)] bg-[var(--ink)] px-4 py-2 text-[13px] font-semibold text-[var(--ink-foreground)] shadow-xs transition active:scale-95"
          >
            <Sparkles
              size={13}
              strokeWidth={2.2}
              className="text-[var(--brand)]"
              aria-hidden="true"
            />
            <span>{customLabel}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
