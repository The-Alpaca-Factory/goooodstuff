import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { ALL_CATEGORIES } from '../../../shared/data/listings';
import { CategoryIcon } from '../CategoryIcon';
import type {
  ListingCategory,
  BudgetTier,
  DurationBucket,
  TimeOfDay,
} from '../../../shared/types';
import {
  EMPTY_SHEET_FILTERS,
  type SheetFilters,
} from '../../utils/discoverFilters';
import { useDiscoverTranslation } from '../../i18n/useDiscoverTranslation';
import { useCategoryLabel } from '../../i18n/useLabels';

const TIME_OPTIONS: TimeOfDay[] = ['Morning', 'Afternoon', 'Evening'];
const BUDGET_OPTIONS: BudgetTier[] = ['฿', '฿฿', '฿฿฿'];
const DURATION_OPTIONS: DurationBucket[] = ['Under 1 hr', '1–2 hr', '2+ hr'];

function toggleInArray<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

interface FiltersSheetProps {
  open: boolean;
  filters: SheetFilters;
  categories?: ListingCategory[];
  getMatchCount: (draft: SheetFilters) => number;
  onApply: (next: SheetFilters) => void;
  onClose: () => void;
}

export function FiltersSheet({
  open,
  filters,
  categories = ALL_CATEGORIES,
  getMatchCount,
  onApply,
  onClose,
}: FiltersSheetProps) {
  const [draft, setDraft] = useState<SheetFilters>(filters);
  const { t } = useDiscoverTranslation();
  const categoryLabel = useCategoryLabel();

  useEffect(() => {
    if (open) {
      setDraft(filters);
    }
  }, [open, filters]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const matchCount = useMemo(
    () => getMatchCount(draft),
    [draft, getMatchCount],
  );

  if (!open) return null;

  const pillClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition active:scale-95 ${
      active
        ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
        : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={t('filters.title')}
    >
      <div className="relative flex h-full w-full max-w-md flex-col justify-end overflow-hidden">
        <button
          type="button"
          aria-label={t('filters.close')}
          onClick={onClose}
          className="absolute inset-0 bg-ink/45 backdrop-blur-[1.5px] transition-opacity"
        />

        <div className="relative z-10 flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl">
          <div className="flex items-center justify-between px-5 pb-3 pt-5">
            <h2 className="gs-title text-[26px] text-foreground">
              {t('filters.title')}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('filters.close')}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-border/70 active:scale-95"
            >
              <X size={18} strokeWidth={2.2} />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-5 pt-1">
            <section>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                {t('filters.activityType')}
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t('filters.pickMany')}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {categories.map((category) => {
                  const active = draft.categories.includes(category);
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          categories: toggleInArray(prev.categories, category),
                        }))
                      }
                      className={pillClass(active)}
                    >
                      <CategoryIcon
                        category={category}
                        size={14}
                        strokeWidth={2}
                        className={
                          active
                            ? 'text-[var(--brand)]'
                            : 'text-muted-foreground'
                        }
                      />
                      <span>{categoryLabel(category)}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                {t('filters.where')}
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={draft.where === 'near-me'}
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, where: 'near-me' }))
                  }
                  className={pillClass(draft.where === 'near-me')}
                >
                  {t('filters.nearMe')}
                </button>
                <button
                  type="button"
                  aria-pressed={draft.where === 'all'}
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, where: 'all' }))
                  }
                  className={pillClass(draft.where === 'all')}
                >
                  {t('filters.allAreas')}
                </button>
              </div>
            </section>

            <section>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                {t('filters.when')}
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {TIME_OPTIONS.map((sessionTime) => {
                  const active = draft.timeOfDay.includes(sessionTime);
                  return (
                    <button
                      key={sessionTime}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          timeOfDay: toggleInArray(prev.timeOfDay, sessionTime),
                        }))
                      }
                      className={pillClass(active)}
                    >
                      {t(`common:timeOfDay.${sessionTime}`)}
                    </button>
                  );
                })}
              </div>
            </section>

            <section>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                {t('filters.budget')}
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {BUDGET_OPTIONS.map((tier) => {
                  const active = draft.budgetTiers.includes(tier);
                  return (
                    <button
                      key={tier}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          budgetTiers: toggleInArray(prev.budgetTiers, tier),
                        }))
                      }
                      className={pillClass(active)}
                    >
                      {tier}
                    </button>
                  );
                })}
              </div>
            </section>

            <section>
              <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                {t('filters.duration')}
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {DURATION_OPTIONS.map((bucket) => {
                  const active = draft.durationBuckets.includes(bucket);
                  return (
                    <button
                      key={bucket}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          durationBuckets: toggleInArray(
                            prev.durationBuckets,
                            bucket,
                          ),
                        }))
                      }
                      className={pillClass(active)}
                    >
                      {t(`filters.durations.${bucket}`)}
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          <div className="flex items-center gap-3 border-t border-border/70 bg-white px-5 py-4">
            <button
              type="button"
              onClick={() => setDraft(EMPTY_SHEET_FILTERS)}
              className="gs-btn min-h-[50px] flex-1 border border-border bg-white text-[13px] text-foreground hover:bg-secondary/70"
            >
              {t('filters.reset')}
            </button>
            <button
              type="button"
              onClick={() => {
                onApply(draft);
                onClose();
              }}
              className="gs-btn min-h-[50px] flex-[1.25] bg-[var(--ink)] text-[13px] text-[var(--ink-foreground)] hover:opacity-95"
            >
              {t('filters.showResults', { count: matchCount })}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
