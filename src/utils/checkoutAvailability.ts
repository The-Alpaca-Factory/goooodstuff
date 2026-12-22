import type { Session } from '../types';

export const CHECK_BEFORE_PAY_MS = 2000;

export type UnavailableReason =
  | 'gone'
  | 'started'
  | 'cancelled'
  | 'full'
  | 'short'
  | 'order';

// The one answer to "can this order be booked", for what is on screen and for a fresh read
export function findUnavailableReason({
  session,
  seats,
  orderProblem,
  now = new Date(),
}: {
  session: Pick<Session, 'status' | 'startsAt' | 'remainingSeats'> | null;
  seats: number;
  orderProblem: string | null;
  now?: Date;
}): UnavailableReason | null {
  if (!session) return 'gone';
  // Before the status: a started Session also drops out of the Listing and then looks cancelled
  if (Date.parse(session.startsAt) <= now.getTime()) return 'started';
  if (session.status === 'cancelled') return 'cancelled';
  if (session.status === 'full' || session.remainingSeats <= 0) return 'full';
  if (session.remainingSeats < seats) return 'short';
  return orderProblem ? 'order' : null;
}

// The reasons create_paid_booking gives for refusing an order
export function refusalReason(error: string | null): UnavailableReason | null {
  if (!error) return null;
  if (error.includes('sold out or no longer open')) return 'full';
  if (error.includes('already started')) return 'started';
  if (error.includes('Not enough seats left')) return 'short';
  if (
    /does not allow youth|Invalid pricing option|package pricing/.test(error)
  ) {
    return 'order';
  }
  return null;
}

// Null when the answer takes longer than the limit or fails
export function resolveWithin<T>(
  answer: Promise<T>,
  ms: number,
): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    answer.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}
