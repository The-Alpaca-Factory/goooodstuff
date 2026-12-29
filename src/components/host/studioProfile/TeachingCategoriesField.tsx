import type { ListingCategory } from '../../../../shared/types';
import { STUDIO_CATEGORY_OPTIONS } from '../../../utils/studioProfile';
import { CategoryIcon } from '../../CategoryIcon';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';

export interface TeachingCategoriesFieldProps {
  selectedCategories: ListingCategory[];
  onToggle: (category: ListingCategory) => void;
}

export function TeachingCategoriesField({
  selectedCategories,
  onToggle,
}: TeachingCategoriesFieldProps) {
  const { t } = useHostStudioTranslation();

  return (
    <div>
      <span className="block text-[13px] font-semibold text-foreground">
        {t('profile.categories')}
      </span>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {STUDIO_CATEGORY_OPTIONS.map((category) => {
          const selected = selectedCategories.includes(category);
          return (
            <button
              key={category}
              type="button"
              aria-pressed={selected}
              onClick={() => onToggle(category)}
              className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full px-3 text-[13px] font-semibold text-foreground transition active:scale-[0.98] ${
                selected
                  ? 'border-[1.5px] border-[#22c55e] bg-[#f0fdf4]'
                  : 'border border-border bg-background hover:border-foreground/30'
              }`}
            >
              <CategoryIcon
                category={category}
                size={14}
                strokeWidth={2}
                className={
                  selected ? 'text-success-foreground' : 'text-muted-foreground'
                }
              />
              <span>{t(`profile.categoryLabels.${category}`)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
