import { describe, expect, it } from 'vitest';
import {
  getRemainingSeatsLabel,
  getSessionLabelForDate,
} from '../../shared/utils/listingCardLabels';
import type { Session } from '../../shared/types';
import { makeWorkshop } from './fixtures';

function session(overrides: Partial<Session>): Session {
  return {
    dateIso: '2026-08-20',
    status: 'open',
    remainingSeats: 5,
    ...overrides,
  } as Session;
}

describe('getSessionLabelForDate', () => {
  const listing = makeWorkshop({
    nextSlot: { dateIso: '2026-08-20', time: '18:00' },
    slots: { '2026-08-22': ['10:00', '15:00'], '2026-08-23': [] },
  });

  it('falls back to the next slot label with no selected date', () => {
    expect(getSessionLabelForDate(listing, null, 'en')).toBe('Thu 18:00');
  });

  it('falls back when the date has no slots or an empty slot list', () => {
    expect(getSessionLabelForDate(listing, '2026-09-01', 'en')).toBe(
      'Thu 18:00',
    );
    expect(getSessionLabelForDate(listing, '2026-08-23', 'en')).toBe(
      'Thu 18:00',
    );
  });

  it('badges the first time of the selected date', () => {
    expect(getSessionLabelForDate(listing, '2026-08-22', 'en')).toBe(
      'Sat 10:00',
    );
  });
});

describe('getRemainingSeatsLabel', () => {
  it('returns null with no sessions and no remainingSeats', () => {
    expect(getRemainingSeatsLabel(makeWorkshop(), null)).toBeNull();
  });

  it('uses remainingSeats when there are no sessions', () => {
    expect(
      getRemainingSeatsLabel(makeWorkshop({ remainingSeats: 1 }), null),
    ).toBe('1 seat left');
    expect(
      getRemainingSeatsLabel(makeWorkshop({ remainingSeats: 4 }), null),
    ).toBe('4 seats left');
    expect(
      getRemainingSeatsLabel(makeWorkshop({ remainingSeats: 0 }), null),
    ).toBe('Sold out');
  });

  it('treats an empty sessions array like no sessions', () => {
    expect(
      getRemainingSeatsLabel(
        makeWorkshop({ sessions: [], remainingSeats: 3 }),
        null,
      ),
    ).toBe('3 seats left');
  });

  it('prefers the first open session with seats', () => {
    const listing = makeWorkshop({
      sessions: [
        session({ status: 'full', remainingSeats: 0 }),
        session({ remainingSeats: 1 }),
        session({ remainingSeats: 9 }),
      ],
    });
    expect(getRemainingSeatsLabel(listing, null)).toBe('1 seat left');
  });

  it('says Sold out when no session is open with seats', () => {
    const listing = makeWorkshop({
      sessions: [session({ status: 'full', remainingSeats: 0 })],
    });
    expect(getRemainingSeatsLabel(listing, null)).toBe('Sold out');
  });

  it('filters sessions by the selected date', () => {
    const listing = makeWorkshop({
      sessions: [
        session({ dateIso: '2026-08-20', remainingSeats: 2 }),
        session({ dateIso: '2026-08-21', remainingSeats: 7 }),
      ],
    });
    expect(getRemainingSeatsLabel(listing, '2026-08-21')).toBe('7 seats left');
  });

  it('returns null when no session matches the selected date', () => {
    const listing = makeWorkshop({
      sessions: [session({ dateIso: '2026-08-20' })],
      remainingSeats: 5,
    });
    expect(getRemainingSeatsLabel(listing, '2026-09-01')).toBeNull();
  });
});
