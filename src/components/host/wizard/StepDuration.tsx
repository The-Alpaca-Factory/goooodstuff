import { Minus, Plus } from 'lucide-react';
import { formatDuration } from '../../../../shared/utils/format';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import { useLanguage } from '../../../i18n/useLanguage';
import {
  DURATION_STEP_HOURS,
  MAX_DURATION_HOURS,
  MIN_DURATION_HOURS,
} from '../../../utils/listingForm';
import {
  clearListingErrors,
  fieldError,
  type ListingFormApi,
} from '../useListingForm';

const QUICK_DURATION_HOURS = [1, 1.5, 2, 3, 4] as const;

export interface StepDurationProps {
  form: ListingFormApi;
}

export function StepDuration({ form }: StepDurationProps) {
  const { t } = useHostListingTranslation();
  const language = useLanguage();

  return (
    <section className="space-y-6">
      <div className="rounded-xl bg-secondary px-3.5 py-3">
        <h2 className="gs-title text-[24px] text-foreground">
          {t('wizard.duration.title')}
        </h2>
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground">
          {t('wizard.duration.subtitle')}
        </p>
      </div>

      <form.Field name="durationHours">
        {(field) => {
          const hours = Number.isFinite(field.state.value)
            ? field.state.value
            : 2;
          const minutes = Math.round(hours * 60);
          const error = fieldError(field.state.meta.errors);

          const setHours = (next: number) => {
            const clamped = Math.min(
              MAX_DURATION_HOURS,
              Math.max(MIN_DURATION_HOURS, Math.round(next * 2) / 2),
            );
            field.setValue(clamped, { dontValidate: true });
            clearListingErrors(form, 'durationHours');
          };

          const canDecrease = hours > MIN_DURATION_HOURS;
          const canIncrease = hours < MAX_DURATION_HOURS;

          return (
            <div className="flex flex-col items-center gap-6 py-4">
              <div className="flex items-center justify-center gap-6">
                <button
                  type="button"
                  disabled={!canDecrease}
                  onClick={() => setHours(hours - DURATION_STEP_HOURS)}
                  aria-label={t('wizard.duration.decrease')}
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-muted-foreground/60 bg-card text-foreground transition hover:bg-secondary active:scale-95 disabled:pointer-events-none disabled:opacity-40"
                >
                  <Minus size={20} aria-hidden="true" />
                </button>

                <div className="min-w-[144px] text-center">
                  <p className="text-[34px] leading-tight font-bold tracking-tight text-foreground">
                    {minutes} {t('wizard.duration.minutesUnit')}
                  </p>
                  <p className="mt-0.5 text-[14px] font-medium text-muted-foreground">
                    {formatDuration(hours, language)}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={!canIncrease}
                  onClick={() => setHours(hours + DURATION_STEP_HOURS)}
                  aria-label={t('wizard.duration.increase')}
                  className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-muted-foreground/60 bg-card text-foreground transition hover:bg-secondary active:scale-95 disabled:pointer-events-none disabled:opacity-40"
                >
                  <Plus size={20} aria-hidden="true" />
                </button>
              </div>

              <div className="w-full space-y-2.5 text-center">
                <p className="text-[12px] font-semibold text-muted-foreground">
                  {t('wizard.duration.quickSelect')}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {QUICK_DURATION_HOURS.map((preset) => {
                    const isSelected = Math.abs(hours - preset) < 0.01;
                    const presetMinutes = Math.round(preset * 60);
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setHours(preset)}
                        className={`inline-flex h-11 cursor-pointer items-center justify-center rounded-full border px-4 text-[13px] font-semibold transition active:scale-[0.98] ${
                          isSelected
                            ? 'border-ink bg-ink text-ink-foreground'
                            : 'border-border bg-secondary text-foreground hover:bg-secondary/80'
                        }`}
                      >
                        {presetMinutes} {t('wizard.duration.minutesUnit')}
                      </button>
                    );
                  })}
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="text-center text-[12px] font-semibold text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          );
        }}
      </form.Field>
    </section>
  );
}
