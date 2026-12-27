import { Check } from 'lucide-react';
import { ALL_CATEGORIES } from '../../../../shared/data/listings';
import type { ListingCategory } from '../../../../shared/types';
import { CategoryIcon } from '../../CategoryIcon';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';
import { useCategoryLabel } from '../../../i18n/useLabels';

export function TeachingCategoriesField({
  selectedCategories,
  onToggle,
}: {
  selectedCategories: ListingCategory[];
  onToggle: (category: ListingCategory) => void;
}) {
  const { t } = useHostStudioTranslation();
  const categoryName = useCategoryLabel();
  return (
    <div>
      <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
        {t('categories')}
      </span>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {ALL_CATEGORIES.map((category) => {
          const selected = selectedCategories.includes(category);
          return (
            <button
              key={category}
              type="button"
              aria-pressed={selected}
              onClick={() => onToggle(category)}
              className={`flex cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.98] ${
                selected
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                  : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
              }`}
            >
              <span className="flex items-center gap-2 text-[13px] font-bold">
                <CategoryIcon
                  category={category}
                  size={15}
                  strokeWidth={2}
                  className={
                    selected ? 'text-[var(--brand)]' : 'text-muted-foreground'
                  }
                />
                <span>{categoryName(category)}</span>
              </span>
              <span
                aria-hidden="true"
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                  selected
                    ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                    : 'border border-border bg-card'
                }`}
              >
                {selected && <Check size={10} strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
