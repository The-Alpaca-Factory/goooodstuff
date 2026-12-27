import type { Listing, Session } from '../../shared/types';

export interface SelectedPackageOption {
  id: string;
  quantity: number;
}

export interface BookingTotalInput {
  listing: Pick<
    Listing,
    'price' | 'youthPrice' | 'youthAllowed' | 'pricingOptions'
  >;
  session: Pick<Session, 'status' | 'startsAt' | 'remainingSeats'> | null;
  adults: number;
  youths: number;
  /** When set and not empty, the Package Options replace the Adult and Youth Seats */
  selectedOptions?: SelectedPackageOption[];
  now?: Date;
}

export interface BookingTotal {
  total: number;
  seats: number;
  isFreeListing: boolean;
  /** Seats the paid booking RPC would refuse: Youth Seats on a Listing that does not allow youth */
  youthNotAllowed: boolean;
  /** Session is Open, has not started and has enough Seats left */
  seatsFit: boolean;
}

/** Seat limit with no Session and no Listing max group size */
export const SEATS_WITHOUT_SESSION = 8;

/**
 * The most Seats one Booking can take: the Seats left in its Session.
 * With no Session, the Listing's max group size is the best estimate (default Capacity).
 */
export function maxSeats(
  session: Pick<Session, 'remainingSeats'> | null,
  listing?: Pick<Listing, 'maxGroupSize'> | null,
): number {
  if (session) return Math.max(0, session.remainingSeats);
  return listing?.maxGroupSize ?? SEATS_WITHOUT_SESSION;
}

/** Fits Adult and Youth Seats into the limit; null limit (Listing not loaded yet) or no change returns null */
export function clampGuestsToSeats(
  adults: number,
  youths: number,
  maxGuests: number | null,
): { adults: number; youths: number } | null {
  if (maxGuests === null || maxGuests < 1 || adults + youths <= maxGuests) {
    return null;
  }
  const nextYouths = Math.min(youths, Math.max(0, maxGuests - 1));
  return { adults: Math.max(1, maxGuests - nextYouths), youths: nextYouths };
}

export function isFreeListing(
  listing: Pick<Listing, 'price' | 'pricingOptions'>,
): boolean {
  return (
    listing.price <= 0 &&
    !(listing.pricingOptions ?? []).some((option) => option.price > 0)
  );
}

/** Mirrors create_paid_booking: the server is the source of truth for what a Guest pays */
export function computeBookingTotal(input: BookingTotalInput): BookingTotal {
  const { listing, session, now = new Date() } = input;
  const free = isFreeListing(listing);
  const selected = (input.selectedOptions ?? []).filter(
    (item) => item.quantity > 0,
  );

  let total = 0;
  let seats: number;
  let youthNotAllowed = false;

  if (selected.length > 0) {
    seats = 0;
    for (const item of selected) {
      const option = (listing.pricingOptions ?? []).find(
        (candidate) => candidate.id === item.id,
      );
      if (!option) continue;
      total += Math.round(option.price) * item.quantity;
      seats += option.seatsPerUnit * item.quantity;
    }
  } else {
    const adults = Math.max(0, input.adults);
    const youths = Math.max(0, input.youths);
    seats = adults + youths;
    youthNotAllowed = youths > 0 && !listing.youthAllowed;
    if (!free) {
      const youthPrice = listing.youthAllowed ? listing.youthPrice : 0;
      total = adults * listing.price + youths * youthPrice;
    }
  }

  const seatsFit =
    session === null ||
    (session.status === 'open' &&
      new Date(session.startsAt).getTime() > now.getTime() &&
      session.remainingSeats >= seats);

  return { total, seats, isFreeListing: free, youthNotAllowed, seatsFit };
}
