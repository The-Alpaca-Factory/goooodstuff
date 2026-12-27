import { type LiveBooking } from '../../services/bookingsService';
import { getBookingStatusDisplay } from '../../services/bookingDisplay';
import { BOOKING_TONE_STYLES } from './bookingToneStyles';
import type { Booking } from '../../../shared/types';
import { useBookingTranslation } from '../../i18n/useBookingTranslation';

export function BookingStatusPill({
  booking,
}: {
  booking: Booking | LiveBooking;
}) {
  const { t } = useBookingTranslation();
  const status = getBookingStatusDisplay(booking);
  const { className, Icon } = BOOKING_TONE_STYLES[status.tone];
  // The refunded pill has a slightly stronger tint than the other confirmed pills
  const toneClass =
    status.code === 'refunded'
      ? 'bg-success/15 text-success-foreground'
      : className;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${toneClass}`}
    >
      <Icon size={11} aria-hidden="true" />
      {t(`statusShort.${status.code}`)}
    </span>
  );
}
