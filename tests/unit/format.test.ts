import { describe, expect, it } from 'vitest';
import {
  formatDateLong,
  formatDateShort,
  formatPartySummary,
  formatClockTime,
  toIsoDate,
  formatPrice,
  formatReviewDate,
  formatSessionBadge,
  formatStudioTimestamp,
} from '../../src/utils/format';

describe('formatPrice', () => {
  it.each([
    [0, 'Free'],
    [-5, 'Free'],
    [1, '฿1'],
    [499.6, '฿500'],
    [1234567, '฿1,234,567'],
  ])('formats %s as %s', (amount, expected) => {
    expect(formatPrice(amount)).toBe(expected);
  });
});

describe('date formatters', () => {
  it('formats a short date', () => {
    expect(formatDateShort('2026-08-20')).toBe('Thu, 20 Aug');
    expect(formatDateShort('2026-01-01')).toBe('Thu, 1 Jan');
  });

  it('returns the input when the date is invalid', () => {
    expect(formatDateShort('nope')).toBe('nope');
    expect(formatDateLong('2026-08')).toBe('2026-08');
  });

  it('formats a long date', () => {
    expect(formatDateLong('2026-08-20')).toBe('Thursday, 20 August 2026');
  });

  it('formats a session badge and falls back to the time', () => {
    expect(formatSessionBadge('2026-08-20', '14:00')).toBe('Thu 14:00');
    expect(formatSessionBadge('bad', '14:00')).toBe('14:00');
  });

  it('formats a review date in Bangkok time', () => {
    expect(formatReviewDate('2026-03-05T20:00:00Z')).toBe('Mar 6, 2026');
    expect(formatReviewDate('nope')).toBe('');
  });

  it('formats a studio timestamp', () => {
    expect(formatStudioTimestamp(null)).toBe('—');
    expect(formatStudioTimestamp('nope')).toBe('—');
    expect(formatStudioTimestamp('2026-03-05T10:30:00')).toBe(
      'Mar 5, 2026, 10:30 AM',
    );
  });
});

describe('party summary', () => {
  it.each([
    [1, 0, 'Adult', '1 Adult'],
    [2, 1, 'Adult', '2 Adults, 1 Youth'],
    [0, 3, 'Adult', '3 Youths'],
    [0, 0, 'ticket', '1 Adult'],
    [0, 0, 'host', '1 Guest'],
  ])(
    '%s adults, %s youths (%s default)',
    (adults, youths, caller, expected) => {
      const emptyLabel = caller === 'host' ? '1 Guest' : '1 Adult';
      expect(formatPartySummary(adults, youths, emptyLabel)).toBe(expected);
    },
  );
});

describe('toIsoDate', () => {
  it('pads month and day from a zero-based month', () => {
    expect(toIsoDate(2026, 0, 5)).toBe('2026-01-05');
    expect(toIsoDate(2026, 11, 31)).toBe('2026-12-31');
  });
});

describe('formatClockTime', () => {
  it('returns null for missing or invalid input', () => {
    expect(formatClockTime(undefined)).toBeNull();
    expect(formatClockTime('nope')).toBeNull();
  });

  it('formats in the runtime locale with two-digit hours and minutes', () => {
    const iso = '2026-03-05T10:30:00';
    expect(formatClockTime(iso)).toBe(
      new Date(iso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    );
  });
});
