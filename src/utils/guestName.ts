export function guestDisplayName(
  booking: { guestName?: string | null },
  fallback = 'Guest',
): string {
  return booking.guestName?.trim() || fallback;
}
