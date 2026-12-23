import type { Language } from '../i18n/language';
import { formatDatesTba, formatSeatsLeft, formatSessionBadge } from './format';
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

// 0 means sold out; null means the Listing has no seat count
export function getRemainingSeats(
  listing: Listing,
  selectedDate: string | null,
): number | null {
  if (listing.sessions && listing.sessions.length > 0) {
    const matchingSessions = selectedDate
      ? listing.sessions.filter((s) => s.dateIso === selectedDate)
      : listing.sessions;
    const target =
      matchingSessions.find(
        (s) => s.status === 'open' && s.remainingSeats > 0,
      ) ?? matchingSessions[0];
    if (!target) return null;
    return target.status === 'full' ? 0 : Math.max(0, target.remainingSeats);
  }
  return typeof listing.remainingSeats === 'number'
    ? Math.max(0, listing.remainingSeats)
    : null;
}

export function getRemainingSeatsLabel(
  listing: Listing,
  selectedDate: string | null,
  language: Language = 'en',
): string | null {
  const seats = getRemainingSeats(listing, selectedDate);
  return seats === null ? null : formatSeatsLeft(seats, language);
}
