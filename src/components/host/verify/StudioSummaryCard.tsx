import { Link } from 'react-router-dom';
import { MapPin, Pencil, Sparkles, Store } from 'lucide-react';
import { ALL_CATEGORIES } from '../../../../shared/data/listings';
import type { ListingCategory } from '../../../../shared/types';
import type { StudioSummaryView } from '../../../utils/studioApplicationDisplay';
import { CategoryIcon } from '../../CategoryIcon';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';
import {
  useCategoryLabel,
  useNeighborhoodLabel,
} from '../../../i18n/useLabels';

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORIES);

export function StudioSummaryCard({ summary }: { summary: StudioSummaryView }) {
  const { t } = useHostStudioTranslation();
  const categoryName = useCategoryLabel();
  const neighborhoodName = useNeighborhoodLabel();
  return (
    <section
      aria-label={t('verify.summaryLabel')}
      className="rounded-3xl border border-border bg-card p-4 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink text-brand">
            <Store size={17} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-extrabold leading-tight text-foreground">
              {summary.name}
            </h2>
            <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-semibold text-muted-foreground">
              <MapPin size={11} strokeWidth={2.3} aria-hidden="true" />
              <span className="truncate">
                {summary.neighborhood === 'Bangkok'
                  ? t('verify.bangkok')
                  : neighborhoodName(summary.neighborhood)}
              </span>
            </p>
          </div>
        </div>

        <Link
          to="/host/studio"
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1.5 text-[11.5px] font-bold text-foreground transition hover:bg-border/60"
        >
          <Pencil size={11} strokeWidth={2.3} aria-hidden="true" />
          <span>{t('verify.editStudio')}</span>
        </Link>
      </div>

      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
        {summary.bio.trim() || t('verify.noBio')}
      </p>

      {(summary.teachingCategories.length > 0 ||
        summary.customCategories.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {summary.teachingCategories.map((cat) => (
            <span
              key={`cat-${cat}`}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-white px-2.5 py-1 text-[11.5px] font-bold text-foreground"
            >
              {VALID_CATEGORIES.has(cat) && (
                <CategoryIcon
                  category={cat as ListingCategory}
                  size={11}
                  strokeWidth={2.3}
                />
              )}
              <span>
                {VALID_CATEGORIES.has(cat)
                  ? categoryName(cat as ListingCategory)
                  : cat}
              </span>
            </span>
          ))}

          {summary.customCategories.map((custom) => (
            <span
              key={`custom-${custom}`}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--ink)]/15 bg-secondary px-2.5 py-1 text-[11.5px] font-bold text-foreground"
            >
              <Sparkles
                size={11}
                strokeWidth={2.3}
                className="text-success"
                aria-hidden="true"
              />
              <span>{custom}</span>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
