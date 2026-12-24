import type { BookingAttempt, DbBookingRow } from '../services/bookingsService';
import type {
  BookingResult,
  CreatePaidBookingOutcome,
} from '../services/bookingActions';
import { isNetworkErrorMessage } from '../lib/connectivity';
import { selectedOptionsKey } from './bookingOptions';

export type BookingAttemptKey = Omit<BookingAttempt, 'startedAt'>;

export const LOST_CONNECTION_MESSAGE =
  'We lost the connection, so we could not confirm your booking. Tap the button again. We check first, so you will not book twice.';

export interface AttemptState {
  current: BookingAttempt | null;
}

export type AttemptOutcome<R> =
  | { kind: 'existing'; booking: DbBookingRow }
  | { kind: 'check_failed'; error: string }
  | { kind: 'created'; result: R; lostConnection: boolean };

interface AttemptDeps {
  findExisting: (
    userId: string,
    attempt: BookingAttempt,
  ) => Promise<BookingResult>;
  networkFailureCount: () => number;
  now?: () => Date;
}

function sameKey(a: BookingAttemptKey, b: BookingAttemptKey): boolean {
  return (
    a.sessionId === b.sessionId &&
    a.adults === b.adults &&
    a.youths === b.youths &&
    a.paymentMethod === b.paymentMethod &&
    selectedOptionsKey(a.selectedOptions) ===
      selectedOptionsKey(b.selectedOptions)
  );
}

// An attempt that lost its answer is kept in state. The next try looks for the Booking first, so it never books twice.
export async function runBookingAttempt<
  R extends { booking: DbBookingRow | null; error: string | null },
>(
  state: AttemptState,
  key: BookingAttemptKey,
  userId: string,
  create: () => Promise<R>,
  deps: AttemptDeps,
): Promise<AttemptOutcome<R>> {
  const pending =
    state.current && sameKey(state.current, key) ? state.current : null;
  if (pending) {
    const found = await deps.findExisting(userId, pending);
    if (found.booking) {
      state.current = null;
      return { kind: 'existing', booking: found.booking };
    }
    if (found.error) return { kind: 'check_failed', error: found.error };
  }
  state.current = pending ?? {
    ...key,
    startedAt: (deps.now?.() ?? new Date()).toISOString(),
  };
  const before = deps.networkFailureCount();
  const result = await create();
  // This attempt's own error must be a network one: another request failing meanwhile must not rename "sold out"
  const lostConnection =
    deps.networkFailureCount() > before && isNetworkErrorMessage(result.error);
  const done = Boolean(result.booking) && !result.error;
  // A server error is a final answer, so only a lost connection keeps the attempt
  if (done || !lostConnection) state.current = null;
  return { kind: 'created', result, lostConnection: lostConnection && !done };
}

// A Booking found after a lost answer never had its Slip Check requested, so ask for it now.
export async function recoverPaidBooking(
  booking: DbBookingRow,
  requestSlipCheck: (bookingId: string) => Promise<boolean>,
): Promise<CreatePaidBookingOutcome> {
  return {
    booking,
    error: null,
    failedAt: null,
    slipCheckQueued: await requestSlipCheck(booking.id),
  };
}
