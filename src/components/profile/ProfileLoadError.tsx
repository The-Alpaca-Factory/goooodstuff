import { useProfileTranslation } from '../../i18n/useProfileTranslation';
import { useState } from 'react';
import { OfflineScreen } from '../OfflineScreen';
import { useOnline } from '../../hooks/useConnectivity';

export function ProfileLoadError({
  onRetry,
}: {
  onRetry: () => Promise<void>;
}) {
  const { t } = useProfileTranslation();
  const [retrying, setRetrying] = useState(false);
  const online = useOnline();

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } catch {
      // The status already shows the failure
    } finally {
      setRetrying(false);
    }
  };

  if (!online) {
    return (
      <OfflineScreen onRetry={() => void handleRetry()} what="your profile" />
    );
  }

  return (
    <div
      role="alert"
      className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center"
    >
      <p className="text-sm font-medium text-foreground">{t('loadFailed')}</p>
      <button
        type="button"
        onClick={handleRetry}
        disabled={retrying}
        className="gs-btn px-8 bg-[var(--brand)] text-[var(--brand-foreground)] shadow-sm hover:opacity-95 disabled:opacity-60"
      >
        {t('common:retry')}
      </button>
    </div>
  );
}
