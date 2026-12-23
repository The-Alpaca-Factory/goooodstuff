import type { FormEvent } from 'react';
import { ArrowRight } from 'lucide-react';
import { useAccountTranslation } from '../../i18n/useAccountTranslation';

export interface HostStudioNameStepProps {
  studioName: string;
  onChangeStudioName: (value: string) => void;
  onContinue: () => void;
}

export function HostStudioNameStep({
  studioName,
  onChangeStudioName,
  onContinue,
}: HostStudioNameStepProps) {
  const { t } = useAccountTranslation();
  const canContinue = studioName.trim().length > 0;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canContinue) return;
    onContinue();
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 overflow-y-auto px-6 pb-6 pt-4">
        <h1 className="gs-title text-[36px] leading-[1.05] text-foreground">
          {t('host.studioNameTitle')}
        </h1>

        <div className="mt-6">
          <label
            htmlFor="host-onboarding-studio-name"
            className="mb-2 block text-[14px] font-bold text-foreground"
          >
            {t('host.studioName')}
          </label>
          <input
            id="host-onboarding-studio-name"
            type="text"
            autoFocus
            value={studioName}
            onChange={(e) => onChangeStudioName(e.target.value)}
            placeholder={t('host.studioPlaceholder')}
            className="h-14 w-full rounded-2xl border border-border bg-card px-3.5 text-[14px] text-foreground placeholder:text-muted-foreground/80 transition focus:border-2 focus:border-[var(--ink)]/60 focus:outline-none"
          />
        </div>
      </div>

      <div className="shrink-0 border-t border-border/70 bg-background px-6 pb-10 pt-4">
        <button
          type="submit"
          disabled={!canContinue}
          className={`gs-btn w-full ${
            canContinue
              ? 'bg-[var(--brand)] text-[var(--brand-foreground)] shadow-[0_7px_14px_rgba(0,220,60,0.18)] hover:opacity-95'
              : 'bg-border text-muted-foreground opacity-100!'
          }`}
        >
          <span>{t('role.continue')}</span>
          <ArrowRight size={18} strokeWidth={2.3} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
