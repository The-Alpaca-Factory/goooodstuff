import type { ListingNavState } from '../../../shared/utils/navigation';
import { CheckoutStepLink } from './CheckoutStepLink';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface FreeListingNoticeProps {
  reviewUrl: string;
  getNavState: () => ListingNavState;
}

export function FreeListingNotice({
  reviewUrl,
  getNavState,
}: FreeListingNoticeProps) {
  const { t } = useBookingTranslation();
  return (
    <div className="rounded-2xl border border-border bg-card p-4 text-center">
      <p className="text-[13px] font-bold text-foreground">
        {t('pay.freeTitle')}
      </p>
      <p className="mt-1 text-[12px] text-muted-foreground">
        {t('pay.freeBody')}
      </p>
      <CheckoutStepLink
        to={reviewUrl}
        getState={getNavState}
        className="gs-btn mt-3 w-full bg-brand px-4 text-brand-foreground"
      >
        {t('pay.freeCta')}
      </CheckoutStepLink>
    </div>
  );
}
