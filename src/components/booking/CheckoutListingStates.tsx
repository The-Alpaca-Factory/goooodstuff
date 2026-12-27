import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  createListingNavState,
  getListingOrigin,
} from '../../../shared/utils/navigation';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { useListingTranslation } from '../../i18n/useListingTranslation';

export function CheckoutListingNotFound({
  children,
}: {
  children?: ReactNode;
}) {
  const { t } = useBookingTranslation();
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
  const { state, search } = useLocation();
  const origin = getListingOrigin(state, search);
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
        state={createListingNavState(origin)}
        className="mt-4 text-sm font-bold text-foreground underline"
      >
        {t('ownBar.back')}
      </Link>
    </div>
  );
}
