import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { OfflineScreen } from '../OfflineScreen';
import { useOnline } from '../../hooks/useConnectivity';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

export function CheckoutListingNotFound({
  children,
  onRetry,
}: {
  children?: ReactNode;
  onRetry?: () => void;
}) {
  const online = useOnline();
  const { t } = useBookingTranslation();
  if (!online && onRetry) {
    return <OfflineScreen onRetry={onRetry} what={t('offline.thisListing')} />;
  }
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
      <h1 className="gs-title text-3xl text-foreground">
        {t('listingMissing.title')}
      </h1>
      {children}
      <Link
        to="/discover"
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
      >
        {t('common.backToDiscover')}
      </Link>
    </div>
  );
}
