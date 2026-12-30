import { Loader2 } from 'lucide-react';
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
  hideStepper?: boolean;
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
  hideStepper = false,
  saveStatus = 'draft',
  isSaving = false,
  isUploading = false,
  onSaveAndExit,
}: WizardHeaderProps) {
  const { t } = useHostListingTranslation();
  const offline = !useOnline();
  const progress = getPhaseProgress(activeStep, includeHostProfile);
  const currentPhase = getPhaseForStep(activeStep);
  const exitDisabled = isSaving || isUploading || offline;

  const isPositiveStatus = saveStatus === 'saved' || saveStatus === 'published';

  return (
    <header className="flex shrink-0 flex-col gap-3 bg-background px-6 py-[14px]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="truncate text-[15px] font-bold leading-normal text-foreground">
            {isEditMode
              ? t('wizard.header.editTitle')
              : t('wizard.header.createTitle')}
          </h1>

          <span
            role="status"
            aria-live="polite"
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold leading-4 tracking-[0.1px] whitespace-nowrap ${
              isPositiveStatus
                ? 'bg-emerald-50 text-success-foreground'
                : 'bg-secondary text-muted-foreground'
            }`}
          >
            {saveStatus === 'saving' && (
              <>
                <Loader2
                  size={12}
                  className="animate-spin"
                  aria-hidden="true"
                />
                <span>{t('wizard.header.statusSaving')}</span>
              </>
            )}
            {saveStatus === 'saved' && (
              <span>{t('wizard.header.statusSaved')}</span>
            )}
            {saveStatus === 'published' && (
              <span>{t('wizard.header.statusPublished')}</span>
            )}
            {saveStatus === 'draft' && (
              <span>{t('wizard.header.statusDraft')}</span>
            )}
          </span>
        </div>

        <button
          type="button"
          onClick={onSaveAndExit}
          disabled={exitDisabled}
          className="shrink-0 cursor-pointer rounded-full px-1 py-1 text-[12px] font-bold uppercase tracking-[0.08em] text-ink transition hover:opacity-75 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45"
        >
          {t('wizard.header.saveAndExit')}
        </button>
      </div>

      {!hideStepper && (
        <nav
          aria-label={t('wizard.header.progressLabel')}
          className="flex w-full items-start gap-[6px]"
        >
          {WIZARD_PHASES.map((phase) => {
            const fill = Math.max(0, Math.min(1, progress[phase.id]));
            const isActive = currentPhase.id === phase.id;
            const isComplete = !isActive && fill >= 1;
            return (
              <div
                key={phase.id}
                aria-current={isActive ? 'step' : undefined}
                className="flex min-w-0 flex-1 flex-col gap-[5px]"
              >
                <div className="h-[4px] w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full rounded-full bg-brand transition-[width] duration-300"
                    style={{ width: `${Math.round(fill * 100)}%` }}
                  />
                </div>
                <span
                  className={`truncate text-[12px] leading-normal ${
                    isActive
                      ? 'font-bold text-foreground'
                      : isComplete
                        ? 'font-medium text-foreground'
                        : 'font-medium text-muted-foreground'
                  }`}
                >
                  {t(phase.labelKey)}
                </span>
              </div>
            );
          })}
        </nav>
      )}
    </header>
  );
}
