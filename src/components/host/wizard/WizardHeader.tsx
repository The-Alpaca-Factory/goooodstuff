import { Check, ChevronLeft, Loader2 } from 'lucide-react';
import { useOnline } from '../../../hooks/useConnectivity';
import { useHostListingTranslation } from '../../../i18n/useHostListingTranslation';
import {
  WIZARD_PHASES,
  getPhaseForStep,
  getPhaseProgress,
  type WizardStepId,
} from './wizardSteps';

export type WizardSaveStatus = 'draft' | 'saving' | 'saved' | 'published';

export interface WizardHeaderProps {
  isEditMode: boolean;
  activeStep: WizardStepId;
  includeHostProfile: boolean;
  saveStatus?: WizardSaveStatus;
  isSaving?: boolean;
  isUploading?: boolean;
  onBack: () => void;
  onSaveAndExit: () => void;
}

export function WizardHeader({
  isEditMode,
  activeStep,
  includeHostProfile,
  saveStatus = 'draft',
  isSaving = false,
  isUploading = false,
  onBack,
  onSaveAndExit,
}: WizardHeaderProps) {
  const { t } = useHostListingTranslation();
  const offline = !useOnline();
  const progress = getPhaseProgress(activeStep, includeHostProfile);
  const currentPhase = getPhaseForStep(activeStep);
  const exitDisabled = isSaving || isUploading || offline;

  const phaseLabel =
    activeStep === 'preview'
      ? t('wizard.header.reviewPhase')
      : t(currentPhase.labelKey);

  return (
    <header className="shrink-0 bg-background px-6 pt-2 pb-1">
      <div className="flex h-12 items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={isSaving}
          aria-label={t('wizard.header.back')}
          className="-ml-1.5 inline-flex min-w-0 items-center gap-1 rounded-full py-1.5 pr-2 pl-1 text-left text-[13px] font-bold text-foreground transition hover:bg-secondary active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
        >
          <ChevronLeft size={18} className="shrink-0" aria-hidden="true" />
          <span className="truncate">
            {isEditMode
              ? t('wizard.header.editTitle')
              : t('wizard.header.createTitle')}
          </span>
        </button>

        <button
          type="button"
          onClick={onSaveAndExit}
          disabled={exitDisabled}
          className="shrink-0 rounded-full px-2 py-1.5 text-[12px] font-bold text-muted-foreground transition hover:bg-secondary hover:text-foreground active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
        >
          {t('wizard.header.saveAndExit')}
        </button>
      </div>

      <nav
        aria-label={t('wizard.header.progressLabel')}
        className="mt-1 flex items-center gap-1.5"
      >
        {WIZARD_PHASES.map((phase) => {
          const fill = Math.max(0, Math.min(1, progress[phase.id]));
          const isActive = currentPhase.id === phase.id;
          const isComplete = !isActive && fill >= 1;
          return (
            <div
              key={phase.id}
              aria-current={isActive ? 'step' : undefined}
              className="flex min-w-0 flex-1 flex-col gap-1"
            >
              <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-brand transition-[width] duration-300"
                  style={{ width: `${Math.round(fill * 100)}%` }}
                />
              </div>
              <span
                className={`text-[12px] font-bold leading-none ${
                  isActive
                    ? 'text-success-foreground'
                    : isComplete
                      ? 'text-foreground'
                      : 'text-muted-foreground'
                }`}
              >
                {phase.segment}
              </span>
            </div>
          );
        })}
      </nav>

      <div className="mt-1 flex min-h-8 items-center justify-between gap-2 text-[12px]">
        <p className="min-w-0 flex-1 truncate text-muted-foreground">
          {phaseLabel}
        </p>
        <p
          role="status"
          aria-live="polite"
          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap ${
            saveStatus === 'saved' || saveStatus === 'published'
              ? 'font-medium text-success-foreground'
              : 'text-muted-foreground'
          }`}
        >
          {saveStatus === 'saving' && (
            <>
              <Loader2 size={12} className="animate-spin" aria-hidden="true" />
              <span>{t('wizard.header.statusSaving')}</span>
            </>
          )}
          {saveStatus === 'saved' && (
            <>
              <Check size={12} aria-hidden="true" />
              <span>{t('wizard.header.statusSaved')}</span>
            </>
          )}
          {saveStatus === 'published' && (
            <span>{t('wizard.header.statusPublished')}</span>
          )}
          {saveStatus === 'draft' && (
            <span>{t('wizard.header.statusDraft')}</span>
          )}
        </p>
      </div>
    </header>
  );
}
