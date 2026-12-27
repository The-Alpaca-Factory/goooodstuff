import { useSelector } from '@tanstack/react-form';
import { Check, Sparkles } from 'lucide-react';
import { ALL_CATEGORIES } from '../../../../shared/data/listings';
import type { ListingCategory } from '../../../../shared/types';
import { CategoryIcon } from '../../CategoryIcon';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { useCategoryLabel } from '../../../i18n/useLabels';
import {
  isYouthOptionRequired,
  normalizeListingCategories,
} from '../../../utils/listingForm';
import { parseCustomCategories } from '../../../utils/personalization';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

export interface StepCategoriesProps {
  form: ListingFormApi;
  hostSpecialties?: string[];
}

export function StepCategories({
  form,
  hostSpecialties = [],
}: StepCategoriesProps) {
  const { t } = useHostListingTranslation();
  const categoryLabel = useCategoryLabel();
  const customCategoriesText = useSelector(
    form.store,
    (state) => state.values.customCategoriesText,
  );
  const parsedCustom = parseCustomCategories(customCategoriesText);
  const quickChips = parseCustomCategories(hostSpecialties.join(', '));

  const toggleSpecialtyChip = (chip: string) => {
    const exists = parsedCustom.some(
      (item) => item.toLowerCase() === chip.toLowerCase(),
    );
    const nextList = exists
      ? parsedCustom.filter((item) => item.toLowerCase() !== chip.toLowerCase())
      : [...parsedCustom, chip];
    form.setFieldValue('customCategoriesText', nextList.join(', '));
    if (nextList.length > 0) {
      clearListingErrors(form, 'categories');
    }
  };

  return (
    <section className="space-y-5">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.categories.title')}
        </h2>
        <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">
          {t('wizard.categories.subtitle')}
        </p>
      </div>

      <form.Field name="categories">
        {(field) => {
          const selected = normalizeListingCategories(field.state.value);
          const selectedSet = new Set(selected);
          const error = fieldError(field.state.meta.errors);

          const toggleCategory = (category: ListingCategory) => {
            const next = selectedSet.has(category)
              ? selected.filter((c) => c !== category)
              : [...selected, category];
            field.setValue(next, { dontValidate: true });
            if (isYouthOptionRequired(next)) {
              form.setFieldValue('youthAllowed', true, { dontValidate: true });
            }
            if (next.length > 0 || parsedCustom.length > 0) {
              clearListingErrors(form, 'categories');
            }
          };

          return (
            <div className="space-y-2.5">
              <div
                role="group"
                aria-label={t('wizard.categories.title')}
                className="space-y-2"
              >
                {ALL_CATEGORIES.map((category) => {
                  const isSelected = selectedSet.has(category);
                  return (
                    <button
                      key={category}
                      type="button"
                      role="checkbox"
                      aria-checked={isSelected}
                      onClick={() => toggleCategory(category)}
                      className={`flex min-h-[46px] w-full cursor-pointer items-center gap-3 rounded-xl border-[1.5px] px-3.5 py-2.5 text-left transition active:scale-[0.99] ${
                        isSelected
                          ? 'border-success bg-success/10'
                          : 'border-border bg-card hover:bg-secondary/60'
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          isSelected
                            ? 'bg-brand/30 text-brand-foreground'
                            : 'bg-secondary text-muted-foreground'
                        }`}
                      >
                        <CategoryIcon category={category} size={16} />
                      </span>
                      <span className="min-w-0 flex-1 text-[14px] font-bold text-foreground">
                        {categoryLabel(category)}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-[1.5px] transition ${
                          isSelected
                            ? 'border-success bg-success text-ink-foreground'
                            : 'border-muted-foreground/50 bg-card'
                        }`}
                      >
                        {isSelected && <Check size={13} strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selected.length > 0 && (
                <p
                  role="status"
                  className="text-[12px] font-semibold text-success-foreground"
                >
                  {t('wizard.categories.selectedCount', {
                    count: selected.length,
                  })}
                </p>
              )}

              {error && (
                <p
                  role="alert"
                  className="text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          );
        }}
      </form.Field>

      <form.Field name="customCategoriesText">
        {(field) => (
          <div className="space-y-2 pt-1">
            <label
              htmlFor="wizard-custom-specialties"
              className="block text-[13px] font-semibold text-foreground"
            >
              {t('wizard.categories.customLabel')}
            </label>
            <input
              id="wizard-custom-specialties"
              type="text"
              value={field.state.value}
              onChange={(e) => {
                const next = e.target.value;
                field.setValue(next, { dontValidate: true });
                if (parseCustomCategories(next).length > 0) {
                  clearListingErrors(form, 'categories');
                }
              }}
              placeholder={t('wizard.categories.customPlaceholder')}
              className="w-full rounded-xl border border-border bg-card px-4 py-3 text-[14px] text-foreground placeholder:text-muted-foreground/70 focus:border-ink focus:outline-none"
            />
            <p className="text-[12px] text-muted-foreground">
              {t('wizard.categories.customHint')}
            </p>

            {quickChips.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {quickChips.map((chip) => {
                  const active = parsedCustom.some(
                    (item) => item.toLowerCase() === chip.toLowerCase(),
                  );
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => toggleSpecialtyChip(chip)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition active:scale-[0.98] ${
                        active
                          ? 'border-ink bg-ink text-ink-foreground'
                          : 'border-border bg-secondary text-foreground hover:bg-secondary/80'
                      }`}
                    >
                      <Sparkles size={11} aria-hidden="true" />
                      {chip}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </form.Field>
    </section>
  );
}
