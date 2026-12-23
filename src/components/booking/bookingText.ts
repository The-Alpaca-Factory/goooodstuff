import booking from '../../i18n/locales/en/booking';
import type { BookingT } from '../../i18n/useBookingTranslation';
import type { ListingCategory } from '../../types';
import { matchMessage } from '../../utils/matchMessage';

// The key comes from the message itself, so the type check cannot know its values
const matched = (t: BookingT) =>
  t as unknown as (key: string, values: Record<string, string>) => string;

// The rejection note the database writes itself; any other note is the Host's own
export const SLIP_REUSED = booking.ticket.slipReused;

// The message itself when it has a translation, else the fallback: raw database or network text is never shown
export function knownBookingError(
  message: string | null | undefined,
  fallback: string,
): string {
  return message && matchMessage(message, booking.error) ? message : fallback;
}

export function bookingErrorText(t: BookingT, message: string): string {
  const found = matchMessage(message, booking.error);
  if (!found) return t('error.general');
  const { detail } = found.values;
  const values =
    detail && detail in booking.dbStatus
      ? { detail: matched(t)(`dbStatus.${detail}`, {}) }
      : found.values;
  return matched(t)(`error.${found.key}`, values);
}

// Null for a reason with no translation: the panel heading already says the slip did not match
export function slipReasonText(t: BookingT, reason: string): string | null {
  const found = matchMessage(reason, booking.slipReason);
  return found ? matched(t)(`slipReason.${found.key}`, found.values) : null;
}

export function eligibilityText(t: BookingT, label: string): string {
  const found = matchMessage(label, booking.eligibility);
  return found ? t(`eligibility.${found.key}`) : label;
}

export function paymentText(t: BookingT, label: string): string {
  if (label === booking.payment.free) return t('payment.free');
  if (label === booking.payment.walkIn) return t('payment.walkIn');
  if (label === booking.payment.promptPay) return t('payment.promptPay');
  if (label.startsWith(booking.payment.card)) {
    return `${t('payment.card')}${label.slice(booking.payment.card.length)}`;
  }
  return label;
}

// Bookings and the offline copy hold the English label, such as "2 hrs"
export function durationText(t: BookingT, label: string): string {
  const found = /^([\d.]+) (hr|hrs|min)$/.exec(label);
  if (!found) return label;
  const [, value, unit] = found;
  if (unit === 'min') return t('duration.minutes', { value });
  return value === '1' ? t('duration.oneHour') : t('duration.hours', { value });
}

export function groupSizeText(t: BookingT, label: string): string {
  const max = /^Max (\d+)$/.exec(label)?.[1];
  return max ? t('date.groupMax', { max }) : label.toLowerCase();
}

export function categoryText(
  t: BookingT,
  listing: { category: ListingCategory; customCategoryLabel?: string },
): string {
  return (
    listing.customCategoryLabel?.trim() ||
    t(`common:category.${listing.category}`)
  );
}
