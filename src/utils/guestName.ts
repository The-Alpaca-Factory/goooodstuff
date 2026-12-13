export function guestDisplayName(booking: {
  guestName?: string | null;
}): string {
  return booking.guestName?.trim() || 'Guest';
}
