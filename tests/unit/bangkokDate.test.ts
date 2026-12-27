import { afterEach, expect, it, vi } from 'vitest';
import {
  extractBangkokDateAndTime,
  getBangkokDateIso,
} from '../../shared/data/listings';

const intl = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function fromIntl(date: Date) {
  const part = Object.fromEntries(
    intl.formatToParts(date).map(({ type, value }) => [type, value]),
  );
  return {
    dateIso: `${part.year}-${part.month}-${part.day}`,
    time: `${part.hour}:${part.minute}`,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('gives the same date and time as Intl through several years', () => {
  const step = (7 * 60 + 13) * 60_000 + 977;
  const end = Date.UTC(2029, 0, 2);
  const wrong: string[] = [];
  for (let at = Date.UTC(2023, 11, 30); at < end; at += step) {
    const date = new Date(at);
    const expected = fromIntl(date);
    const actual = extractBangkokDateAndTime(date.toISOString());
    if (
      actual.dateIso !== expected.dateIso ||
      actual.time !== expected.time ||
      getBangkokDateIso(date) !== expected.dateIso
    ) {
      wrong.push(date.toISOString());
    }
  }
  expect(wrong).toEqual([]);
});

it.each([
  [
    'the last minute before midnight',
    '2026-12-27T16:59:59Z',
    '2026-12-27',
    '23:59',
  ],
  ['midnight', '2026-12-27T17:00:00Z', '2026-12-28', '00:00'],
  ['the end of a month', '2026-04-30T17:00:00Z', '2026-05-01', '00:00'],
  ['the end of a year', '2026-12-31T17:30:00Z', '2027-01-01', '00:30'],
  ['29 February', '2028-02-28T17:00:00Z', '2028-02-29', '00:00'],
  ['a Bangkok offset', '2026-12-27T18:30:00+07:00', '2026-12-27', '18:30'],
  ['a database offset', '2026-12-27 11:30:00+00', '2026-12-27', '18:30'],
  ['a negative offset', '2026-12-27T20:15:00-05:00', '2026-12-28', '08:15'],
])('reads %s', (_name, timestamp, dateIso, time) => {
  expect(extractBangkokDateAndTime(timestamp)).toEqual({ dateIso, time });
  expect(fromIntl(new Date(timestamp))).toEqual({ dateIso, time });
});

it('gives today in Bangkok and 14:00 for an invalid timestamp', () => {
  vi.useFakeTimers({ now: new Date('2026-12-27T18:00:00Z') });
  expect(extractBangkokDateAndTime('not a date')).toEqual({
    dateIso: '2026-12-28',
    time: '14:00',
  });
});

it('does not build an Intl formatter', () => {
  const format = vi.spyOn(Intl, 'DateTimeFormat');
  extractBangkokDateAndTime('2026-12-27T18:30:00Z');
  getBangkokDateIso(new Date());
  expect(format).not.toHaveBeenCalled();
});
