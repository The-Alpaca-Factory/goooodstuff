import { describe, expect, it } from 'vitest';
import {
  applyFixedDatesTimes,
  formatDurationHoursLabel,
  generateMonthlySessionTimes,
  generateScheduleSessionTimes,
  generateWeeklySessionTimes,
  materializeHostSessions,
  mergeBookedSessions,
  normalizeScheduleConfigForEditor,
  sanitizeScheduleConfigForSave,
} from '../../src/utils/scheduleGenerator';

// 2026-12-19 13:00:00 Bangkok (+07:00) === 2026-12-19T06:00:00.000Z
const BANGKOK_DEC19_1300 = new Date('2026-12-19T06:00:00.000Z');

describe('applyFixedDatesTimes', () => {
  it('applies multiple round times across multiple selected dates and deduplicates', () => {
    const initial = { '2026-12-20': ['09:00'] };
    const result = applyFixedDatesTimes(
      initial,
      ['2026-12-20', '2026-12-26', '2026-12-27'],
      ['14:00', '09:00', '10:30'],
    );
    expect(result).toEqual({
      '2026-12-20': ['09:00', '10:30', '14:00'],
      '2026-12-26': ['09:00', '10:30', '14:00'],
      '2026-12-27': ['09:00', '10:30', '14:00'],
    });
  });

  it('ignores invalid dates or invalid times cleanly', () => {
    const result = applyFixedDatesTimes(
      {},
      ['2026-02-30', '2026-12-25'],
      ['25:00', '10:00'],
    );
    expect(result).toEqual({ '2026-12-25': ['10:00'] });
  });
});

describe('generateWeeklySessionTimes', () => {
  it('generates active weekdays across Next 2 weeks and respects Bangkok +07:00 time boundary', () => {
    // 2026-12-19 is Saturday (6). At 13:00 Bangkok, 10:00 on Dec 19 is in the past; 14:00 is upcoming.
    const sessions = generateWeeklySessionTimes(
      {
        mode: 'weekly',
        daysOfWeek: [6, 0], // Sat & Sun
        times: ['10:00', '14:00'],
        windowPreset: '2w',
      },
      BANGKOK_DEC19_1300,
    );

    expect(sessions).toEqual({
      '2026-12-19': ['14:00'],
      '2026-12-20': ['10:00', '14:00'],
      '2026-12-26': ['10:00', '14:00'],
      '2026-12-27': ['10:00', '14:00'],
    });
  });

  it('generates exact occurrence counts for 4w and 8w windows', () => {
    const fourWeeks = generateWeeklySessionTimes(
      {
        mode: 'weekly',
        daysOfWeek: [2], // Tuesdays
        times: ['18:00'],
        windowPreset: '4w',
      },
      BANGKOK_DEC19_1300,
    );
    expect(Object.keys(fourWeeks)).toEqual([
      '2026-12-22',
      '2026-12-29',
      '2027-01-05',
      '2027-01-12',
    ]);

    const eightWeeks = generateWeeklySessionTimes(
      {
        mode: 'weekly',
        daysOfWeek: [2],
        times: ['18:00'],
        windowPreset: '8w',
      },
      BANGKOK_DEC19_1300,
    );
    expect(Object.keys(eightWeeks)).toHaveLength(8);
  });

  it('supports custom start and end dates', () => {
    const custom = generateWeeklySessionTimes(
      {
        mode: 'weekly',
        daysOfWeek: [1, 3, 5], // Mon, Wed, Fri
        times: ['09:30'],
        windowPreset: 'custom',
        startDate: '2026-12-21',
        endDate: '2026-12-25',
      },
      BANGKOK_DEC19_1300,
    );
    expect(custom).toEqual({
      '2026-12-21': ['09:30'],
      '2026-12-23': ['09:30'],
      '2026-12-25': ['09:30'],
    });
  });
});

describe('generateMonthlySessionTimes', () => {
  it('generates day_of_month and skips shorter months cleanly (day 31 skips Feb and Apr)', () => {
    const sessions = generateMonthlySessionTimes(
      {
        mode: 'monthly',
        monthlyKind: 'day_of_month',
        dayOfMonth: 31,
        times: ['10:00'],
        monthsAhead: 6,
      },
      // 2026-12-19 13:00 Bangkok -> 6 months ends 2027-06-18
      BANGKOK_DEC19_1300,
    );
    expect(Object.keys(sessions)).toEqual([
      '2026-12-31',
      '2027-01-31',
      // Feb 2027 has 28 days -> skipped
      '2027-03-31',
      // Apr 2027 has 30 days -> skipped
      '2027-05-31',
    ]);
  });

  it('generates nth_weekday for 1st Saturday and Last Sunday over 3 months', () => {
    const firstSat = generateMonthlySessionTimes(
      {
        mode: 'monthly',
        monthlyKind: 'nth_weekday',
        nthWeek: 1,
        weekday: 6, // Saturday
        times: ['10:00', '14:00'],
        monthsAhead: 3,
      },
      BANGKOK_DEC19_1300,
    );
    // Dec 5 is already past Dec 19; Jan 2, Feb 6, Mar 6 are within [Dec 19, Mar 18]
    expect(firstSat).toEqual({
      '2027-01-02': ['10:00', '14:00'],
      '2027-02-06': ['10:00', '14:00'],
      '2027-03-06': ['10:00', '14:00'],
    });

    const lastSun = generateMonthlySessionTimes(
      {
        mode: 'monthly',
        monthlyKind: 'nth_weekday',
        nthWeek: -1,
        weekday: 0, // Sunday
        times: ['16:00'],
        monthsAhead: 2,
      },
      BANGKOK_DEC19_1300,
    );
    // Dec 27, Jan 31 (within [Dec 19, Feb 18]; Feb 28 is outside 2-month window)
    expect(lastSun).toEqual({
      '2026-12-27': ['16:00'],
      '2027-01-31': ['16:00'],
    });
  });

  it('respects Bangkok +07:00 cutoff when monthly session falls on today', () => {
    // 2026-12-19 13:00 Bangkok
    const todayMatch = generateScheduleSessionTimes(
      {
        mode: 'monthly',
        monthlyKind: 'day_of_month',
        dayOfMonth: 19,
        times: ['10:00', '15:00'],
        monthsAhead: 2,
      },
      BANGKOK_DEC19_1300,
    );
    expect(todayMatch).toEqual({
      '2026-12-19': ['15:00'],
      '2027-01-19': ['10:00', '15:00'],
    });
  });
});

describe('materializeHostSessions & formatDurationHoursLabel', () => {
  it('materializes concrete HostSessionInput rows with Bangkok +07:00 offsets, 30m–8h durations, and 1-seat capacity', () => {
    const halfHourOneOnOne = materializeHostSessions(
      { '2026-12-20': ['10:30'] },
      0.5,
      1,
    );
    expect(halfHourOneOnOne).toEqual([
      {
        startsAt: '2026-12-20T03:30:00.000Z',
        endsAt: '2026-12-20T04:00:00.000Z',
        capacity: 1,
        status: 'open',
      },
    ]);

    const eightHourFull = materializeHostSessions(
      { '2026-12-20': ['09:00'] },
      8,
      30,
    );
    expect(eightHourFull).toEqual([
      {
        startsAt: '2026-12-20T02:00:00.000Z',
        endsAt: '2026-12-20T10:00:00.000Z',
        capacity: 30,
        status: 'open',
      },
    ]);

    expect(formatDurationHoursLabel(0.5)).toBe('30 mins');
    expect(formatDurationHoursLabel(1)).toBe('1 hr');
    expect(formatDurationHoursLabel(2.5)).toBe('2.5 hrs');
    expect(formatDurationHoursLabel(8)).toBe('8 hrs');
  });
});

describe('mergeBookedSessions & scheduleConfig normalization', () => {
  it('keeps locked times that a new schedule does not have', () => {
    expect(
      mergeBookedSessions(
        { '2026-12-29': ['10:00'] },
        { '2026-12-21': ['10:00', '14:00'] },
        {},
        new Set(['2026-12-21|10:00']),
      ),
    ).toEqual({ '2026-12-21': ['10:00'], '2026-12-29': ['10:00'] });
  });

  it('preserves booked sessions across mode switches and regeneration', () => {
    const existing = {
      '2026-12-20': ['10:00', '14:00'],
      '2026-12-21': ['16:00'],
    };
    const bookedCounts = {
      '2026-12-20|10:00': 2,
      '2026-12-21|16:00': 1,
    };
    const generated = {
      '2026-12-26': ['09:00'],
    };
    expect(mergeBookedSessions(generated, existing, bookedCounts)).toEqual({
      '2026-12-20': ['10:00'],
      '2026-12-21': ['16:00'],
      '2026-12-26': ['09:00'],
    });
  });

  it('normalizes legacy recurring configs to weekly and sanitizes per mode', () => {
    const normalized = normalizeScheduleConfigForEditor(
      {
        mode: 'recurring',
        daysOfWeek: [6, 0],
        times: ['14:00'],
      },
      BANGKOK_DEC19_1300,
    );
    expect(normalized.mode).toBe('weekly');
    expect(normalized.daysOfWeek).toEqual([0, 6]);
    expect(normalized.windowPreset).toBe('4w');

    const savedMonthly = sanitizeScheduleConfigForSave(
      {
        mode: 'monthly',
        monthlyKind: 'nth_weekday',
        nthWeek: 2,
        weekday: 6,
        dayOfMonth: 15,
        times: ['10:00'],
        monthsAhead: 3,
      },
      12,
      BANGKOK_DEC19_1300,
    );
    expect(savedMonthly).toEqual({
      mode: 'monthly',
      monthlyKind: 'nth_weekday',
      nthWeek: 2,
      weekday: 6,
      times: ['10:00'],
      monthsAhead: 3,
      startDate: '2026-12-19',
      endDate: '2027-03-18',
      capacity: 12,
    });
  });
});
