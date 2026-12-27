import { useLanguage } from '../../i18n/useLanguage';
import { Pencil } from 'lucide-react';
import {
  formatAdultUnit,
  formatDateShort,
  formatListingPriceLabel,
  getListingPriceSubtext,
} from '../../../shared/utils/format';
import type { Listing, Session } from '../../../shared/types';
import type { ListingNavState } from '../../../shared/utils/navigation';
import { CheckoutStepLink } from './CheckoutStepLink';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';
import { filledText } from './bookingText';
import { useNeighborhoodLabel } from '../../i18n/useLabels';

interface ReviewSummaryCardProps {
  listing: Listing;
  selectedDate: string;
  selectedTime: string;
  selectedSession: Session | null;
  isSessionSoldOut: boolean;
  isFreeListing: boolean;
  editUrl: string;
  getNavState: () => ListingNavState;
}

export function ReviewSummaryCard({
  listing,
  selectedDate,
  selectedTime,
  selectedSession,
  isSessionSoldOut,
  isFreeListing,
  editUrl,
  getNavState,
}: ReviewSummaryCardProps) {
  const language = useLanguage();
  const { t } = useBookingTranslation();
  const neighborhoodLabel = useNeighborhoodLabel();
  return (
    <section className="rounded-3xl border border-border bg-card p-4">
      <div className="flex items-center gap-3.5">
        <img
          src={listing.images[0]?.url}
          alt={listing.title}
          width={64}
          height={64}
          className="h-16 w-16 shrink-0 rounded-2xl object-cover"
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[16px] font-bold text-foreground">
            {listing.title}
          </h2>
          <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
            {filledText(t, 'hostName', listing.hostName)} ·{' '}
            {neighborhoodLabel(listing.meetingPoint)}
          </p>
          <p className="mt-1 text-[14px] font-bold text-foreground">
            {formatListingPriceLabel(listing, language)}{' '}
            {!isFreeListing && (
              <span className="text-xs font-medium text-muted-foreground">
                {listing.pricingOptions && listing.pricingOptions.length > 0
                  ? getListingPriceSubtext(listing, language)
                  : formatAdultUnit(language)}
              </span>
            )}
          </p>
        </div>
      </div>

      <div className="my-3.5 border-t border-border" />

      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[14px] font-bold text-foreground">
            {formatDateShort(selectedDate, language)} · {selectedTime}
          </p>
          {selectedSession && (
            <p
              className={`mt-0.5 text-[12px] font-semibold ${
                isSessionSoldOut ? 'text-destructive' : 'text-muted-foreground'
              }`}
            >
              {isSessionSoldOut
                ? t('common.soldOut')
                : t('common.seatsLeft', {
                    count: selectedSession.remainingSeats,
                  })}
            </p>
          )}
        </div>
        <CheckoutStepLink
          to={editUrl}
          getState={getNavState}
          replace
          className="inline-flex items-center gap-1.5 text-[13px] font-bold text-foreground underline underline-offset-4 transition hover:opacity-75"
        >
          <Pencil size={13} aria-hidden="true" />
          {t('review.edit')}
        </CheckoutStepLink>
      </div>
    </section>
  );
}
