import { WifiOff } from 'lucide-react';
import { useAdminTranslation } from '../../i18n/useAdminTranslation';

// OfflineReason builds an English sentence around its action, so this screen says it whole.
export function AdminOfflineReason() {
  const { t } = useAdminTranslation();

  return (
    <p
      data-testid="offline-reason"
      className="mb-2 flex items-center justify-center gap-1.5 text-center text-[11px] font-semibold text-muted-foreground"
    >
      <WifiOff size={12} className="shrink-0" aria-hidden="true" />
      <span>{t('card.offline')}</span>
    </p>
  );
}
