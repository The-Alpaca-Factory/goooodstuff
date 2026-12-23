import { Link } from 'react-router-dom';
import type { ListingNavState } from '../../utils/navigation';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

interface FreeListingNoticeProps {
  reviewUrl: string;
  navState: ListingNavState;
}

export function FreeListingNotice({
  reviewUrl,
  navState,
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
      <Link
        to={reviewUrl}
        state={navState}
        className="gs-btn mt-3 w-full bg-brand px-4 text-brand-foreground"
      >
        {t('pay.freeCta')}
      </Link>
    </div>
  );
}
