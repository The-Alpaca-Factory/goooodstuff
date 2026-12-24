import { Link } from 'react-router-dom';
import { ConnectionFailed } from '../ConnectionFailed';
import { OfflineScreen } from '../OfflineScreen';
import { useOnline } from '../../hooks/useConnectivity';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

export function ListingReadFailed({ onRetry }: { onRetry: () => unknown }) {
  const online = useOnline();
  const { t } = useBookingTranslation();
  if (!online) {
    return <OfflineScreen onRetry={() => void onRetry()} what="this listing" />;
  }
  return (
    <ConnectionFailed onRetry={onRetry}>
      <Link
        to="/discover"
        className="mt-4 text-sm font-bold text-foreground underline"
      >
        {t('common.backToDiscover')}
      </Link>
    </ConnectionFailed>
  );
}
