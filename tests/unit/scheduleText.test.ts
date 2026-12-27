import { describe, expect, it } from 'vitest';
import type { StudioSchedule } from '../../src/services/studioScheduleService';
import type { Listing, Session } from '../../shared/types';
import {
  buildScheduleText,
  clampScheduleRange,
  defaultScheduleRange,
  groupScheduleDays,
  maxScheduleEnd,
} from '../../src/utils/scheduleText';
import { makeWorkshop } from './fixtures';

function session(
  dateIso: string,
  time: string,
  overrides: Partial<Session> = {},
): Session {
  return {
    id: `${dateIso}-${time}`,
    startsAt: new Date(`${dateIso}T${time}:00+07:00`).toISOString(),
    dateIso,
    startTime: time,
    status: 'open',
    remainingSeats: 4,
    ...overrides,
  } as Session;
}

function schedule(
  ...listings: [title: string, sessions: Session[]][]
): StudioSchedule {
  return {
    studio: {
      slug: 'clay-house',
      name: 'Clay House',
      bio: '',
      neighborhood: 'Ari',
    },
    listings: listings.map(([title, sessions]): Listing =>
      makeWorkshop({ title, sessions }),
    ),
  };
}

const NOW = new Date('2026-12-15T12:00:00+07:00');
const JANUARY = { from: '2027-01-01', to: '2027-01-31' };

const clayHouse = schedule(
  [
    'Wheel Throwing for Beginners',
    [
      session('2027-01-10', '10:00', { status: 'full' }),
      session('2027-01-03', '10:00'),
      session('2027-01-17', '10:00', { status: 'cancelled' }),
    ],
  ],
  ['Hand-built Mugs', [session('2027-01-03', '14:00')]],
);

describe('groupScheduleDays', () => {
  it('lists only the days with a Session, in time order, and marks a Full one', () => {
    const days = groupScheduleDays(clayHouse, JANUARY, 'en', NOW);
    expect(days.map((day) => day.label)).toEqual(['Sun 3 Jan', 'Sun 10 Jan']);
    expect(
      days[0].sessions.map(({ time, title }) => `${time} ${title}`),
    ).toEqual(['10:00 Wheel Throwing for Beginners', '14:00 Hand-built Mugs']);
    expect(days[1].sessions[0].full).toBe(true);
  });

  it('marks a Session with no Seats left as Full', () => {
    const soldOut = schedule([
      'Clay',
      [session('2027-01-03', '10:00', { remainingSeats: 0 })],
    ]);
    expect(
      groupScheduleDays(soldOut, JANUARY, 'en', NOW)[0].sessions[0].full,
    ).toBe(true);
  });

  it('leaves out a Session that has started and dates outside the range', () => {
    const data = schedule([
      'Clay',
      [
        session('2026-12-15', '11:59'),
        session('2026-12-15', '12:01'),
        session('2026-12-20', '10:00'),
      ],
    ]);
    const days = groupScheduleDays(
      data,
      { from: '2026-12-15', to: '2026-12-19' },
      'en',
      NOW,
    );
    expect(
      days.flatMap((day) => day.sessions.map((entry) => entry.time)),
    ).toEqual(['12:01']);
  });
});

describe('defaultScheduleRange', () => {
  const on = (...dates: string[]) =>
    schedule(['Clay', dates.map((date) => session(date, '10:00'))]);

  it('is the rest of this month in the middle of a month', () => {
    expect(defaultScheduleRange(on('2026-12-20', '2027-01-05'), NOW)).toEqual({
      from: '2026-12-15',
      to: '2026-12-31',
    });
  });

  it('is today alone on the last day of a month with a Session left', () => {
    const lastDay = new Date('2026-12-31T08:00:00+07:00');
    expect(defaultScheduleRange(on('2026-12-31'), lastDay)).toEqual({
      from: '2026-12-31',
      to: '2026-12-31',
    });
  });

  it('is the next month with Sessions when this month has none left', () => {
    const lastDay = new Date('2026-12-31T18:00:00+07:00');
    expect(
      defaultScheduleRange(on('2026-12-31', '2027-02-07'), lastDay),
    ).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });

  it('uses the Bangkok date', () => {
    // Already 1 January in Bangkok
    const late = new Date('2026-12-31T18:00:00Z');
    expect(defaultScheduleRange(on(), late)).toEqual({
      from: '2027-01-01',
      to: '2027-01-31',
    });
  });
});

describe('clampScheduleRange', () => {
  const today = '2026-12-15';
  const fallback = { from: today, to: '2026-12-31' };
  const clamp = (from?: string, to?: string) =>
    clampScheduleRange({ from, to }, fallback, today);

  it('keeps From out of the past and To after From', () => {
    expect(clamp('2026-12-01')).toEqual(fallback);
    expect(clamp('2027-01-10')).toEqual({
      from: '2027-01-10',
      to: '2027-01-10',
    });
    expect(clamp(undefined, '2026-12-01')).toEqual({ from: today, to: today });
  });

  it('limits the range to 3 months', () => {
    expect(clamp('2027-01-01', '2027-06-01').to).toBe('2027-03-31');
    expect(maxScheduleEnd('2027-01-15')).toBe('2027-04-14');
    expect(maxScheduleEnd('2026-11-30')).toBe('2027-02-28');
  });

  it('limits a From far in the future', () => {
    expect(clamp('9999-12-31')).toEqual({
      from: '2028-12-31',
      to: '2028-12-31',
    });
  });

  it('uses the fallback for an empty field', () => {
    expect(clamp('', '')).toEqual(fallback);
  });
});

describe('buildScheduleText', () => {
  const url = 'https://example.test/studios/clay-house';

  it('matches the approved format in English', () => {
    expect(
      buildScheduleText({
        studioName: 'Clay House',
        range: JANUARY,
        days: groupScheduleDays(clayHouse, JANUARY, 'en', NOW),
        url,
        language: 'en',
        labels: { full: 'Full', book: 'Book' },
      }),
    ).toBe(`Clay House · 1–31 Jan

Sun 3 Jan
10:00 Wheel Throwing for Beginners
14:00 Hand-built Mugs

Sun 10 Jan
10:00 Wheel Throwing for Beginners (Full)

Book: ${url}`);
  });

  it('uses Thai dates and labels, and keeps names as written', () => {
    expect(
      buildScheduleText({
        studioName: 'Clay House',
        range: { from: '2027-01-01', to: '2027-02-14' },
        days: groupScheduleDays(clayHouse, JANUARY, 'th', NOW),
        url,
        language: 'th',
        labels: { full: 'เต็มแล้ว', book: 'จอง' },
      }),
    ).toBe(`Clay House · 1 ม.ค. – 14 ก.พ.

อา. 3 ม.ค.
10:00 Wheel Throwing for Beginners
14:00 Hand-built Mugs

อา. 10 ม.ค.
10:00 Wheel Throwing for Beginners (เต็มแล้ว)

จอง: ${url}`);
  });
});
