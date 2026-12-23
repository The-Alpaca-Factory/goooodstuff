import { WifiOff } from 'lucide-react';
import { useHostTranslation } from '../../i18n/useHostTranslation';

// OfflineReason builds an English sentence around its action, so host screens translate the whole line.
export function HostOfflineReason({
  action,
  className = 'mt-2',
}: {
  action: 'save' | 'guests' | 'session';
  className?: string;
}) {
  const { t } = useHostTranslation();
  return (
    <p
      data-testid="offline-reason"
      className={`${className} flex items-center justify-center gap-1.5 text-center text-[11px] font-semibold text-muted-foreground`}
    >
      <WifiOff size={12} className="shrink-0" aria-hidden="true" />
      <span>{t(`offline.${action}`)}</span>
    </p>
  );
}
