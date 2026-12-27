import { describe, expect, it } from 'vitest';
import {
  SCHEDULE_MAX_INPUT_TOKENS,
  SCHEDULE_READING_SCHEMA,
  scheduleSystemPrompt,
  checkAgainstText,
  combineReads,
  scheduleGridCrops,
  normalizeTime,
  normalizeTitle,
  parseScheduleReading,
  scheduleImageCrops,
  toDrafts,
  toGregorianYear,
  type ScheduleReading,
} from '../../shared/utils/scheduleImport.ts';

type Entry = ScheduleReading['entries'][number];

const entry = (values: Partial<Entry>): Entry => ({
  title: 'Clay Night',
  times: ['18:00'],
  dates: [],
  weekdays: [],
  timeUnclear: false,
  ...values,
});

const reading = (values: Partial<ScheduleReading>): ScheduleReading => ({
  month: null,
  year: null,
  entries: [],
  cells: [],
  closed: [],
  titlesWithoutTime: [],
  ...values,
});

const dates = (value: ScheduleReading, today: string) =>
  toDrafts(value, today).sessions.map((session) => session.date);

describe('toDrafts', () => {
  it('expands a weekly pattern over the named month without closed days', () => {
    const value = reading({
      month: 12,
      entries: [entry({ weekdays: ['mon', 'tue'] })],
      closed: ['mon', '12-08'],
    });
    expect(dates(value, '2026-11-30')).toEqual([
      '2026-12-01',
      '2026-12-15',
      '2026-12-22',
      '2026-12-29',
    ]);
  });

  it('expands a pattern over four weeks when no month is named', () => {
    const value = reading({ entries: [entry({ weekdays: ['sat'] })] });
    expect(dates(value, '2026-12-21')).toEqual([
      '2026-12-26',
      '2027-01-02',
      '2027-01-09',
      '2027-01-16',
    ]);
  });

  it('lets a listed date win over the pattern and closed days', () => {
    const value = reading({
      month: 12,
      entries: [
        entry({ weekdays: ['thu'] }),
        entry({
          title: 'Festive',
          times: ['10:00'],
          dates: ['12-07', '12-10'],
        }),
      ],
      closed: ['mon'],
    });
    const sessions = toDrafts(value, '2026-11-30').sessions;
    expect(
      sessions.filter((s) => s.date <= '2026-12-10').map((s) => s.title),
    ).toEqual(['Clay Night', 'Festive', 'Festive']);
  });

  it('marks a wrong printed weekday, a relative date and an unclear time', () => {
    const value = reading({
      entries: [
        entry({ dates: ['12-10 fri'] }),
        entry({ dates: ['tomorrow'] }),
        entry({ dates: ['12-11 fri'], timeUnclear: true }),
        entry({ dates: ['12-12 sat'] }),
      ],
    });
    expect(toDrafts(value, '2026-12-01').sessions.map((s) => s.reason)).toEqual(
      [
        'relative date',
        'weekday does not match the date',
        'AM or PM not clear',
        null,
      ],
    );
  });

  it('reads a Buddhist year and takes the next year after New Year', () => {
    const value = reading({
      entries: [entry({ dates: ['2570-03-01', '01-02'] })],
    });
    expect(dates(value, '2026-12-20')).toEqual(['2027-01-02', '2027-03-01']);
  });

  it('drops past, impossible and repeated dates', () => {
    const value = reading({
      entries: [
        entry({ dates: ['12-01', '12-32', '12-20', '12-20'] }),
        entry({ title: 'Clay Nights', dates: ['12-20'] }),
      ],
    });
    expect(dates(value, '2026-12-10')).toEqual(['2026-12-20']);
  });

  it('treats weekday names in dates as a weekly entry', () => {
    const value = reading({
      month: 12,
      entries: [entry({ dates: ['thu'], weekdays: ['thu'] })],
    });
    expect(dates(value, '2026-12-20')).toEqual(['2026-12-24', '2026-12-31']);
  });

  it('keeps weekly Sessions on a date listed only without a time', () => {
    const value = reading({
      month: 12,
      entries: [
        entry({ weekdays: ['thu'] }),
        entry({ title: 'Open Studio', times: [], dates: ['12-24'] }),
      ],
    });
    expect(dates(value, '2026-12-20')).toEqual(['2026-12-24', '2026-12-31']);
  });

  it('keeps both the weekly pattern and the extra dates of an entry', () => {
    const value = reading({
      month: 12,
      entries: [entry({ weekdays: ['thu'], dates: ['12-21'] })],
    });
    expect(dates(value, '2026-12-20')).toEqual([
      '2026-12-21',
      '2026-12-24',
      '2026-12-31',
    ]);
  });

  it('marks the weekly Sessions of an entry that also lists dates', () => {
    const value = reading({
      month: 12,
      entries: [entry({ weekdays: ['thu'], dates: ['12-21'] })],
    });
    expect(
      toDrafts(value, '2026-12-20').sessions.map((s) => [s.date, s.unclear]),
    ).toEqual([
      ['2026-12-21', false],
      ['2026-12-24', true],
      ['2026-12-31', true],
    ]);
  });

  it('reports a class whose time it cannot read, beside its readable ones', () => {
    const value = reading({
      entries: [entry({ times: ['10:00', '7-9 pm'], dates: ['12-20'] })],
    });
    const drafts = toDrafts(value, '2026-12-10');
    expect(drafts.sessions).toHaveLength(1);
    expect(drafts.titlesWithoutTime).toEqual(['Clay Night']);
  });

  it('keeps a mark that only the second copy of a Session has', () => {
    const value = reading({
      entries: [
        entry({ dates: ['12-20'] }),
        entry({ dates: ['12-20'], timeUnclear: true }),
      ],
    });
    expect(toDrafts(value, '2026-12-10').sessions).toMatchObject([
      { unclear: true, reason: 'AM or PM not clear' },
    ]);
  });

  it('marks a date with no printed year that lands far ahead', () => {
    const value = reading({
      month: 11,
      entries: [entry({ dates: ['11-07'] })],
    });
    expect(toDrafts(value, '2026-12-27').sessions).toMatchObject([
      { date: '2027-11-07', reason: 'date is more than six months ahead' },
    ]);
    const printed = reading({
      month: 11,
      year: 2027,
      entries: [entry({ dates: ['11-07'] })],
    });
    expect(toDrafts(printed, '2026-12-27').sessions[0].unclear).toBe(false);
  });

  it('marks a weekly month with no printed year that lands far ahead', () => {
    const value = reading({
      month: 10,
      entries: [entry({ weekdays: ['mon'] })],
    });
    const { sessions } = toDrafts(value, '2026-12-27');
    expect(sessions.map((s) => s.date)).toContain('2027-10-04');
    expect(
      sessions.every((s) => s.reason === 'date is more than six months ahead'),
    ).toBe(true);
    const near = toDrafts({ ...value, month: 1 }, '2026-12-27').sessions;
    expect(near.some((s) => s.unclear)).toBe(false);
  });

  it('ignores words after the weekday of a date', () => {
    const value = reading({
      month: 1,
      year: 2570,
      entries: [entry({ dates: ['01-09 sat indeed'] })],
    });
    const drafts = toDrafts(value, '2026-12-28');
    expect(drafts.sessions).toMatchObject([
      { date: '2027-01-09', unclear: false },
    ]);
    expect(drafts.titlesWithoutTime).toEqual([]);
  });

  it('accepts a weekday in brackets or in Thai after a listed date', () => {
    const got = (token: string) =>
      toDrafts(
        reading({ entries: [entry({ dates: [token] })] }),
        '2026-12-28',
      ).sessions.map((s) => [s.date, s.reason]);
    for (const token of [
      '01-09 (sat)',
      '01-09(sat)',
      '01-09 [sat]',
      '01-09 เสาร์',
      '01-09 ส.',
      '01-09 (วันเสาร์)',
    ]) {
      expect(got(token), token).toEqual([['2027-01-09', null]]);
    }
    expect(got('01-09 ศ.')).toEqual([
      ['2027-01-09', 'weekday does not match the date'],
    ]);
  });

  it('keeps a closed date closed when words follow it', () => {
    const value = reading({
      closed: ['12-19 cancelled'],
      entries: [entry({ weekdays: ['sat'] })],
    });
    const dates = toDrafts(value, '2026-12-10').sessions.map((s) => s.date);
    expect(dates).not.toContain('2026-12-19');
    expect(dates).toContain('2026-12-12');
  });

  it('reports a class with a listed date that it cannot read', () => {
    const unreadable = [
      '01-09 sat cancelled',
      '01-09 cancelled',
      '01-09 sat closed',
      '01-09 sat no class',
      '01-09 ยกเลิก',
      '01-09 งด',
      '01-09 ปิด',
      '01-09 sat and sun',
      '01-09 sat to',
      '01-09 sat-sun',
      '01-09 to 01-12',
      '01-09 sat 01-12',
      '01-09 to sat',
      '02-30',
      'next week',
    ];
    for (const token of unreadable) {
      const value = reading({
        entries: [entry({ dates: ['12-20', token] })],
      });
      const drafts = toDrafts(value, '2026-12-10');
      expect(drafts.sessions, token).toHaveLength(1);
      expect(drafts.titlesWithoutTime, token).toEqual(['Clay Night']);
    }
  });

  it('reports a title with no start time and imports nothing for it', () => {
    const value = reading({
      entries: [entry({ title: 'Open Studio', times: [], dates: ['12-20'] })],
      titlesWithoutTime: ['Kite Workshop'],
    });
    expect(toDrafts(value, '2026-12-10')).toEqual({
      sessions: [],
      titlesWithoutTime: ['Kite Workshop', 'Open Studio'],
    });
  });
});

describe('toDrafts with calendar cells', () => {
  const cell = (date: string, column: number) => ({
    date,
    column,
    title: 'Clay Night',
    times: ['18:00'],
    timeUnclear: false,
  });
  const unclear = (cells: ScheduleReading['cells']) =>
    toDrafts(reading({ cells }), '2026-11-30')
      .sessions.filter((session) => session.unclear)
      .map((session) => session.date);

  it('marks a cell that is not in the column of its weekday', () => {
    const cells = [
      cell('12-07', 1),
      cell('12-08', 2),
      cell('12-12', 6),
      cell('12-16', 5),
    ];
    expect(unclear(cells)).toEqual(['2026-12-16']);
  });

  it('accepts a grid that starts on Sunday', () => {
    const cells = [cell('12-06', 1), cell('12-07', 2), cell('12-12', 7)];
    expect(unclear(cells)).toEqual([]);
  });

  it('marks a grouped entry that its calendar box does not confirm', () => {
    const grouped = entry({ dates: ['12-07', '12-09'] });
    const value = reading({ cells: [cell('12-07', 1)], entries: [grouped] });
    expect(toDrafts(value, '2026-11-30').sessions.map((s) => s.reason)).toEqual(
      [null, 'not found in its calendar box'],
    );
  });

  it('marks a weekly entry that no calendar box confirms', () => {
    const value = reading({
      month: 12,
      cells: [cell('12-07', 1)],
      entries: [entry({ weekdays: ['mon'] })],
    });
    expect(
      toDrafts(value, '2026-12-01').sessions.map((s) => [s.date, s.unclear]),
    ).toEqual([
      ['2026-12-07', false],
      ['2026-12-14', true],
      ['2026-12-21', true],
      ['2026-12-28', true],
    ]);
  });

  it('marks weekly Sessions of a dated entry beside day boxes too', () => {
    const value = reading({
      month: 12,
      cells: [cell('12-07', 1)],
      entries: [entry({ weekdays: ['mon'], dates: ['12-07'] })],
    });
    const sessions = toDrafts(value, '2026-12-01').sessions;
    expect(sessions.map((s) => [s.date, s.unclear])).toEqual([
      ['2026-12-07', false],
      ['2026-12-14', true],
      ['2026-12-21', true],
      ['2026-12-28', true],
    ]);
    expect(sessions[1].reason).toContain('listed both by date and by weekday');
  });

  it('marks nothing when the columns do not agree on a layout', () => {
    expect(unclear([cell('12-07', 1), cell('12-08', 5)])).toEqual([]);
  });
});

describe('combineReads', () => {
  const session = (date: string, title = 'Clay Night') => ({
    title,
    date,
    startTime: '18:00',
    unclear: false,
    reason: null,
  });
  const drafts = (...sessions: ReturnType<typeof session>[]) => ({
    sessions,
    titlesWithoutTime: [],
  });

  it('marks what only one read holds and keeps what both hold', () => {
    const combined = combineReads(
      drafts(session('2026-12-01', 'Clay Nights'), session('2026-12-02')),
      drafts(session('2026-12-01'), session('2026-12-03')),
    );
    expect(combined.sessions.map((s) => [s.date, s.unclear])).toEqual([
      ['2026-12-01', false],
      ['2026-12-02', true],
      ['2026-12-03', true],
    ]);
  });

  it('marks every Session when there is no second read', () => {
    const combined = combineReads(drafts(session('2026-12-01')), null);
    expect(combined.sessions[0].reason).toBe('not checked twice');
  });

  it('keeps an existing mark and its reason', () => {
    const marked = {
      ...session('2026-12-01'),
      unclear: true,
      reason: 'relative date',
    };
    const combined = combineReads(
      { sessions: [marked], titlesWithoutTime: [] },
      drafts(session('2026-12-01')),
    );
    expect(combined.sessions[0].reason).toBe('relative date');
  });
});

describe('combineReads marks and titles', () => {
  const session = (reason: string | null) => ({
    title: 'Clay Night',
    date: '2026-12-01',
    startTime: '18:00',
    unclear: reason !== null,
    reason,
  });

  it('marks a shared Session when only the second read marks it', () => {
    const combined = combineReads(
      { sessions: [session(null)], titlesWithoutTime: ['Kite Workshop'] },
      {
        sessions: [session('relative date')],
        titlesWithoutTime: ['Kite Workshops', 'Open Studio'],
      },
    );
    expect(combined.sessions).toEqual([session('relative date')]);
    expect(combined.titlesWithoutTime).toEqual([
      'Kite Workshop',
      'Open Studio',
    ]);
  });
});

describe('schedule reading helpers', () => {
  it('normalizes times, years and titles', () => {
    expect(['9.00', '12;00', '24:00', '7 pm'].map(normalizeTime)).toEqual([
      '09:00',
      '12:00',
      null,
      null,
    ]);
    expect([2569, 69, 26, 2026].map(toGregorianYear)).toEqual([
      2026, 2026, 2026, 2026,
    ]);
    expect(normalizeTitle('D.I.Y Kites & Ropes')).toBe(
      normalizeTitle('DIY Kite and Rope'),
    );
  });

  it('reads the am or pm that follows the start time', () => {
    const values = {
      '1:30 pm': '13:30',
      '12:00 am': '00:00',
      '12:30 p.m.': '12:30',
      '9.00am': '09:00',
      '13:00 pm': '13:00',
      '11:00 am - 1:00 pm': '11:00',
      '7:30 pm onwards': '19:30',
      '10.00 น. - 12.00 น.': '10:00',
      '13.00 น. เป็นต้นไป': '13:00',
      '7:00 pm เป็นต้นไป': '19:00',
      '18:00 Jam Night': '18:00',
    };
    expect(Object.keys(values).map(normalizeTime)).toEqual(
      Object.values(values),
    );
  });

  it('does not guess when am or pm only comes later, or is not possible', () => {
    const values = ['1:00-3:00 pm', '7-9 pm', '7:00 ถึง 9:00 pm', '14:00 am'];
    expect(values.map(normalizeTime)).toEqual([null, null, null, null]);
  });

  it('reads JSON inside a code fence and rejects other answers', () => {
    expect(parseScheduleReading('```json\n{"entries":[]}\n```')).toEqual(
      reading({}),
    );
    expect(parseScheduleReading('no schedule')).toBeNull();
    expect(parseScheduleReading('{"entries": 1}')).toBeNull();
  });

  it('cuts a tall image into overlapping strips, at most six', () => {
    expect(scheduleImageCrops(1000, 400)).toHaveLength(1);
    const crops = scheduleImageCrops(738, 1600);
    expect(crops).toHaveLength(6);
    expect(crops[1].top).toBe(0);
    expect(crops[5].top + crops[5].height).toBe(1600);
    expect(scheduleImageCrops(100, 1600)).toHaveLength(7);
    const second = scheduleGridCrops(1600);
    expect(second[0].top).toBe(0);
    expect(second[2].top + second[2].height).toBe(1600);
  });
});

describe('checkAgainstText', () => {
  const session = (date: string, startTime: string) => ({
    title: 'Clay Night',
    date,
    startTime,
    unclear: false,
    reason: null,
  });
  const check = (text: string, ...sessions: ReturnType<typeof session>[]) =>
    checkAgainstText({ sessions, titlesWithoutTime: [] }, text).sessions.map(
      (s) => s.reason,
    );
  const date = 'date does not match the text';
  const time = 'AM or PM not clear';

  it('marks a Session when a printed day/month date is missing', () => {
    const wrongMonth = session('2027-01-05', '14:00');
    const other = session('2027-01-27', '15:00');
    expect(check('5/2 14:00\n27 Jan 15:00', wrongMonth, other)).toEqual([
      date,
      null,
    ]);
    expect(check('5/2 14:00', session('2027-05-02', '14:00'))).toEqual([date]);
    expect(check('5/2/70 14:00', session('2027-02-05', '14:00'))).toEqual([
      null,
    ]);
    expect(
      check('5/1 and 5/2', session('2027-01-05', '14:00')),
      'a date the text also prints is not the misread one',
    ).toEqual([null]);
  });

  it('marks every Session at a bare hour, whatever day its line names', () => {
    const sessions = [
      session('2027-01-20', '14:00'),
      session('2027-01-05', '14:00'),
      session('2027-01-20', '14:30'),
    ];
    for (const text of ['Wed 20 Jan at 2\n5 Jan 14:00', 'เวลา 2']) {
      expect(check(text, ...sessions), text).toEqual([time, time, null]);
    }
  });

  it('leaves a time that says morning or evening', () => {
    const sessions = [session('2027-01-20', '14:00')];
    const clear = [
      'at 2 pm',
      'at 2-4pm',
      'at 2 in the afternoon',
      'at 14:00',
      'เวลา 2 น.',
      'at 2/7 Sukhumvit',
    ];
    for (const text of clear) {
      expect(check(text, ...sessions), text).toEqual([null]);
    }
  });

  it('marks every doubtful hour on every day', () => {
    const sessions = [
      session('2027-01-02', '14:00'),
      session('2027-01-09', '14:00'),
      session('2027-01-16', '14:00'),
      session('2027-01-21', '15:00'),
      session('2027-01-20', '19:00'),
    ];
    const at2 = [time, time, time, null, null];
    const at2and3 = [time, time, time, time, null];
    const cases: [string, (string | null)[]][] = [
      ['Every Saturday in January at 2, 2 hours, 900 baht', at2],
      ['at 2, 9 seats', at2],
      ['9-23 Jan every Saturday at 2', at2],
      ['2, 9, 16 Jan at 2', at2],
      ['Saturdays from 9 Jan at 2', at2],
      ['Saturdays at 2 until 30 Jan', at2],
      ['Book by 9 Jan, class at 2', at2],
      ['9 / 16 / 23 Jan at 2', at2],
      ['เริ่ม 9 ม.ค. เวลา 2', at2],
      ['20 Jan at 2 - 900 baht', at2],
      ['at 2 – 900 THB', at2],
      ['เวลา 2 - 900 บาท', at2],
      ['at 2 - 12 people max', at2],
      ['20 Jan at 2, 21 Jan at 3', at2and3],
      ['20 Jan at 2, 21 Jan 5 pm', at2],
      ['at 2 and 3', at2and3],
      ['Clay Night 20 Jan at 7', [null, null, null, null, time]],
      ['Good morning! Clay 20 Jan at 2', at2],
    ];
    for (const [text, reasons] of cases) {
      expect(check(text, ...sessions), text).toEqual(reasons);
    }
    expect(
      check('เวลา 2 คนละ 500 บาท', session('2027-01-09', '02:00')),
    ).toEqual([time]);
  });

  it('stays fast on a long hostile text', () => {
    const long = (value: string) =>
      value.repeat(Math.ceil(5000 / value.length)).slice(0, 5000);
    const gap = (value: string) => value.repeat(2400);
    const texts = [
      long(`บ่าย${gap(' ')}x at 2`),
      long(`at 2${gap(' ')}x`),
      long(`at 2 -${gap(' ')}x`),
      long(`5/2${gap(' ')}x`),
      long(' '),
      long('\n'),
      long('1'),
      long('1,'),
      long('1-'),
      long('1 , '),
      `at 2${long(',2')}`,
      long('at 2 '),
    ];
    const many = Array.from({ length: 300 }, (_, i) =>
      session(`2027-01-${String((i % 28) + 1).padStart(2, '0')}`, '14:00'),
    );
    const started = performance.now();
    for (const text of texts) check(text, ...many);
    // Seconds before the fix; the margin is for a slow runner
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('does not take a duration, a price or a clear time for a bare hour', () => {
    const sessions = [session('2027-01-20', '14:00')];
    const clear = [
      'เสาร์ 14.00 น. ใช้เวลา 2 ชั่วโมง',
      'ใช้เวลา 2-3 ชม.',
      '14:00 start, at 2,500 baht',
      'บ่าย เวลา 2',
      'in the evening at 7',
    ];
    for (const text of clear) {
      expect(check(text, ...sessions), text).toEqual([null]);
    }
  });

  it('marks a Session at another hour than the words give', () => {
    const at = (startTime: string) => session('2027-01-20', startTime);
    expect(check('เวลา 2 ทุ่ม', at('14:00'), at('20:00'))).toEqual([time, null]);
    expect(check('2 in the afternoon', at('02:00'), at('14:00'))).toEqual([
      time,
      null,
    ]);
  });

  it('checks every day of a day/month list or range', () => {
    const got = (text: string) =>
      check(
        text,
        session('2027-01-05', '10:00'),
        session('2027-01-06', '10:00'),
        session('2027-02-19', '10:00'),
      );
    expect(got('5, 12, 19/2')).toEqual([date, null, null]);
    expect(got('5-7/2')).toEqual([date, date, null]);
  });

  it('keeps an earlier reason and does not change the input', () => {
    const marked = {
      ...session('2027-01-20', '14:00'),
      unclear: true,
      reason: 'relative date',
    };
    expect(check('at 2', marked)).toEqual([`relative date, ${time}`]);
    expect(marked.reason).toBe('relative date');
  });
});

describe('scheduleSystemPrompt', () => {
  it('keeps a listed date on a closed weekday, within the input bound', () => {
    const prompt = scheduleSystemPrompt('2026-12-01');
    expect(prompt).toContain('A closed weekday never removes a date');
    // The bound allows 15,000 bytes of pasted text beside this
    const bytes = new TextEncoder().encode(
      prompt + JSON.stringify(SCHEDULE_READING_SCHEMA),
    ).length;
    expect(bytes).toBeLessThanOrEqual(SCHEDULE_MAX_INPUT_TOKENS - 15_000);
  });
});

describe('combineReads and weekday copies', () => {
  // A day box for 2 December (a Wednesday), and an entry that the model also gave a weekday.
  const cell = {
    date: '12-02',
    column: 3,
    title: 'Clay Night',
    times: ['18:30'],
    timeUnclear: false,
  };
  const plain = reading({ cells: [cell] });
  const copying = reading({
    cells: [cell],
    entries: [entry({ times: ['18:30'], dates: ['12-02'], weekdays: ['wed'] })],
  });
  const dates = (drafts: { sessions: { date: string }[] }) =>
    drafts.sessions.map((s) => s.date);
  const read = (value: ReturnType<typeof reading>) =>
    toDrafts(value, '2026-12-01');

  it('drops a weekday copy that only one read holds, from either read', () => {
    expect(dates(read(copying))).toContain('2026-12-09');
    expect(dates(combineReads(read(copying), read(plain)))).toEqual([
      '2026-12-02',
    ]);
    expect(dates(combineReads(read(plain), read(copying)))).toEqual([
      '2026-12-02',
    ]);
  });

  it('keeps a copy that both reads hold', () => {
    const both = combineReads(read(copying), read(copying));
    expect(dates(both)).toContain('2026-12-09');
  });

  it('keeps a weekly class that lists no dates', () => {
    const weekly = reading({
      cells: [cell],
      entries: [entry({ title: 'Glaze Day', weekdays: ['wed'] })],
    });
    const combined = combineReads(read(weekly), read(plain));
    expect(
      combined.sessions.filter((s) => s.title === 'Glaze Day').length,
    ).toBeGreaterThan(1);
  });

  it('keeps a Session that a box holds, or that another entry gives', () => {
    const boxedTwice = reading({
      cells: [cell, { ...cell, date: '12-09' }],
      entries: [
        entry({ times: ['18:30'], dates: ['12-02'], weekdays: ['wed'] }),
      ],
    });
    expect(dates(combineReads(read(boxedTwice), read(plain)))).toEqual([
      '2026-12-02',
      '2026-12-09',
    ]);
    const alsoWeekly = reading({
      cells: [cell],
      entries: [
        entry({ times: ['18:30'], dates: ['12-02'], weekdays: ['wed'] }),
        entry({ times: ['18:30'], weekdays: ['wed'] }),
      ],
    });
    expect(dates(combineReads(read(alsoWeekly), read(plain)))).toContain(
      '2026-12-09',
    );
  });

  it('drops nothing when the second read failed', () => {
    const first = read(copying);
    expect(dates(combineReads(first, null))).toEqual(dates(first));
  });
});
