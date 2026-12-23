import { AlertCircle, RefreshCw } from 'lucide-react';
import { useHostGuestsTranslation } from '../../i18n/useHostGuestsTranslation';

interface GuestsLoadErrorBannerProps {
  message: string;
  onRetry: () => void;
}

export function GuestsLoadErrorBanner({
  message,
  onRetry,
}: GuestsLoadErrorBannerProps) {
  const { t } = useHostGuestsTranslation();
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-[12px] font-semibold text-destructive"
    >
      <div className="flex items-start gap-2">
        <AlertCircle size={15} className="mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-[11px] font-bold text-destructive hover:bg-destructive/15"
      >
        <RefreshCw size={11} />
        {t('host:retry')}
      </button>
    </div>
  );
}
