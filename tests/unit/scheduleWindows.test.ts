import { describe, expect, it } from 'vitest';
import { addDays, scheduleEndDate } from '../../src/utils/scheduleWindows';

const TODAY = '2026-12-26';
const day = (offset: number) => addDays(TODAY, offset);
const shown = (dates: string[], windows: number) =>
  dates.filter((date) => date < scheduleEndDate(dates, TODAY, windows));

describe('scheduleEndDate', () => {
  it('counts 4 weeks from today, today included', () => {
    const dates = [day(0), day(27), day(28)];
    expect(scheduleEndDate(dates, TODAY, 1)).toBe(day(28));
    expect(shown(dates, 1)).toEqual([day(0), day(27)]);
    expect(shown(dates, 2)).toEqual(dates);
  });

  it('crosses a month and a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('starts at the first Session when the first 4 weeks are empty', () => {
    const dates = [day(70), day(97), day(98)];
    expect(shown(dates, 1)).toEqual([day(70), day(97)]);
    expect(shown(dates, 2)).toEqual(dates);
  });

  it('goes on to the next Session when the next 4 weeks are empty', () => {
    const dates = [day(1), day(100), day(127), day(128)];
    expect(shown(dates, 1)).toEqual([day(1)]);
    expect(shown(dates, 2)).toEqual([day(1), day(100), day(127)]);
    expect(shown(dates, 3)).toEqual(dates);
  });

  it('adds no more than the next 4 weeks when they have a Session', () => {
    const dates = [day(1), day(55), day(56)];
    expect(shown(dates, 2)).toEqual([day(1), day(55)]);
  });

  it('keeps 4 weeks when there is no Session', () => {
    expect(scheduleEndDate([], TODAY, 3)).toBe(day(28));
  });
});
