import type { Language } from '../i18n/language';
import {
  formatDayMonth,
  formatDayRange,
  formatMonthName,
  formatWeekday,
  formatMonthShort,
  parseIsoDate,
  toIsoDate,
} from './format';
import type { ScheduleDay, ScheduleRange } from './scheduleText';
import {
  fitFont,
  wrapText,
  type FontSpec,
  type Measure,
} from './scheduleImageText';

export type ScheduleImageDesign = 'list' | 'calendar';

export interface ScheduleImageInput {
  design: ScheduleImageDesign;
  studioName: string;
  neighborhood: string;
  // The address of the photo, or null for none
  photo: string | null;
  range: ScheduleRange;
  days: ScheduleDay[];
  language: Language;
  // `more` has # where the number goes
  labels: { full: string; more: string };
}

// The --story-* tokens of src/index.css
export type ColorToken =
  | 'background'
  | 'ink'
  | 'ink-foreground'
  | 'brand'
  | 'brand-foreground'
  | 'muted-foreground'
  | 'border';

export type DrawOp =
  | { kind: 'photo'; x: number; y: number; width: number; height: number }
  | {
      // One color from top to bottom, with an alpha at each part of the height
      kind: 'shade';
      x: number;
      y: number;
      width: number;
      height: number;
      color: ColorToken;
      stops: [at: number, alpha: number][];
    }
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      radius?: number;
      color: ColorToken;
      alpha?: number;
    }
  | {
      kind: 'text';
      text: string;
      x: number;
      // The middle of the line
      y: number;
      font: FontSpec;
      color: ColorToken;
      alpha?: number;
      align?: 'left' | 'center' | 'right';
    };

export interface ImagePage {
  ops: DrawOp[];
  // The text alternative of the image
  alt: string;
  sessionIds: string[];
}

export const IMAGE_WIDTH = 1080;
export const IMAGE_HEIGHT = 1920;
// Instagram covers this much at the top and at the bottom
export const COVERED = 230;

const LEFT = 80;
const RIGHT = IMAGE_WIDTH - LEFT;
const CONTENT = RIGHT - LEFT;
const BOTTOM = IMAGE_HEIGHT - COVERED;

const TITLE: FontSpec = { family: 'display', weight: 400, size: 116 };
const STUDIO: FontSpec = { family: 'sans', weight: 600, size: 40 };
const LOGO: FontSpec = { family: 'logo', weight: 700, size: 54 };
const STUDIO_PITCH = 52;
const FOOTER_TOP = BOTTOM - 70;
// The title and the first Studio line, from middle to middle
const TITLE_GAP = 102;
const LIST_PHOTO_HEIGHT = 640;
const PHOTO_RULE = 12;
// Dark enough for 4.5:1 with white, or with the brand color, on a white photo
const TEXT_SHADE = 0.62;
const CALENDAR_SHADE = 0.74;

interface Theme {
  background: ColorToken;
  title: ColorToken;
  studio: ColorToken;
  footer: ColorToken;
}

const THEMES: Record<ScheduleImageDesign, Theme> = {
  list: {
    background: 'background',
    title: 'ink',
    studio: 'muted-foreground',
    footer: 'ink',
  },
  calendar: {
    background: 'ink',
    title: 'brand',
    studio: 'ink-foreground',
    footer: 'ink-foreground',
  },
};

function isWholeMonth(from: string, to: string): boolean {
  const [year, month] = from.split('-').map(Number);
  return (
    from.endsWith('-01') &&
    to === toIsoDate(year, month - 1, new Date(year, month, 0).getDate())
  );
}

function periodTitle(from: string, to: string, language: Language): string {
  return isWholeMonth(from, to)
    ? formatMonthName(Number(from.slice(5, 7)) - 1, language)
    : formatDayRange(from, to, language);
}

interface Frame {
  studioLines: string[];
  // The middle of the title, and where the header ends
  titleY: number;
  top: number;
}

function frame(input: ScheduleImageInput, measure: Measure): Frame {
  const studio = [input.studioName, input.neighborhood]
    .filter(Boolean)
    .join(' · ');
  const studioLines = wrapText(measure, studio, STUDIO, CONTENT, 3);
  // The header sits at the bottom of a list photo
  const onPhoto = input.design === 'list' && input.photo !== null;
  const titleY = onPhoto
    ? LIST_PHOTO_HEIGHT - studioLines.length * STUDIO_PITCH - TITLE_GAP
    : 288;
  return {
    studioLines,
    titleY,
    top: onPhoto
      ? LIST_PHOTO_HEIGHT + PHOTO_RULE
      : 364 + studioLines.length * STUDIO_PITCH,
  };
}

function frameOps(
  input: ScheduleImageInput,
  measure: Measure,
  { studioLines, titleY }: Frame,
  title: string,
  mark: string,
): DrawOp[] {
  const listPhoto = input.design === 'list' && input.photo !== null;
  const theme: Theme = listPhoto
    ? { ...THEMES.list, title: 'ink-foreground', studio: 'ink-foreground' }
    : THEMES[input.design];
  const ops: DrawOp[] = [
    {
      kind: 'rect',
      x: 0,
      y: 0,
      width: IMAGE_WIDTH,
      height: IMAGE_HEIGHT,
      color: theme.background,
    },
  ];
  if (input.photo !== null) {
    const area = {
      x: 0,
      y: 0,
      width: IMAGE_WIDTH,
      height: listPhoto ? LIST_PHOTO_HEIGHT : IMAGE_HEIGHT,
    };
    const titleTop = (titleY - TITLE.size / 2) / area.height;
    ops.push(
      { kind: 'photo', ...area },
      {
        kind: 'shade',
        ...area,
        color: 'ink',
        stops: listPhoto
          ? [
              [0, 0.05],
              [titleTop, TEXT_SHADE],
              [1, 0.88],
            ]
          : [
              [0, CALENDAR_SHADE],
              [1, CALENDAR_SHADE],
            ],
      },
    );
  }
  if (input.design === 'list') {
    ops.push({
      kind: 'rect',
      x: 0,
      y: listPhoto ? LIST_PHOTO_HEIGHT : 0,
      width: IMAGE_WIDTH,
      height: listPhoto ? PHOTO_RULE : 26,
      color: 'brand',
    });
  }
  ops.push({
    kind: 'text',
    text: title,
    x: LEFT,
    y: titleY,
    font: fitFont(measure, title, TITLE, CONTENT - (mark ? 130 : 0)),
    color: theme.title,
  });
  if (mark) {
    ops.push({
      kind: 'text',
      text: mark,
      x: RIGHT,
      y: titleY + 12,
      font: STUDIO,
      color: theme.studio,
      align: 'right',
    });
  }
  studioLines.forEach((text, i) =>
    ops.push({
      kind: 'text',
      text,
      x: LEFT,
      y: titleY + TITLE_GAP + i * STUDIO_PITCH,
      font: STUDIO,
      color: theme.studio,
    }),
  );
  ops.push({
    kind: 'text',
    text: 'Goooodstuff',
    x: RIGHT,
    y: (FOOTER_TOP + BOTTOM) / 2,
    font: LOGO,
    color: theme.footer,
    align: 'right',
  });
  return ops;
}

function altText(
  input: ScheduleImageInput,
  title: string,
  days: string[],
): string {
  return [
    title,
    [input.studioName, input.neighborhood].filter(Boolean).join(' · '),
    ...days,
  ].join('. ');
}

// ---- Day list

// Between the Studio line and the first day
const LIST_GAP = 36;
const DAY_PADDING = 16;
const DAY_BLOCK = 110;
const SESSION_GAP = 10;
const SESSION_PITCH = 46;
const WRAPPED_PITCH = 44;
const TITLE_X = 367;
const WEEKDAY: FontSpec = { family: 'sans', weight: 600, size: 28 };
const DAY_NUMBER: FontSpec = { family: 'display', weight: 400, size: 74 };
const TIME: FontSpec = { family: 'sans', weight: 700, size: 35 };
const SESSION: FontSpec = { family: 'sans', weight: 400, size: 35 };

interface Row {
  id: string;
  time: string;
  title: string;
  lines: string[];
  full: boolean;
}

interface Block {
  day: ScheduleDay;
  rows: Row[];
}

const rowHeight = (row: Row) =>
  SESSION_PITCH + (row.lines.length - 1) * WRAPPED_PITCH;

const sessionsHeight = (rows: Row[]) =>
  rows.reduce((sum, row) => sum + rowHeight(row), 0) +
  SESSION_GAP * (rows.length - 1);

// The top rule, the padding and the taller of the date and the Sessions
const blockHeight = (rows: Row[]) =>
  2 + DAY_PADDING * 2 + Math.max(DAY_BLOCK, sessionsHeight(rows));

// A day moves whole to the next image, and splits only when no image can hold it
function paginate(blocks: Block[], space: number): Block[][] {
  const pages: Block[][] = [[]];
  let used = 0;
  const next = () => {
    pages.push([]);
    used = 0;
  };
  for (const block of blocks) {
    let { rows } = block;
    if (used > 0 && used + blockHeight(rows) > space) next();
    while (blockHeight(rows) > space - used && rows.length > 1) {
      let count = 1;
      while (blockHeight(rows.slice(0, count + 1)) <= space - used) count += 1;
      pages[pages.length - 1].push({ ...block, rows: rows.slice(0, count) });
      rows = rows.slice(count);
      next();
    }
    pages[pages.length - 1].push({ ...block, rows });
    used += blockHeight(rows);
  }
  return pages;
}

function listPages(input: ScheduleImageInput, measure: Measure): ImagePage[] {
  const { range, language, labels, days } = input;
  const layout = frame(input, measure);
  const blocks = days.map((day) => ({
    day,
    rows: day.sessions.map((session) => ({
      id: session.id,
      time: session.time,
      title: session.title,
      full: session.full,
      lines: wrapText(
        measure,
        session.title,
        SESSION,
        RIGHT - TITLE_X,
        3,
        session.full ? `· ${labels.full}` : '',
      ),
    })),
  }));
  const listTop = layout.top + LIST_GAP;
  const pages = paginate(blocks, FOOTER_TOP - 12 - listTop);
  const title = periodTitle(range.from, range.to, language);
  // A day number alone is not enough when the dates cross months
  const showMonth = range.from.slice(0, 7) !== range.to.slice(0, 7);

  return pages.map((page, index) => {
    const mark = pages.length > 1 ? `${index + 1}/${pages.length}` : '';
    const ops = frameOps(input, measure, layout, title, mark);
    let y = listTop;
    for (const { day, rows } of page) {
      const height = blockHeight(rows);
      const content = y + 2 + DAY_PADDING;
      ops.push({
        kind: 'rect',
        x: LEFT,
        y,
        width: CONTENT,
        height: 2,
        color: 'border',
      });
      const date = parseIsoDate(day.dateIso)!;
      const weekday = [
        formatWeekday(date.getDay(), language),
        ...(showMonth ? [formatMonthShort(date.getMonth(), language)] : []),
      ].join(' · ');
      ops.push(
        {
          kind: 'text',
          text: weekday,
          x: 140,
          y: content + 18,
          font: fitFont(measure, weekday, WEEKDAY, 140),
          color: 'muted-foreground',
          align: 'center',
        },
        {
          kind: 'text',
          text: String(date.getDate()),
          x: 140,
          y: content + 73,
          font: DAY_NUMBER,
          color: 'ink',
          align: 'center',
        },
      );
      let line =
        content +
        (height - 2 - DAY_PADDING * 2 - sessionsHeight(rows)) / 2 +
        SESSION_PITCH / 2;
      for (const row of rows) {
        const alpha = row.full ? 0.45 : 1;
        ops.push({
          kind: 'text',
          text: row.time,
          x: 236,
          y: line,
          font: TIME,
          color: 'ink',
          alpha,
        });
        row.lines.forEach((text, i) =>
          ops.push({
            kind: 'text',
            text,
            x: TITLE_X,
            y: line + i * WRAPPED_PITCH,
            font: SESSION,
            color: 'ink',
            alpha,
          }),
        );
        line += rowHeight(row) + SESSION_GAP;
      }
      y += height;
    }
    return {
      ops,
      alt: altText(
        input,
        mark ? `${title} (${mark})` : title,
        page.map(
          ({ day, rows }) =>
            `${day.label}: ${rows
              .map(
                (row) =>
                  `${row.time} ${row.title}${row.full ? ` (${labels.full})` : ''}`,
              )
              .join(', ')}`,
        ),
      ),
      sessionIds: page.flatMap(({ rows }) => rows.map((row) => row.id)),
    };
  });
}

// ---- Month calendar

const CELL_GAP = 10;
const CELL_WIDTH = (CONTENT - CELL_GAP * 6) / 7;
const CELL_HEIGHT = 182;
const WEEKDAY_HEAD: FontSpec = { family: 'sans', weight: 600, size: 26 };
const CELL_NUMBER: FontSpec = { family: 'display', weight: 400, size: 50 };
const CELL_TIME: FontSpec = { family: 'sans', weight: 700, size: 26 };

// Faded, but still readable on the green of the cell
const FULL_ALPHA = 0.6;

export interface CellLine {
  text: string;
  // Faded, and a time is also crossed out
  full: boolean;
  struck: boolean;
}

// One line for each time, and the last one counts the times that do not fit
export function cellLines(
  sessions: ScheduleDay['sessions'],
  maxLines: number,
  labels: ScheduleImageInput['labels'],
): CellLine[] {
  const times = new Map<string, boolean>();
  for (const { time, full } of sessions) {
    times.set(time, full && (times.get(time) ?? true));
  }
  if ([...times.values()].every(Boolean)) {
    return [{ text: labels.full, full: true, struck: false }];
  }
  const lines = [...times].map(([time, full]) => ({
    text: time,
    full,
    struck: full,
  }));
  if (lines.length <= maxLines) return lines;
  const shown = lines.slice(0, maxLines - 1);
  const count = String(lines.length - shown.length);
  return [
    ...shown,
    { text: labels.more.replace('#', count), full: false, struck: false },
  ];
}

function monthsOf({ from, to }: ScheduleRange): string[] {
  const months: string[] = [];
  let [year, month] = from.split('-').map(Number);
  for (;;) {
    const key = toIsoDate(year, month - 1, 1).slice(0, 7);
    if (key > to.slice(0, 7)) return months;
    months.push(key);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
}

function calendarPage(
  input: ScheduleImageInput,
  measure: Measure,
  monthKey: string,
): ImagePage {
  const { range, language, labels } = input;
  const [year, month] = monthKey.split('-').map(Number);
  const lastDate = new Date(year, month, 0).getDate();
  const first = toIsoDate(year, month - 1, 1);
  const last = toIsoDate(year, month - 1, lastDate);
  const title = periodTitle(
    range.from > first ? range.from : first,
    range.to < last ? range.to : last,
    language,
  );
  const layout = frame(input, measure);
  const ops = frameOps(input, measure, layout, title, '');

  const offset = new Date(year, month - 1, 1).getDay();
  const rows = Math.ceil((offset + lastDate) / 7);
  const gridTop = layout.top + 88;
  const height = Math.min(
    CELL_HEIGHT,
    Math.floor((FOOTER_TOP - 24 - gridTop - CELL_GAP * (rows - 1)) / rows),
  );
  // A photo needs lighter text and cells than plain black
  const dim =
    input.photo === null
      ? { cell: 0.07, text: 0.52, outside: 0.2 }
      : { cell: 0.13, text: 0.86, outside: 0.72 };
  const columnX = (column: number) => LEFT + column * (CELL_WIDTH + CELL_GAP);

  for (let column = 0; column < 7; column += 1) {
    ops.push({
      kind: 'text',
      text: formatWeekday(column, language),
      x: columnX(column) + CELL_WIDTH / 2,
      y: layout.top + 61,
      font: WEEKDAY_HEAD,
      color: 'ink-foreground',
      alpha: dim.text,
      align: 'center',
    });
  }

  const days = new Map(input.days.map((day) => [day.dateIso, day]));
  const sessionIds: string[] = [];
  const altDays: string[] = [];
  const maxLines = Math.floor((height - 60) / 37);

  for (let date = 1; date <= lastDate; date += 1) {
    const iso = toIsoDate(year, month - 1, date);
    const column = (offset + date - 1) % 7;
    const x = columnX(column);
    const y =
      gridTop + Math.floor((offset + date - 1) / 7) * (height + CELL_GAP);
    const center = x + CELL_WIDTH / 2;
    const inRange = iso >= range.from && iso <= range.to;
    const day = inRange ? days.get(iso) : undefined;
    if (inRange) {
      ops.push({
        kind: 'rect',
        x,
        y,
        width: CELL_WIDTH,
        height,
        radius: 20,
        color: day ? 'brand' : 'ink-foreground',
        alpha: day ? 1 : dim.cell,
      });
    }
    ops.push({
      kind: 'text',
      text: String(date),
      x: center,
      y: y + 37,
      font: CELL_NUMBER,
      color: day ? 'brand-foreground' : 'ink-foreground',
      alpha: day ? 1 : inRange ? dim.text : dim.outside,
      align: 'center',
    });
    if (!day) continue;
    const lines = cellLines(day.sessions, maxLines, labels);
    // Three lines start higher and sit closer, to stay inside the cell
    const [start, pitch] = lines.length > 2 ? [84, 35] : [87, 42];
    lines.forEach(({ text, full, struck }, i) => {
      const font = fitFont(measure, text, CELL_TIME, CELL_WIDTH - 8);
      const middle = y + start + i * pitch;
      ops.push({
        kind: 'text',
        text,
        x: center,
        y: middle,
        font,
        color: 'brand-foreground',
        alpha: full ? FULL_ALPHA : 1,
        align: 'center',
      });
      if (!struck) return;
      const width = measure(text, font) + 8;
      ops.push({
        kind: 'rect',
        x: center - width / 2,
        y: middle - 1.5,
        width,
        height: 3,
        color: 'brand-foreground',
        alpha: FULL_ALPHA,
      });
    });
    sessionIds.push(...day.sessions.map((session) => session.id));
    altDays.push(
      `${formatDayMonth(iso, language)}: ${day.sessions
        .map(
          (session) =>
            `${session.time}${session.full ? ` (${labels.full})` : ''}`,
        )
        .join(', ')}`,
    );
  }

  return { ops, alt: altText(input, title, altDays), sessionIds };
}

// What goes on each image; no Sessions gives no image
export function layoutScheduleImages(
  input: ScheduleImageInput,
  measure: Measure,
): ImagePage[] {
  if (input.days.length === 0) return [];
  return input.design === 'list'
    ? listPages(input, measure)
    : monthsOf(input.range).map((month) => calendarPage(input, measure, month));
}
