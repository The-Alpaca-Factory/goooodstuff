import { normalizeTitle } from '../../shared/utils/scheduleImport';
import { describe, expect, it } from 'vitest';
import {
  readImportAnswer,
  type ScheduleImportAnswer,
} from '../../src/services/scheduleImportService';
import type { DraftSession } from '../../shared/utils/scheduleImport';
import {
  addImportRows,
  checkImportFile,
  dropPastSessions,
  importRows,
  importTitles,
  unusedWorkshops,
  usedTitles,
} from '../../src/utils/scheduleImportReview';

const session = (
  title: string,
  date: string,
  startTime: string,
  reason: string | null = null,
): DraftSession => ({
  title,
  date,
  startTime,
  unclear: reason !== null,
  reason,
});

const now = new Date('2027-01-05T12:00:00+07:00');

describe('the reasons the Worker gives', () => {
  it.each(['a reason from a newer Worker', null])(
    'asks to check the date for %s',
    (reason) => {
      const [row] = importRows(
        [
          {
            title: 'Clay',
            date: '2027-01-10',
            startTime: '10:00',
            unclear: true,
            reason,
          },
        ],
        new Set([normalizeTitle('Clay')]),
      );
      expect(row.reasons).toEqual(['other']);
    },
  );

  it('drops the Sessions of a reused result that have started', () => {
    const session = (startTime: string) => ({
      title: 'Clay',
      date: '2027-01-10',
      startTime,
      unclear: false,
      reason: null,
    });
    const result = dropPastSessions(
      {
        sessions: [session('10:00'), session('12:00')],
        titlesWithoutTime: [],
        pastDropped: 1,
      },
      new Date('2027-01-10T11:00:00+07:00'),
    );
    expect(result.sessions).toEqual([session('12:00')]);
    expect(result.pastDropped).toBe(2);
  });

  it('has its own message for each one', () => {
    const reasons = [
      'relative date',
      'year in the heading does not match the date',
      'listed both by date and by weekday',
      'weekday does not match the date',
      'AM or PM not clear',
      'calendar column does not match the date',
      'not found in its calendar box',
      'not checked twice',
      'the two reads disagree',
      'date is more than six months ahead',
    ];
    const [row] = importRows(
      [
        {
          title: 'Clay',
          date: '2027-01-10',
          startTime: '10:00',
          unclear: true,
          reason: reasons.join(', '),
        } as never,
      ],
      new Set([normalizeTitle('Clay')]),
    );
    expect(row.reasons).toHaveLength(reasons.length);
    expect(row.reasons).not.toContain('other');
  });
});

describe('adding imported dates', () => {
  it('only adds: the times already in the form stay', () => {
    const before = { '2027-01-09': ['09:00'], '2027-01-10': ['13:00'] };
    const result = addImportRows(
      before,
      [
        { date: '2027-01-09', time: '18:30' },
        { date: '2027-01-12', time: '10:00' },
      ],
      now,
    );
    expect(result).toEqual({
      sessionTimes: {
        '2027-01-09': ['09:00', '18:30'],
        '2027-01-10': ['13:00'],
        '2027-01-12': ['10:00'],
      },
      added: 2,
      skipped: 0,
    });
    expect(before).toEqual({
      '2027-01-09': ['09:00'],
      '2027-01-10': ['13:00'],
    });
  });

  it('skips and counts duplicates and past times', () => {
    const result = addImportRows(
      { '2027-01-09': ['09:00'] },
      [
        { date: '2027-01-09', time: '09:00' },
        { date: '2027-01-05', time: '11:59' },
        { date: '2027-01-05', time: '12:00' },
        { date: '2027-01-04', time: '18:00' },
        { date: '2027-01-05', time: '12:01' },
        { date: '2027-01-05', time: '12:01' },
      ],
      now,
    );
    expect(result.added).toBe(1);
    expect(result.skipped).toBe(5);
    expect(result.sessionTimes).toEqual({
      '2027-01-05': ['12:01'],
      '2027-01-09': ['09:00'],
    });
  });
});

describe('titles and rows', () => {
  const sessions = [
    session('Clay Night', '2027-01-09', '18:30'),
    session('clay nights', '2027-01-09', '18:30', 'AM or PM not clear'),
    session('clay nights', '2027-01-16', '18:30'),
    session(
      'Glaze Day',
      '2027-01-10',
      '10:00',
      'relative date, weekday does not match the date, something new',
    ),
  ];

  it('lists one title for spellings that only differ in case or plural', () => {
    expect(importTitles(sessions).map((title) => title.label)).toEqual([
      'Clay Night',
      'Glaze Day',
    ]);
  });

  it('joins several picked titles into one row per date and time', () => {
    const picked = new Set(importTitles(sessions).map((title) => title.key));
    const rows = importRows(sessions, picked);
    expect(rows.map((row) => [row.key, row.reasons])).toEqual([
      ['2027-01-09|18:30', ['amPm']],
      ['2027-01-10|10:00', ['relativeDate', 'weekday', 'other']],
      ['2027-01-16|18:30', []],
    ]);
  });

  it('shows only the picked titles', () => {
    const [clay] = importTitles(sessions);
    expect(importRows(sessions, new Set([clay.key]))).toHaveLength(2);
    expect(importRows(sessions, new Set())).toEqual([]);
  });
});

describe('the picture the Host chose', () => {
  it('refuses other types and files over 10 MB', () => {
    const file = (type: string, size = 1) => checkImportFile({ type, size });
    expect(file('image/jpeg', 10 * 1024 * 1024)).toBeNull();
    expect(file('image/webp')).toBeNull();
    expect(file('image/png', 10 * 1024 * 1024 + 1)).toBe('file_too_large');
    expect(file('image/gif')).toBe('unsupported_type');
  });
});

describe('the Worker answer', () => {
  const error = (status: number, body: object | null) => {
    const answer: ScheduleImportAnswer = readImportAnswer(
      status,
      body as never,
    );
    return answer.ok ? 'ok' : answer.error;
  };

  it('gives each refusal its own code', () => {
    for (const [status, code] of [
      [403, 'studio_not_approved'],
      [402, 'no_ai_credits'],
      [429, 'ai_day_limit'],
      [429, 'ai_minute_limit'],
      [429, 'ai_budget_exhausted'],
      [502, 'import_failed'],
      [502, 'too_many_dates'],
      [503, 'unavailable'],
      [400, 'invalid_input'],
      [400, 'unsupported_type'],
      [400, 'too_large'],
    ] as const) {
      expect(error(status, { ok: false, error: code })).toBe(code);
    }
    expect(error(401, { error: 'Authentication required' })).toBe('signed_out');
    expect(error(404, { error: 'Not found' })).toBe('off');
    expect(error(413, { error: 'Request body is too large' })).toBe(
      'too_large',
    );
    expect(error(429, { error: 'Too many requests' })).toBe('rate_limited');
    expect(error(500, { error: 'Internal error' })).toBe('unknown');
  });

  it('says nothing about the credit for an answer that is not JSON', () => {
    for (const status of [200, 429, 500, 503, 524]) {
      expect(readImportAnswer(status, null)).toStrictEqual({
        ok: false,
        error: 'import_failed',
      });
    }
  });

  it('keeps a credit count that the Worker could not settle as null', () => {
    expect(
      readImportAnswer(502, {
        error: 'import_failed',
        creditsLeft: null,
      }),
    ).toMatchObject({ creditsLeft: null });
  });

  it('reads an answer with no upcoming date as an outcome of its own', () => {
    for (const outcome of ['only_past', 'no_schedule'] as const) {
      expect(error(200, { ok: true, outcome, creditsLeft: 10 })).toBe(outcome);
    }
    expect(
      error(200, { ok: true, outcome: 'drafts', sessions: [] as never[] }),
    ).toBe('ok');
  });
});

describe('the workshops still to create', () => {
  const last = {
    sessions: [
      session('Clay Night', '2027-01-09', '18:30'),
      session('clay nights', '2027-01-16', '18:30'),
      session('Glaze Day', '2027-01-04', '10:00'),
      session('Glaze Day', '2027-01-10', '10:00'),
      session('Candle Lab', '2027-01-04', '10:00'),
    ],
    titlesWithoutTime: [] as string[],
    pastDropped: 0,
  };

  it('counts the dates of each title that has not started', () => {
    expect(
      unusedWorkshops(last, now).map(({ label, dates }) => [label, dates]),
    ).toEqual([
      ['Clay Night', 2],
      ['Glaze Day', 1],
    ]);
  });

  it('leaves out the titles in a saved Listing', () => {
    const [clay] = unusedWorkshops(last, now);
    expect(
      unusedWorkshops({ ...last, used: [clay.key] }, now).map((w) => w.label),
    ).toEqual(['Glaze Day']);
  });
});

describe('the titles a save used', () => {
  const imported = (keys: string[], date: string) => ({
    keys,
    added: [{ date, time: '18:30' }],
  });
  const saved = {
    title: 'Clay Night',
    sessionTimes: { '2027-01-16': ['18:30'] },
  };

  it('needs a date the import added, or the title from New Workshop', () => {
    const imports = [
      imported(['glazeday'], '2027-01-09'),
      imported(['candlelab'], '2027-01-16'),
      imported(['claynight'], '2027-01-09'),
    ];
    expect(usedTitles(imports, saved, false)).toEqual(['candlelab']);
    expect(usedTitles(imports, saved, true)).toEqual([
      'candlelab',
      'claynight',
    ]);
  });
});
