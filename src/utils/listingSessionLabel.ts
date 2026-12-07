import { formatSessionBadge } from '../data/listings';
import type { Listing } from '../types';

export function getSessionLabelForDate(
  listing: Listing,
  selectedDate: string | null
): string {
  if (!selectedDate) return listing.nextSlotLabel;
  const times = listing.slots[selectedDate];
  if (!times || times.length === 0) return listing.nextSlotLabel;
  return formatSessionBadge(selectedDate, times[0]);
}
