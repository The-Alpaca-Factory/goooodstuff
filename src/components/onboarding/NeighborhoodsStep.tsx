import { ArrowRight, Check, Compass, MapPin } from 'lucide-react';
import { FAVORITE_NEIGHBORHOODS } from '../../utils/personalization';

export interface NeighborhoodsStepProps {
  selectedAreas: string[];
  onToggleArea: (area: string) => void;
  onToggleAllAreas: () => void;
  onFinish: () => void;
}

const NEIGHBORHOOD_VIBE_HINTS: Record<string, string> = {
  Ari: 'Cafes & indie craft',
  'Phrom Phong': 'Food & home kitchens',
  Thonglor: 'Wine bars & socials',
  Sathorn: 'Skyline & wellness',
  'Talad Noi': 'Historic alleys & art',
  'Bang Krachao': "Bangkok's green lung",
  'Saphan Khwai': 'Local studios',
  'Phra Nakhon': 'Old town culture',
};

export function NeighborhoodsStep({
  selectedAreas,
  onToggleArea,
  onToggleAllAreas,
  onFinish,
}: NeighborhoodsStepProps) {
  const allSelected =
    FAVORITE_NEIGHBORHOODS.length > 0 &&
    FAVORITE_NEIGHBORHOODS.every((area) => selectedAreas.includes(area));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-3">
        <h1 className="gs-title text-[36px] leading-[1.03] text-foreground">
          Where in Bangkok do you hang out?
        </h1>
        <p className="mt-2 text-[14.5px] leading-relaxed text-muted-foreground">
          We&apos;ll boost workshops in your favorite areas.
        </p>

        <div className="mt-5 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={allSelected}
            onClick={onToggleAllAreas}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-bold transition active:scale-95 ${
              allSelected
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                : 'border-border bg-white text-foreground hover:border-[var(--ink)]/40'
            }`}
          >
            {allSelected ? (
              <Check
                size={14}
                strokeWidth={2.8}
                className="text-[var(--brand)]"
                aria-hidden="true"
              />
            ) : (
              <Compass
                size={14}
                strokeWidth={2.2}
                className="text-success"
                aria-hidden="true"
              />
            )}
            <span>Anywhere in Bangkok</span>
          </button>

          {selectedAreas.length > 0 && (
            <span className="text-[12px] font-semibold text-muted-foreground">
              {allSelected ? 'All 8 areas' : `${selectedAreas.length} picked`}
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {FAVORITE_NEIGHBORHOODS.map((area) => {
            const selected = selectedAreas.includes(area);
            return (
              <button
                key={area}
                type="button"
                aria-pressed={selected}
                onClick={() => onToggleArea(area)}
                className={`flex cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all duration-150 active:scale-[0.97] ${
                  selected
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)] shadow-sm'
                    : 'border-border bg-white text-foreground shadow-2xs hover:border-[var(--ink)]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <MapPin
                    size={15}
                    strokeWidth={2.2}
                    aria-hidden="true"
                    className={
                      selected ? 'text-[var(--brand)]' : 'text-foreground/75'
                    }
                  />
                  <span
                    aria-hidden="true"
                    className={`flex h-4.5 w-4.5 items-center justify-center rounded-full transition-all ${
                      selected
                        ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                        : 'border border-border bg-white'
                    }`}
                  >
                    {selected && <Check size={11} strokeWidth={3} />}
                  </span>
                </div>

                <div className="mt-3">
                  <p className="text-[14.5px] font-bold leading-tight">
                    {area}
                  </p>
                  <p
                    className={`mt-1 text-[11.5px] leading-snug ${
                      selected ? 'text-white/70' : 'text-muted-foreground'
                    }`}
                  >
                    {NEIGHBORHOOD_VIBE_HINTS[area] ?? 'Bangkok neighborhood'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="shrink-0 border-t border-border/60 bg-background/95 px-6 pb-7 pt-4 backdrop-blur-sm">
        <button
          type="button"
          onClick={onFinish}
          className="gs-btn w-full bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_6px_20px_-6px_rgba(62,240,72,0.55)] hover:opacity-95"
        >
          <span>Finish Setup</span>
          <ArrowRight size={17} strokeWidth={2.4} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
