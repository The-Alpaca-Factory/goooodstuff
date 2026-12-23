import type { Language } from '../i18n/language';
import { formatDatesTba, formatSessionBadge } from './format';
import type { Listing } from '../types';

export function getNextSlotLabel(
  listing: Pick<Listing, 'nextSlot'>,
  language: Language,
): string {
  const next = listing.nextSlot;
  return next
    ? formatSessionBadge(next.dateIso, next.time, language)
    : formatDatesTba(language);
}

export function getSessionLabelForDate(
  listing: Listing,
  selectedDate: string | null,
  language: Language,
): string {
  const times = selectedDate ? listing.slots[selectedDate] : undefined;
  if (!selectedDate || !times || times.length === 0) {
    return getNextSlotLabel(listing, language);
  }
  return formatSessionBadge(selectedDate, times[0], language);
}

export function getRemainingSeatsLabel(
  listing: Listing,
  selectedDate: string | null,
): string | null {
  if (listing.sessions && listing.sessions.length > 0) {
    const matchingSessions = selectedDate
      ? listing.sessions.filter((s) => s.dateIso === selectedDate)
      : listing.sessions;
    const target =
      matchingSessions.find(
        (s) => s.status === 'open' && s.remainingSeats > 0,
      ) ?? matchingSessions[0];
    if (!target) return null;
    if (target.status === 'full' || target.remainingSeats <= 0) {
      return 'Sold out';
    }
    return `${target.remainingSeats} ${
      target.remainingSeats === 1 ? 'seat' : 'seats'
    } left`;
  }
  if (typeof listing.remainingSeats === 'number') {
    if (listing.remainingSeats <= 0) return 'Sold out';
    return `${listing.remainingSeats} ${
      listing.remainingSeats === 1 ? 'seat' : 'seats'
    } left`;
  }
  return null;
}
