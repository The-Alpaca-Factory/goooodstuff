import { ArrowLeft } from 'lucide-react';
import type { ListingStatus } from '../../../shared/types';
import type { WizardStep } from '../../utils/listingForm';
import { useHostListingTranslation } from '../../i18n/useHostListingTranslation';

interface ListingFormHeaderProps {
  isEditMode: boolean;
  listingStatus: ListingStatus | undefined;
  activeStep: WizardStep;
  stepErrors: Record<WizardStep, boolean>;
  onStepChange: (step: WizardStep) => void;
  onBack: () => void;
  isSaving: boolean;
}

const WIZARD_STEPS = [
  { step: 1, label: 'header.step1' },
  { step: 2, label: 'header.step2' },
  { step: 3, label: 'header.step3' },
] as const;

export function ListingFormHeader({
  isEditMode,
  listingStatus,
  activeStep,
  stepErrors,
  onStepChange,
  onBack,
  isSaving,
}: ListingFormHeaderProps) {
  const { t } = useHostListingTranslation();
  const isPublished = isEditMode && listingStatus === 'published';

  return (
    <header className="shrink-0 border-b border-border/70 bg-background px-5 pb-3 pt-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          disabled={isSaving}
          aria-label={t('header.back')}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-foreground transition hover:bg-secondary active:scale-95 disabled:opacity-40 disabled:hover:bg-card disabled:active:scale-100"
        >
          <ArrowLeft size={18} />
        </button>

        <h1 className="gs-title text-[26px] text-foreground">
          {isEditMode ? t('header.edit') : t('header.new')}
        </h1>

        <span
          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
            isPublished
              ? 'bg-brand/20 text-brand-foreground'
              : 'bg-secondary text-muted-foreground'
          }`}
        >
          {isPublished ? t('header.published') : t('header.draft')}
        </span>
      </div>

      <nav
        aria-label={t('header.steps')}
        className="mt-3 flex items-center gap-1.5"
      >
        {WIZARD_STEPS.map(({ step, label }) => {
          const active = activeStep === step;
          const hasError = stepErrors[step];
          return (
            <button
              key={step}
              type="button"
              onClick={() => onStepChange(step)}
              aria-current={active ? 'step' : undefined}
              className={`relative flex min-w-0 flex-auto items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-2 text-[10.5px] font-bold transition active:scale-[0.98] ${
                active
                  ? 'bg-[var(--ink)] text-[var(--ink-foreground)] shadow-xs'
                  : 'bg-secondary/70 text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              <span>
                {step}. {t(label)}
              </span>
              {hasError && (
                <span
                  aria-label={t('header.stepErrors', { step })}
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-destructive"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
