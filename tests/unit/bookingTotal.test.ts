import { describe, expect, it } from 'vitest';
import type { PricingOption, Session } from '../../shared/types';
import {
  clampGuestsToSeats,
  computeBookingTotal,
  maxSeats,
  SEATS_WITHOUT_SESSION,
  type BookingTotalInput,
} from '../../src/utils/bookingTotal';

const NOW = new Date('2026-08-01T00:00:00.000Z');

const session = (overrides: Partial<Session> = {}) => ({
  status: 'open' as const,
  startsAt: '2026-08-20T11:00:00.000Z',
  remainingSeats: 8,
  ...overrides,
});

const option = (id: string, price: number, seatsPerUnit: number) =>
  ({ id, name: id, price, seatsPerUnit }) satisfies PricingOption;

const paid = { price: 500, youthPrice: 300, youthAllowed: true };

function run(overrides: Partial<BookingTotalInput>) {
  return computeBookingTotal({
    listing: paid,
    session: session(),
    adults: 1,
    youths: 0,
    now: NOW,
    ...overrides,
  });
}

describe('computeBookingTotal', () => {
  it.each([
    ['adults only', { adults: 2 }, 1000],
    ['adults and youth', { adults: 2, youths: 1 }, 1300],
    ['youth only', { adults: 0, youths: 2 }, 600],
  ])('%s', (_name, input, total) => {
    const result = run(input);
    expect(result.total).toBe(total);
    expect(result.isFreeListing).toBe(false);
    expect(result.seatsFit).toBe(true);
  });

  it('is 0 but not free for 0 adults and 1 youth when the youth price is 0', () => {
    const result = run({
      listing: { price: 500, youthPrice: 0, youthAllowed: true },
      adults: 0,
      youths: 1,
    });
    expect(result).toMatchObject({ total: 0, isFreeListing: false });
  });

  it('prices Youth Seats at 0 and flags them when youth is not allowed', () => {
    const result = run({
      listing: { price: 500, youthPrice: 300, youthAllowed: false },
      adults: 1,
      youths: 2,
    });
    expect(result.total).toBe(500);
    expect(result.youthNotAllowed).toBe(true);
  });

  it('sums Package Options and counts their Seats', () => {
    const result = run({
      listing: {
        ...paid,
        pricingOptions: [option('pair', 800, 2), option('kit', 150, 1)],
      },
      selectedOptions: [
        { id: 'pair', quantity: 2 },
        { id: 'kit', quantity: 1 },
      ],
    });
    expect(result.total).toBe(1750);
    expect(result.seats).toBe(5);
  });

  it('makes a Free Listing 0 for every Seat, Youth Seats included', () => {
    const result = run({
      listing: { price: 0, youthPrice: 300, youthAllowed: true },
      adults: 1,
      youths: 2,
    });
    expect(result).toMatchObject({ total: 0, isFreeListing: true, seats: 3 });
  });

  it('is not a Free Listing when a Package Option is paid', () => {
    const result = run({
      listing: {
        price: 0,
        youthPrice: 0,
        youthAllowed: false,
        pricingOptions: [option('pass', 600, 3)],
      },
      selectedOptions: [{ id: 'pass', quantity: 1 }],
    });
    expect(result).toMatchObject({ total: 600, isFreeListing: false });
  });

  it('keeps a 0 base price at 0 for plain Seats on a Listing with a paid option', () => {
    const result = run({
      listing: {
        price: 0,
        youthPrice: 0,
        youthAllowed: false,
        pricingOptions: [option('pass', 600, 3)],
      },
      adults: 2,
    });
    expect(result).toMatchObject({ total: 0, isFreeListing: false });
  });

  it.each([
    ['too few Seats left', session({ remainingSeats: 1 }), 2],
    ['Session full', session({ status: 'full', remainingSeats: 0 }), 1],
    ['Session cancelled', session({ status: 'cancelled' }), 1],
    ['Session started', session({ startsAt: '2026-07-31T00:00:00Z' }), 1],
  ])('Seats do not fit: %s', (_name, s, adults) => {
    expect(run({ session: s, adults }).seatsFit).toBe(false);
  });

  it('fits exactly the Seats left, and with no Session to check', () => {
    expect(
      run({ session: session({ remainingSeats: 2 }), adults: 2 }),
    ).toMatchObject({ seatsFit: true });
    expect(run({ session: null }).seatsFit).toBe(true);
  });
});

describe('maxSeats', () => {
  it('is the Seats left, however large the Session Capacity is against the Listing max group size', () => {
    expect(maxSeats(session({ remainingSeats: 6 }))).toBe(6);
    expect(maxSeats(session({ remainingSeats: 20 }))).toBe(20);
  });

  it('is 0 when no Seats are left', () => {
    expect(maxSeats(session({ remainingSeats: 0 }))).toBe(0);
  });

  it('is the Listing max group size when no Session is selected', () => {
    expect(maxSeats(null, { maxGroupSize: 12 })).toBe(12);
    expect(maxSeats(session({ remainingSeats: 3 }), { maxGroupSize: 12 })).toBe(
      3,
    );
  });

  it('is 8 with no Session and no max group size', () => {
    expect(maxSeats(null)).toBe(SEATS_WITHOUT_SESSION);
    expect(maxSeats(null, null)).toBe(8);
  });
});

describe('clampGuestsToSeats', () => {
  it('keeps URL adults=10 while the Listing is not loaded, and after a Session with 12 Seats left arrives', () => {
    expect(clampGuestsToSeats(10, 0, null)).toBeNull();
    expect(
      clampGuestsToSeats(10, 0, maxSeats(session({ remainingSeats: 12 }))),
    ).toBeNull();
  });

  it('cuts Youth first and keeps at least one Adult when over the limit', () => {
    expect(clampGuestsToSeats(10, 0, 6)).toEqual({ adults: 6, youths: 0 });
    expect(clampGuestsToSeats(4, 4, 6)).toEqual({ adults: 2, youths: 4 });
    expect(clampGuestsToSeats(2, 3, 1)).toEqual({ adults: 1, youths: 0 });
  });

  it('does nothing when no Seats are left', () => {
    expect(clampGuestsToSeats(2, 0, 0)).toBeNull();
  });
});
