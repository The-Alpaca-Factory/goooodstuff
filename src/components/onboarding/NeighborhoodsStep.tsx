import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Compass, MapPin, Sparkles } from 'lucide-react';
import {
  FAVORITE_NEIGHBORHOODS,
  parseCustomCategories,
} from '../../utils/personalization';

export interface NeighborhoodsStepProps {
  selectedAreas: string[];
  otherSelected: boolean;
  customAreaText: string;
  onToggleArea: (area: string) => void;
  onToggleAllAreas: () => void;
  onToggleOther: () => void;
  onChangeCustomAreaText: (value: string) => void;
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
  otherSelected,
  customAreaText,
  onToggleArea,
  onToggleAllAreas,
  onToggleOther,
  onChangeCustomAreaText,
  onFinish,
}: NeighborhoodsStepProps) {
  const [customError, setCustomError] = useState<string | null>(null);
  const customInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusRef = useRef(false);

  useEffect(() => {
    if (otherSelected && shouldFocusRef.current) {
      shouldFocusRef.current = false;
      customInputRef.current?.focus();
    }
  }, [otherSelected]);

  const allSelected =
    FAVORITE_NEIGHBORHOODS.length > 0 &&
    FAVORITE_NEIGHBORHOODS.every((area) => selectedAreas.includes(area));

  const customCount = otherSelected
    ? parseCustomCategories(customAreaText).length
    : 0;
  const totalPicked = selectedAreas.length + customCount;
  const canFinish =
    totalPicked > 0 && (!otherSelected || customAreaText.trim().length > 0);

  const handleToggleOther = () => {
    if (!otherSelected) {
      shouldFocusRef.current = true;
    } else {
      setCustomError(null);
    }
    onToggleOther();
  };

  const handleFinishClick = () => {
    if (otherSelected && !customAreaText.trim()) {
      setCustomError(
        'Please enter your preferred Bangkok area, or tap Other again to deselect.',
      );
      customInputRef.current?.focus();
      return;
    }
    if (totalPicked === 0) return;
    setCustomError(null);
    onFinish();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          Where do you like to hang out?
        </h1>
        <p className="mt-2 text-[14px] leading-[1.4] text-muted-foreground">
          We&apos;ll boost workshops in your favorite areas
        </p>

        <div className="mt-6 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={allSelected}
            onClick={onToggleAllAreas}
            className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-4 text-[12px] font-bold transition active:scale-95 ${
              allSelected
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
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
                size={15}
                strokeWidth={2.2}
                className="text-success"
                aria-hidden="true"
              />
            )}
            <span>Anywhere in Bangkok</span>
          </button>

          {totalPicked > 0 && (
            <span className="text-[11px] font-medium text-muted-foreground">
              {allSelected && customCount === 0
                ? 'All 8 areas'
                : `${totalPicked} picked`}
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {FAVORITE_NEIGHBORHOODS.map((area) => {
            const selected = selectedAreas.includes(area);
            return (
              <button
                key={area}
                type="button"
                aria-pressed={selected}
                onClick={() => onToggleArea(area)}
                className={`flex min-h-[98px] cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all duration-150 active:scale-[0.97] ${
                  selected
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                    : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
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
                        : 'border border-border bg-card'
                    }`}
                  >
                    {selected && <Check size={11} strokeWidth={3} />}
                  </span>
                </div>

                <div className="mt-2">
                  <p className="text-[13px] font-bold leading-[1.4]">{area}</p>
                  <p
                    className={`text-[10.5px] leading-[1.4] ${
                      selected ? 'text-white/70' : 'text-muted-foreground'
                    }`}
                  >
                    {NEIGHBORHOOD_VIBE_HINTS[area] ?? 'Bangkok neighborhood'}
                  </p>
                </div>
              </button>
            );
          })}

          <button
            type="button"
            aria-pressed={otherSelected}
            onClick={handleToggleOther}
            className={`group col-span-2 flex min-h-[66px] cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all duration-150 active:scale-[0.985] ${
              otherSelected
                ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                  otherSelected
                    ? 'bg-white/12 text-[var(--brand)]'
                    : 'border border-border bg-card text-foreground'
                }`}
              >
                <Sparkles size={18} strokeWidth={2} aria-hidden="true" />
              </div>

              <div>
                <p className="text-[13px] font-bold leading-[1.4]">Other</p>
                <p
                  className={`text-[11px] leading-[1.4] ${
                    otherSelected ? 'text-white/70' : 'text-muted-foreground'
                  }`}
                >
                  Something else you&apos;d love to try
                </p>
              </div>
            </div>

            <span
              aria-hidden="true"
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-all ${
                otherSelected
                  ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                  : 'border border-border bg-card'
              }`}
            >
              {otherSelected && <Check size={12} strokeWidth={3} />}
            </span>
          </button>
        </div>

        {otherSelected && (
          <div className="mt-3">
            <label
              htmlFor="guest-onboarding-custom-area"
              className="mb-1.5 block text-[13px] font-bold text-foreground"
            >
              Preferred neighborhood <span className="text-destructive">*</span>
            </label>
            <input
              ref={customInputRef}
              id="guest-onboarding-custom-area"
              type="text"
              value={customAreaText}
              onChange={(e) => {
                const next = e.target.value;
                onChangeCustomAreaText(next);
                if (customError && next.trim()) setCustomError(null);
              }}
              placeholder="e.g. Ekkamai, Silom, Charoen Krung"
              aria-invalid={Boolean(customError)}
              aria-describedby={
                customError ? 'guest-onboarding-custom-area-error' : undefined
              }
              className={`h-14 w-full rounded-2xl border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                customError
                  ? 'border-destructive focus:border-destructive'
                  : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
              }`}
            />
            {customError && (
              <p
                id="guest-onboarding-custom-area-error"
                role="alert"
                className="mt-1.5 text-[12.5px] font-medium text-destructive"
              >
                {customError}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
        <button
          type="button"
          disabled={!canFinish}
          onClick={handleFinishClick}
          className={`gs-btn w-full ${
            canFinish
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          <span>FINISH SETUP</span>
          <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
