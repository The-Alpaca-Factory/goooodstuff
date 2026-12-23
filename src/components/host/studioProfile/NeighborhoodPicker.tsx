import type { RefObject } from 'react';
import { Check, MapPin, Plus } from 'lucide-react';
import { BANGKOK_NEIGHBORHOODS } from '../../../utils/neighborhoods';
import { useHostStudioTranslation } from '../../../i18n/useHostStudioTranslation';
import { useNeighborhoodLabel } from '../../../i18n/useLabels';

export function NeighborhoodPicker({
  sectionRef,
  customInputRef,
  primaryNeighborhood,
  isOtherNeighborhood,
  customNeighborhood,
  error,
  onSelectPreset,
  onSelectOther,
  onCustomChange,
}: {
  sectionRef: RefObject<HTMLDivElement | null>;
  customInputRef: RefObject<HTMLInputElement | null>;
  primaryNeighborhood: string;
  isOtherNeighborhood: boolean;
  customNeighborhood: string;
  error: string | undefined;
  onSelectPreset: (presetName: string) => void;
  onSelectOther: () => void;
  onCustomChange: (value: string) => void;
}) {
  const { t } = useHostStudioTranslation();
  const neighborhoodName = useNeighborhoodLabel();
  return (
    <div ref={sectionRef}>
      <span className="block text-[12px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
        {t('area.label')} <span className="text-destructive">*</span>
      </span>

      <div
        role="radiogroup"
        aria-label={t('area.group')}
        className="mt-2 flex flex-wrap gap-2"
      >
        {BANGKOK_NEIGHBORHOODS.map((preset) => {
          const active =
            !isOtherNeighborhood &&
            primaryNeighborhood.trim().toLowerCase() ===
              preset.name.toLowerCase();
          return (
            <button
              key={preset.name}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelectPreset(preset.name)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
                active
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
              }`}
            >
              {active ? (
                <Check
                  size={13}
                  strokeWidth={2.8}
                  className="text-[var(--brand)]"
                  aria-hidden="true"
                />
              ) : (
                <MapPin
                  size={13}
                  strokeWidth={2.2}
                  className="text-muted-foreground"
                  aria-hidden="true"
                />
              )}
              <span>{neighborhoodName(preset.name)}</span>
            </button>
          );
        })}

        <button
          type="button"
          role="radio"
          aria-checked={isOtherNeighborhood}
          onClick={onSelectOther}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13px] font-bold transition active:scale-95 ${
            isOtherNeighborhood
              ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
              : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
          }`}
        >
          {isOtherNeighborhood ? (
            <Check
              size={13}
              strokeWidth={2.8}
              className="text-[var(--brand)]"
              aria-hidden="true"
            />
          ) : (
            <Plus
              size={13}
              strokeWidth={2.4}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          )}
          <span>{t('area.other')}</span>
        </button>
      </div>

      {isOtherNeighborhood && (
        <div className="mt-3">
          <label
            htmlFor="studio-profile-custom-neighborhood"
            className="sr-only"
          >
            {t('area.custom')}
          </label>
          <div className="relative">
            <MapPin
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              ref={customInputRef}
              id="studio-profile-custom-neighborhood"
              type="text"
              value={customNeighborhood}
              onChange={(e) => onCustomChange(e.target.value)}
              placeholder={t('area.customPlaceholder')}
              aria-invalid={Boolean(error)}
              className={`h-13 w-full rounded-2xl border bg-card pl-10 pr-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                error
                  ? 'border-destructive focus:border-destructive'
                  : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
              }`}
            />
          </div>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-1.5 text-[12.5px] font-medium text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  );
}
