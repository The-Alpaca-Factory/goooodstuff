import { applyFixedDatesTimes } from './scheduleGenerator';
import { normalizeTitle, type DraftSession } from './scheduleImport';

export const IMPORT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const IMPORT_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function checkImportFile(file: { type: string; size: number }) {
  if (!IMPORT_FILE_TYPES.includes(file.type)) return 'unsupported_type';
  return file.size > IMPORT_MAX_FILE_BYTES ? 'file_too_large' : null;
}

export interface ImportTitle {
  key: string;
  label: string;
}

export function importTitles(sessions: DraftSession[]): ImportTitle[] {
  const titles = new Map<string, string>();
  for (const { title } of sessions) {
    const key = normalizeTitle(title);
    if (!titles.has(key)) titles.set(key, title);
  }
  return [...titles].map(([key, label]) => ({ key, label }));
}

// The reasons the Worker sends (src/utils/scheduleImport.ts), as message keys
const REASONS = {
  'relative date': 'relativeDate',
  'year in the heading does not match the date': 'year',
  'listed both by date and by weekday': 'dateAndWeekday',
  'weekday does not match the date': 'weekday',
  'AM or PM not clear': 'amPm',
  'calendar column does not match the date': 'column',
  'not found in its calendar box': 'box',
  'not checked twice': 'once',
  'the two reads disagree': 'disagree',
} as const;

export type ImportReason = (typeof REASONS)[keyof typeof REASONS] | 'other';

export interface ImportRow {
  key: string;
  date: string;
  time: string;
  reasons: ImportReason[];
}

// One row per date and time: two spellings of one title must not list it twice
export function importRows(
  sessions: DraftSession[],
  picked: ReadonlySet<string>,
): ImportRow[] {
  const rows = new Map<string, ImportRow>();
  for (const session of sessions) {
    if (!picked.has(normalizeTitle(session.title))) continue;
    const key = `${session.date}|${session.startTime}`;
    const row = rows.get(key) ?? {
      key,
      date: session.date,
      time: session.startTime,
      reasons: [],
    };
    if (session.unclear) {
      for (const text of session.reason?.split(', ') ?? ['']) {
        const reason = REASONS[text as keyof typeof REASONS] ?? 'other';
        if (!row.reasons.includes(reason)) row.reasons.push(reason);
      }
    }
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// Import only adds: a time already in the form, or already started, is counted as skipped
export function addImportRows(
  sessionTimes: Record<string, string[]>,
  rows: readonly Pick<ImportRow, 'date' | 'time'>[],
  now: Date = new Date(),
) {
  let next = sessionTimes;
  let added = 0;
  for (const { date, time } of rows) {
    const past = Date.parse(`${date}T${time}:00+07:00`) <= now.getTime();
    if (past || next[date]?.includes(time)) continue;
    const merged = applyFixedDatesTimes(next, [date], [time]);
    if (merged[date]?.includes(time)) {
      next = merged;
      added += 1;
    }
  }
  return { sessionTimes: next, added, skipped: rows.length - added };
}
