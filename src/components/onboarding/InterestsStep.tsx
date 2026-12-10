import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import { ALL_CATEGORIES } from '../../data/listings';
import { parseCustomCategories } from '../../utils/personalization';
import { CategoryIcon } from '../CategoryIcon';
import type { ListingCategory } from '../../types';

export interface InterestsStepProps {
  selectedInterests: ListingCategory[];
  otherSelected: boolean;
  customInterestText: string;
  onToggleInterest: (category: ListingCategory) => void;
  onToggleOther: () => void;
  onChangeCustomInterestText: (value: string) => void;
  onContinue: () => void;
}

const CATEGORY_VIBE_HINTS: Record<ListingCategory, string> = {
  Craft: 'Pottery & making',
  Food: 'Cooking & tastings',
  Culture: 'Heritage & walks',
  Wellness: 'Yoga & movement',
  Outdoor: 'Kayaks & nature',
  Social: 'Wine & meetups',
  Other: 'Something unique',
};

export function InterestsStep({
  selectedInterests,
  otherSelected,
  customInterestText,
  onToggleInterest,
  onToggleOther,
  onChangeCustomInterestText,
  onContinue,
}: InterestsStepProps) {
  const [customError, setCustomError] = useState<string | null>(null);
  const customInputRef = useRef<HTMLInputElement>(null);
  const shouldFocusRef = useRef(false);

  useEffect(() => {
    if (otherSelected && shouldFocusRef.current) {
      shouldFocusRef.current = false;
      customInputRef.current?.focus();
    }
  }, [otherSelected]);

  const customCount = otherSelected
    ? parseCustomCategories(customInterestText).length
    : 0;
  const hasSelection =
    selectedInterests.length > 0 || (otherSelected && customCount > 0);
  const canContinue =
    hasSelection && (!otherSelected || customInterestText.trim().length > 0);

  const handleToggleOther = () => {
    if (!otherSelected) {
      shouldFocusRef.current = true;
    } else {
      setCustomError(null);
    }
    onToggleOther();
  };

  const handleContinueClick = () => {
    if (otherSelected && !customInterestText.trim()) {
      setCustomError(
        'Please tell us what sparks your curiosity, or tap Other again to deselect.',
      );
      customInputRef.current?.focus();
      return;
    }
    if (!hasSelection) return;
    setCustomError(null);
    onContinue();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          What sparks your curiosity?
        </h1>
        <p className="mt-2 text-[14px] leading-[1.4] text-muted-foreground">
          Pick as many as you like — we&apos;ll tailor Discover for you.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-2.5">
          {ALL_CATEGORIES.map((category) => {
            const selected = selectedInterests.includes(category);
            return (
              <button
                key={category}
                type="button"
                aria-pressed={selected}
                onClick={() => onToggleInterest(category)}
                className={`group flex min-h-[112px] cursor-pointer flex-col justify-between rounded-2xl border p-3.5 text-left transition-all duration-150 active:scale-[0.97] ${
                  selected
                    ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--ink-foreground)]'
                    : 'border-border bg-card text-foreground hover:border-[var(--ink)]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
                      selected
                        ? 'bg-white/12 text-[var(--brand)]'
                        : 'border border-border bg-card text-foreground'
                    }`}
                  >
                    <CategoryIcon
                      category={category}
                      size={18}
                      strokeWidth={2}
                    />
                  </div>

                  <span
                    aria-hidden="true"
                    className={`flex h-5 w-5 items-center justify-center rounded-full transition-all ${
                      selected
                        ? 'bg-[var(--brand)] text-[var(--brand-foreground)]'
                        : 'border border-border bg-card'
                    }`}
                  >
                    {selected && <Check size={12} strokeWidth={3} />}
                  </span>
                </div>

                <div className="mt-1.5">
                  <p className="text-[13px] font-bold leading-[1.4]">
                    {category}
                  </p>
                  <p
                    className={`text-[11px] leading-[1.4] ${
                      selected ? 'text-white/70' : 'text-muted-foreground'
                    }`}
                  >
                    {CATEGORY_VIBE_HINTS[category]}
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
              htmlFor="guest-onboarding-custom-interest"
              className="mb-1.5 block text-[13px] font-bold text-foreground"
            >
              Custom workshop interest{' '}
              <span className="text-destructive">*</span>
            </label>
            <input
              ref={customInputRef}
              id="guest-onboarding-custom-interest"
              type="text"
              value={customInterestText}
              onChange={(e) => {
                const next = e.target.value;
                onChangeCustomInterestText(next);
                if (customError && next.trim()) setCustomError(null);
              }}
              placeholder="e.g. Perfume making, Film photography, Floral design"
              aria-invalid={Boolean(customError)}
              aria-describedby={
                customError
                  ? 'guest-onboarding-custom-interest-error'
                  : undefined
              }
              className={`h-14 w-full rounded-2xl border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:outline-none ${
                customError
                  ? 'border-destructive focus:border-destructive'
                  : 'border-border focus:border-2 focus:border-[var(--ink)]/60'
              }`}
            />
            {customError && (
              <p
                id="guest-onboarding-custom-interest-error"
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
          disabled={!canContinue}
          onClick={handleContinueClick}
          className={`gs-btn w-full ${
            canContinue
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          <span>CONTINUE</span>
          <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
