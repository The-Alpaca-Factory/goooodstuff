import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatDateShort,
  formatPartySummary,
  formatClockTime,
  toIsoDate,
  formatPrice,
  formatReviewDate,
  formatSessionBadge,
  formatStudioTimestamp,
} from '../../shared/utils/format';

describe('formatPrice', () => {
  it.each([
    [0, 'Free'],
    [-5, 'Free'],
    [1, '฿1'],
    [499.6, '฿500'],
    [1234567, '฿1,234,567'],
  ])('formats %s as %s', (amount, expected) => {
    expect(formatPrice(amount, 'en')).toBe(expected);
  });
});

describe('date formatters', () => {
  it('formats a date as weekday, day, month and year', () => {
    expect(formatDateShort('2026-12-14', 'en')).toBe('Mon 14 Dec 2026');
    expect(formatDateShort('2026-12-12', 'en')).toBe('Sat 12 Dec 2026');
    expect(formatDateShort('2026-01-01', 'en')).toBe('Thu 1 Jan 2026');
    expect(formatDateShort('2026-09-05', 'en')).toBe('Sat 5 Sep 2026');
  });

  it('returns the input when the date is invalid', () => {
    expect(formatDateShort('nope', 'en')).toBe('nope');
    expect(formatDateShort('2026-08', 'en')).toBe('2026-08');
  });

  it('formats a session badge and falls back to the time', () => {
    expect(formatSessionBadge('2026-08-20', '14:00', 'en')).toBe('Thu 14:00');
    expect(formatSessionBadge('bad', '14:00', 'en')).toBe('14:00');
  });

  it('formats a review date in Bangkok time', () => {
    expect(formatReviewDate('2026-03-05T20:00:00Z', 'en')).toBe(
      'Fri 6 Mar 2026',
    );
    expect(formatReviewDate('nope', 'en')).toBe('');
  });

  it('formats a studio timestamp in Bangkok time, 24-hour', () => {
    expect(formatStudioTimestamp(null, 'en')).toBe('—');
    expect(formatStudioTimestamp('nope', 'en')).toBe('—');
    expect(formatStudioTimestamp('2026-03-05T10:30:00Z', 'en')).toBe(
      'Thu 5 Mar 2026, 17:30',
    );
    expect(formatStudioTimestamp('2026-12-14T23:05:00Z', 'en')).toBe(
      'Tue 15 Dec 2026, 06:05',
    );
  });
});

describe('party summary', () => {
  it.each([
    [1, 0, '1 Adult'],
    [2, 1, '2 Adults, 1 Youth'],
    [0, 3, '3 Youths'],
    [1, 2, '1 Adult, 2 Youths'],
    [0, 0, '1 Adult'],
  ])('%s adults, %s youths', (adults, youths, expected) => {
    expect(formatPartySummary({ adults, youths }, 'en')).toBe(expected);
  });

  it('shows Package Options as quantity × name', () => {
    const option = {
      id: 'o1',
      name: 'Group pass',
      unitPrice: 3000,
      seatsPerUnit: 4,
    };
    expect(
      formatPartySummary(
        {
          adults: 4,
          youths: 0,
          selectedOptions: [{ ...option, quantity: 1 }],
        },
        'en',
      ),
    ).toBe('1 × Group pass');
    expect(
      formatPartySummary(
        {
          adults: 8,
          youths: 0,
          selectedOptions: [{ ...option, quantity: 2 }],
        },
        'en',
      ),
    ).toBe('2 × Group pass');
  });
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

  it('formats 24-hour Bangkok time', () => {
    expect(formatClockTime('2026-12-14T07:00:00Z')).toBe('14:00');
    expect(formatClockTime('2026-12-14T17:30:00Z')).toBe('00:30');
    expect(formatClockTime('2026-12-14T04:05:00+07:00')).toBe('04:05');
  });
});

describe('locale independence', () => {
  afterEach(() => vi.restoreAllMocks());

  it('never reads the runtime locale or time zone', () => {
    const spies = [
      vi.spyOn(Date.prototype, 'toLocaleString'),
      vi.spyOn(Date.prototype, 'toLocaleDateString'),
      vi.spyOn(Date.prototype, 'toLocaleTimeString'),
      vi.spyOn(Intl, 'DateTimeFormat'),
    ];
    const iso = '2026-12-14T07:00:00Z';
    const out = [
      formatClockTime(iso),
      formatReviewDate(iso, 'en'),
      formatStudioTimestamp(iso, 'en'),
      formatDateShort('2026-12-14', 'en'),
    ];
    expect(out).toEqual([
      '14:00',
      'Mon 14 Dec 2026',
      'Mon 14 Dec 2026, 14:00',
      'Mon 14 Dec 2026',
    ]);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
