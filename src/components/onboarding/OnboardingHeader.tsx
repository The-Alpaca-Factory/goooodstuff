import { ArrowLeft } from 'lucide-react';
import { GooodStuffLogo } from '../Brand';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';

export interface OnboardingHeaderProps {
  onBack: () => void;
  backLabel: string;
  backDisabled?: boolean;
  progressPercent?: number;
  progressLabel?: string;
}

export function OnboardingHeader({
  onBack,
  backLabel,
  backDisabled,
  progressPercent,
  progressLabel,
}: OnboardingHeaderProps) {
  const { t } = useAccountTranslation();
  const hasProgress = typeof progressPercent === 'number';
  const clamped = hasProgress
    ? Math.max(0, Math.min(100, Math.round(progressPercent)))
    : 0;

  return (
    <header className="shrink-0 px-6 pb-3 pt-6">
      <div className="flex h-10 items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={backDisabled}
          aria-label={backLabel}
          className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-secondary text-foreground transition hover:bg-secondary/80 enabled:active:scale-95 disabled:cursor-wait disabled:opacity-60"
        >
          <ArrowLeft size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>

        <div className="flex h-11 items-center justify-center overflow-visible">
          <GooodStuffLogo
            color="brand"
            size="sm"
            className="origin-center scale-[0.68]"
          />
        </div>

        <div className="h-10 w-10 shrink-0" aria-hidden="true" />
      </div>

      {hasProgress && (
        <div
          role="progressbar"
          aria-label={progressLabel ?? t('header.progress')}
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-3.5 h-[5px] w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="h-full rounded-full bg-[var(--brand)] transition-all duration-300 ease-out"
            style={{ width: `${clamped}%` }}
          />
        </div>
      )}
    </header>
  );
}
