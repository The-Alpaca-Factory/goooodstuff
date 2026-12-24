import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { OfflineScreen } from '../OfflineScreen';
import { useOnline } from '../../hooks/useConnectivity';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { useListingTranslation } from '../../i18n/useListingTranslation';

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
    return <OfflineScreen onRetry={onRetry} what="this listing" />;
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

export function CheckoutOwnListing({ slug }: { slug: string }) {
  const { t } = useListingTranslation();
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-background px-8 text-center">
      <h1 className="gs-title text-3xl text-foreground">{t('ownBar.title')}</h1>
      <Link
        to={`/host/${slug}/edit`}
        className="gs-btn mt-6 w-full max-w-[260px] bg-brand px-6 text-brand-foreground"
      >
        {t('ownBar.manage')}
      </Link>
      <Link
        to={`/listings/${slug}`}
        replace
        className="mt-4 text-sm font-bold text-foreground underline"
      >
        {t('ownBar.back')}
      </Link>
    </div>
  );
}
