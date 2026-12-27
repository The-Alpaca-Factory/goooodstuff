import type { ScheduleReader } from './reader';

const DAY_MS = 86_400_000;

type StubInputs = {
  messages: { content: unknown }[];
};

// Local and E2E only: a canned model answer, so the real parsing and settling code runs.
// The case comes from the X-Stub-Schedule header, else from "stub:<case>" in the text.
export function stubReader(headerCode: string | null): ScheduleReader {
  return async (_model, inputs) => {
    const [system, user] = (inputs as StubInputs).messages;
    const text = typeof user.content === 'string' ? user.content : '';
    const code = headerCode ?? /stub:([a-z]+)/.exec(text)?.[1] ?? 'drafts';
    if (code === 'fail') throw new Error('stub failure');
    const today = /Today is (\d{4}-\d{2}-\d{2})/.exec(String(system.content));
    const day = (offset: number) =>
      new Date(Date.parse(today?.[1] ?? '') + offset * DAY_MS)
        .toISOString()
        .slice(0, 10);
    const entry = (title: string, date: string, time: string) => ({
      title,
      times: [time],
      dates: [date],
      weekdays: [],
      timeUnclear: false,
    });
    const entries = {
      drafts: [
        entry('Stub Clay Night', day(1), '18:30'),
        entry('Stub Clay Night', day(2), '10:00'),
      ],
      // Several workshops, for the pick step of New Workshop
      classes: [
        entry('Stub Candle Making', day(1), '13:00'),
        entry('Stub Candle Making', day(8), '13:00'),
        entry('Stub Clay Night', day(2), '18:30'),
        entry('Stub Tufting Basics', day(3), '17:00'),
      ],
      past: [entry('Stub Clay Night', day(-3), '18:30')],
      none: [],
    }[code];
    const content = entries
      ? JSON.stringify({
          month: null,
          year: null,
          entries,
          cells: [],
          closed: [],
          titlesWithoutTime: code === 'drafts' ? ['Stub Open Studio'] : [],
        })
      : 'not json';
    return {
      choices: [{ message: { content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1_000, completion_tokens: 200 },
    };
  };
}
