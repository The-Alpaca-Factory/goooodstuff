import type { LiveBooking } from '../services/bookingsService';

export const SLIP_POLL_INTERVAL_MS = 2500;
export const SLIP_POLL_TIMEOUT_MS = 45_000;

type PollableBooking = Pick<
  LiveBooking,
  'dbStatus' | 'slipCheck' | 'slipReplacedAt'
>;

// A passed check is followed by the confirm a moment later, so only a status change ends a pass
export function isSlipCheckSettled(booking: PollableBooking): boolean {
  if (booking.dbStatus !== 'pending_verification') return true;
  const { slipCheck, slipReplacedAt } = booking;
  return Boolean(
    slipCheck &&
    slipCheck.status !== 'passed' &&
    (!slipReplacedAt || slipCheck.checkedAt > slipReplacedAt),
  );
}

interface PollInput {
  checking: boolean;
  booking: PollableBooking | null | undefined;
}

// The timeout is not here: the Ticket turns `checking` off when it runs out
export function slipPollDelay({
  checking,
  booking,
}: PollInput): number | false {
  if (!checking || !booking) return false;
  if (isSlipCheckSettled(booking)) return false;
  return SLIP_POLL_INTERVAL_MS;
}
