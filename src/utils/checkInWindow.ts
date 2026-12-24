// host_check_in_booking holds the same rule
const CHECK_IN_LEAD_MS = 12 * 60 * 60 * 1000;

// When Check-in opens, or null once it is open
export function checkInOpensAt(
  startsAt: string,
  now: number = Date.now(),
): string | null {
  const opens = Date.parse(startsAt) - CHECK_IN_LEAD_MS;
  return opens > now ? new Date(opens).toISOString() : null;
}
