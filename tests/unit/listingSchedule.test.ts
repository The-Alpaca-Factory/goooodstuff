import { describe, expect, it } from 'vitest';
import type { Listing, Session } from '../../shared/types';
import { canShareListingSchedule } from '../../src/utils/listingSchedule';
import { makeWorkshop } from './fixtures';

const now = Date.parse('2030-01-01T00:00:00Z');
const session = (overrides: Partial<Session> = {}) =>
  ({
    startsAt: '2030-01-02T00:00:00Z',
    status: 'open',
    remainingSeats: 4,
    ...overrides,
  }) as Session;

const listing = (overrides: Partial<Listing> = {}) =>
  makeWorkshop({ price: 0, sessions: [session()], ...overrides });

describe('canShareListingSchedule', () => {
  it('shows for a Published Listing with an upcoming Session', () => {
    expect(canShareListingSchedule(listing(), 'approved', now)).toBe(true);
    expect(canShareListingSchedule(listing(), 'unverified', now)).toBe(true);
  });

  it('shows when the upcoming Sessions are all sold out', () => {
    const full = session({ status: 'full', remainingSeats: 0 });
    expect(
      canShareListingSchedule(listing({ sessions: [full] }), 'approved', now),
    ).toBe(true);
  });

  it('hides for a Draft', () => {
    expect(
      canShareListingSchedule(listing({ status: 'paused' }), 'approved', now),
    ).toBe(false);
  });

  it.each([
    ['no Session', []],
    ['only past Sessions', [session({ startsAt: '2029-12-31T00:00:00Z' })]],
    ['only cancelled Sessions', [session({ status: 'cancelled' })]],
  ])('hides with %s', (_, sessions) => {
    expect(
      canShareListingSchedule(listing({ sessions }), 'approved', now),
    ).toBe(false);
  });

  it('hides a Paid Listing until the Studio is Approved', () => {
    const paidOption = listing({
      pricingOptions: [{ id: 'a', name: 'a', price: 500, seatsPerUnit: 1 }],
    });
    for (const paid of [listing({ price: 900 }), paidOption]) {
      expect(canShareListingSchedule(paid, 'approved', now)).toBe(true);
      for (const status of ['unverified', 'pending', 'rejected'] as const) {
        expect(canShareListingSchedule(paid, status, now)).toBe(false);
      }
      expect(canShareListingSchedule(paid, undefined, now)).toBe(false);
    }
  });
});
