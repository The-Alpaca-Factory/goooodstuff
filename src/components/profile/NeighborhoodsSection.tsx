import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { useNeighborhoodLabel } from '../../i18n/useLabels';
import { MapPin } from 'lucide-react';
import { FAVORITE_NEIGHBORHOODS } from '../../utils/personalization';
import type { UserProfile } from '../../../shared/types';

interface NeighborhoodsSectionProps {
  profile: UserProfile;
  customSavedAreas: string[];
  onToggleArea: (area: string) => void;
}

export function NeighborhoodsSection({
  profile,
  customSavedAreas,
  onToggleArea,
}: NeighborhoodsSectionProps) {
  const { t } = useProfileTranslation();
  const neighborhoodName = useNeighborhoodLabel();
  return (
    <section aria-label={t('areas.title')}>
      <div className="flex items-baseline justify-between">
        <h3 className="text-[15px] font-bold text-foreground">
          {t('areas.title')}
        </h3>
        <span className="text-xs font-medium text-muted-foreground">
          {t('areas.hint')}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {FAVORITE_NEIGHBORHOODS.map((area) => {
          const selected = profile.savedAreas.includes(area);
          return (
            <button
              key={area}
              type="button"
              onClick={() => onToggleArea(area)}
              aria-pressed={selected}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-semibold transition active:scale-95 ${
                selected
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
              }`}
            >
              <MapPin
                size={13}
                strokeWidth={2.2}
                className={
                  selected ? 'text-[var(--brand)]' : 'text-muted-foreground'
                }
                aria-hidden="true"
              />
              <span>{neighborhoodName(area)}</span>
            </button>
          );
        })}

        {customSavedAreas.map((area) => (
          <button
            key={`custom-area-${area}`}
            type="button"
            onClick={() => onToggleArea(area)}
            aria-pressed={true}
            title={t('interests.remove')}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ink)] bg-[var(--ink)] px-3.5 py-2 text-[13px] font-semibold text-[var(--ink-foreground)] shadow-xs transition active:scale-95"
          >
            <MapPin
              size={13}
              strokeWidth={2.2}
              className="text-[var(--brand)]"
              aria-hidden="true"
            />
            <span>{area}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
