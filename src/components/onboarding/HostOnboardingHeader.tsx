import { ArrowLeft, Store } from 'lucide-react';

interface HostOnboardingHeaderProps {
  step: number;
  totalSteps: number;
  showSkip: boolean;
  onBack: () => void;
  onSkip: () => void;
}

export function HostOnboardingHeader({
  step,
  totalSteps,
  showSkip,
  onBack,
  onSkip,
}: HostOnboardingHeaderProps) {
  const safeTotal = Math.max(1, totalSteps);
  const progressPercent = Math.round((step / safeTotal) * 100);

  return (
    <header className="shrink-0 px-5 pb-3 pt-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label={step === 1 ? 'Back to role chooser' : 'Previous step'}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/85 text-foreground transition hover:bg-secondary active:scale-95"
        >
          <ArrowLeft size={19} strokeWidth={2.2} aria-hidden="true" />
        </button>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-[12px] font-bold tracking-wide text-foreground">
          <Store
            size={13}
            strokeWidth={2.3}
            className="text-success"
            aria-hidden="true"
          />
          <span>
            Host · Step {step} of {safeTotal}
          </span>
        </span>

        {showSkip ? (
          <button
            type="button"
            onClick={onSkip}
            className="flex h-10 items-center justify-center rounded-full px-3 text-[13px] font-bold text-muted-foreground transition hover:bg-secondary hover:text-foreground active:scale-95"
          >
            Skip
          </button>
        ) : (
          <div className="h-10 w-10 shrink-0" aria-hidden="true" />
        )}
      </div>

      <div
        role="progressbar"
        aria-label="Host sign up progress"
        aria-valuenow={step}
        aria-valuemin={1}
        aria-valuemax={safeTotal}
        className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
      >
        <div
          className="h-full rounded-full bg-[var(--brand)] transition-all duration-300 ease-out"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
    </header>
  );
}
