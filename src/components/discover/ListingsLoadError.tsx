import { RefreshCw } from 'lucide-react';
import { OfflineScreen } from '../OfflineScreen';
import { useOnline } from '../../hooks/useConnectivity';
import { useDiscoverTranslation } from '../../i18n/useDiscoverTranslation';
import { errorKey } from '../../utils/errorKey';

export function ListingsLoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const { t } = useDiscoverTranslation();
  if (!useOnline()) {
    return <OfflineScreen onRetry={onRetry} what="listings" />;
  }
  return (
    <div className="flex flex-col items-center justify-center rounded-3xl border border-border bg-secondary/50 px-6 py-12 text-center">
      <h3 className="gs-title text-2xl text-foreground">{t('loadFailed')}</h3>
      <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-muted-foreground">
        {t(`common:${errorKey(message)}`)}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--ink)] px-5 py-2.5 text-xs font-bold uppercase tracking-[0.08em] text-[var(--ink-foreground)] transition hover:opacity-90 active:scale-95"
      >
        <RefreshCw size={13} />
        <span>{t('common:retry')}</span>
      </button>
    </div>
  );
}
