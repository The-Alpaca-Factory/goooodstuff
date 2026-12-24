import { useState, type ReactNode } from 'react';
import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuthSession } from '../store/auth';

export function ConnectionFailed({
  onRetry,
  children,
}: {
  // The read that failed on this screen, run along with the connection
  onRetry?: () => unknown;
  children?: ReactNode;
}) {
  const { t } = useTranslation('common');
  const { retryConnection } = useAuthSession();
  const [retrying, setRetrying] = useState(false);

  const handleRetry = async () => {
    setRetrying(true);
    await Promise.all([retryConnection(), onRetry?.()]);
    setRetrying(false);
  };

  return (
    <div
      data-testid="connection-failed"
      className="flex flex-1 flex-col items-center justify-center px-8 py-12 text-center"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-secondary text-foreground">
        <WifiOff size={22} aria-hidden="true" />
      </div>
      <h2 className="gs-title mt-4 text-2xl text-foreground">
        {t('connectionFailed.title')}
      </h2>
      <p className="mt-1 max-w-[260px] text-[13px] leading-relaxed text-muted-foreground">
        {t('connectionFailed.body')}
      </p>
      <button
        type="button"
        disabled={retrying}
        onClick={() => void handleRetry()}
        className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-ink px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-ink-foreground transition hover:opacity-90 active:scale-95 disabled:opacity-50"
      >
        {retrying ? (
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw size={13} aria-hidden="true" />
        )}
        {t('tryAgain')}
      </button>
      {children}
    </div>
  );
}
