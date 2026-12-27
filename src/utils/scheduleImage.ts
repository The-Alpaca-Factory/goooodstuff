import type { Language } from '../../shared/i18n/language';
import {
  formatDayMonth,
  formatDayRange,
  formatMonthName,
  formatWeekday,
  formatMonthShort,
  parseIsoDate,
  toIsoDate,
} from '../../shared/utils/format';
import type { ScheduleDay, ScheduleRange } from './scheduleText';
import { bodyFont, titleFont } from './scheduleImageFonts';
import {
  fitFont,
  fitLines,
  wrapText,
  type FontSpec,
  type Measure,
} from './scheduleImageText';
import {
  colorsOf,
  contrast,
  contrastOverPhoto,
  formatImageTime,
  MIN_CONTRAST,
  readableOn,
  type HexColor,
  type ScheduleStyle,
} from './scheduleStyle';

export type ScheduleImageDesign = 'list' | 'calendar';

export interface ScheduleImageInput {
  design: ScheduleImageDesign;
  style: ScheduleStyle;
  // Empty for the month or the dates
  title: string;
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

export type ImageColor = ColorToken | HexColor;

export type DrawOp =
  | { kind: 'photo'; x: number; y: number; width: number; height: number }
  | {
      // One color from top to bottom, with an alpha at each part of the height
      kind: 'shade';
      x: number;
      y: number;
      width: number;
      height: number;
      color: ImageColor;
      stops: [at: number, alpha: number][];
    }
  | {
      kind: 'rect';
      x: number;
      y: number;
      width: number;
      height: number;
      radius?: number;
      color: ImageColor;
      alpha?: number;
    }
  | {
      kind: 'text';
      text: string;
      x: number;
      // The middle of the line
      y: number;
      font: FontSpec;
      color: ImageColor;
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

const LOGO: FontSpec = { family: 'logo', weight: 700, size: 54 };
const STUDIO_PITCH = 52;
const FOOTER_TOP = BOTTOM - 70;
const LIST_PHOTO_HEIGHT = 640;
const PHOTO_RULE = 12;
const NOTE_SIZE = { from: 32, to: 20 };

// The alpha of the color over a photo at a fade of 0, 50 and 100. All keep 4.5:1 with white on a white photo.
const TOP_SHADE = {
  start: [0, 0.05, 0.45],
  title: [0.58, 0.62, 0.9],
  end: [0.8, 0.88, 0.97],
};
const FULL_SHADE = [0.58, 0.74, 0.95];

function shadeAt([low, middle, high]: number[], fade: number): number {
  return fade <= 50
    ? low + ((middle - low) * fade) / 50
    : middle + ((high - middle) * (fade - 50)) / 50;
}

interface Paint {
  background: ImageColor;
  text: ImageColor;
  // The Studio and the weekdays
  soft: ImageColor;
  title: ImageColor;
  logo: ImageColor;
  rule: { color: ImageColor; alpha?: number };
  highlight: ImageColor;
  onHighlight: ImageColor;
}

const photoOnTop = ({ design, style, photo }: ScheduleImageInput) =>
  photo !== null && design === 'list' && style.photoPlace === 'top';

const photoBehind = (input: ScheduleImageInput) =>
  input.photo !== null && !photoOnTop(input);

function paintOf(input: ScheduleImageInput): Paint {
  const { design, style } = input;
  const colors = colorsOf({ ...style, design });
  const behind = photoBehind(input);
  // A calendar has its title in the highlight color where that is easy to read
  const highlightTitle =
    design === 'calendar' &&
    (behind
      ? contrastOverPhoto(
          colors.highlight,
          colors.background,
          shadeAt(FULL_SHADE, style.photoFade),
        )
      : contrast(colors.highlight, colors.background)) >= MIN_CONTRAST;
  if (!style.colors) {
    const text = design === 'list' ? 'ink' : 'ink-foreground';
    return {
      background: design === 'list' ? 'background' : 'ink',
      text,
      soft: design === 'list' && !behind ? 'muted-foreground' : text,
      title: highlightTitle ? 'brand' : text,
      logo: text,
      rule: behind ? { color: text, alpha: 0.2 } : { color: 'border' },
      highlight: 'brand',
      onHighlight: 'brand-foreground',
    };
  }
  const { background, ink, highlight } = colors;
  return {
    background,
    text: ink,
    soft: ink,
    title: highlightTitle ? highlight : ink,
    logo:
      contrast(ink, background) >= MIN_CONTRAST ? ink : readableOn(background),
    rule: { color: ink, alpha: 0.2 },
    highlight,
    onHighlight: readableOn(highlight),
  };
}

function isWholeMonth(from: string, to: string): boolean {
  const [year, month] = from.split('-').map(Number);
  return (
    from.endsWith('-01') &&
    to === toIsoDate(year, month - 1, new Date(year, month, 0).getDate())
  );
}

export function periodTitle(
  from: string,
  to: string,
  language: Language,
): string {
  return isWholeMonth(from, to)
    ? formatMonthName(Number(from.slice(5, 7)) - 1, language)
    : formatDayRange(from, to, language);
}

interface Frame {
  title: FontSpec;
  studio: FontSpec;
  studioLines: string[];
  // The middle of the title and of the first Studio line, and where the header ends
  titleY: number;
  studioY: number;
  top: number;
}

// A title of the Host replaces the month, so the month moves to the Studio line
const headings = (input: ScheduleImageInput, period: string) => {
  const own = input.title.trim();
  return {
    title: own || period,
    studio: [own && period, input.studioName, input.neighborhood]
      .filter(Boolean)
      .join(' · '),
  };
};

function frame(
  input: ScheduleImageInput,
  measure: Measure,
  period: string,
): Frame {
  const title = titleFont(input.style.titleFont, input.style.titleSize);
  const studio = bodyFont(input.style.bodyFont, 600, 40);
  const studioLines = wrapText(
    measure,
    headings(input, period).studio,
    studio,
    CONTENT,
    3,
  );
  const studioHeight = studioLines.length * STUDIO_PITCH;
  // Thai vowels under the line need more room
  const below = /\u0E0E|\u0E0F|\u0E38|\u0E39/.test(
    headings(input, period).title,
  )
    ? Math.round(title.size * 0.14)
    : 0;
  const gap = title.size / 2 + 44 + below;
  // The header sits at the bottom of a photo at the top
  const onPhoto = photoOnTop(input);
  const titleY = onPhoto
    ? LIST_PHOTO_HEIGHT - studioHeight - gap
    : COVERED + title.size / 2;
  return {
    title,
    studio,
    studioLines,
    titleY,
    studioY: titleY + gap,
    top: onPhoto
      ? LIST_PHOTO_HEIGHT + PHOTO_RULE
      : titleY + title.size / 2 + 18 + below + studioHeight,
  };
}

function photoOps(input: ScheduleImageInput, titleTop: number): DrawOp[] {
  if (input.photo === null) return [];
  const onTop = photoOnTop(input);
  const area = {
    x: 0,
    y: 0,
    width: IMAGE_WIDTH,
    height: onTop ? LIST_PHOTO_HEIGHT : IMAGE_HEIGHT,
  };
  const at = (levels: number[]) => shadeAt(levels, input.style.photoFade);
  return [
    { kind: 'photo', ...area },
    {
      kind: 'shade',
      ...area,
      color: onTop ? 'ink' : paintOf(input).background,
      stops: onTop
        ? [
            [0, at(TOP_SHADE.start)],
            [titleTop / area.height, at(TOP_SHADE.title)],
            [1, at(TOP_SHADE.end)],
          ]
        : [
            [0, at(FULL_SHADE)],
            [1, at(FULL_SHADE)],
          ],
    },
  ];
}

function noteOps(input: ScheduleImageInput, measure: Measure): DrawOp[] {
  const note = input.style.note.trim();
  if (!note) return [];
  const { font, lines } = fitLines(
    measure,
    note,
    bodyFont(input.style.bodyFont, 600, NOTE_SIZE.from),
    CONTENT - measure('Goooodstuff', LOGO) - 48,
    2,
    NOTE_SIZE.to,
  );
  const pitch = font.size * 1.3;
  const half = ((lines.length - 1) * pitch + font.size) / 2;
  // Two lines move up a little, out of the part that Instagram covers
  const middle = Math.min((FOOTER_TOP + BOTTOM) / 2, BOTTOM - half);
  return lines.map((text, i) => ({
    kind: 'text',
    text,
    x: LEFT,
    y: middle + (i - (lines.length - 1) / 2) * pitch,
    font,
    color: paintOf(input).text,
  }));
}

function frameOps(
  input: ScheduleImageInput,
  measure: Measure,
  layout: Frame,
  period: string,
  mark: string,
): DrawOp[] {
  const paint = paintOf(input);
  const onTop = photoOnTop(input);
  const { title } = headings(input, period);
  const studioColor = onTop ? 'ink-foreground' : paint.soft;
  const ops: DrawOp[] = [
    {
      kind: 'rect',
      x: 0,
      y: 0,
      width: IMAGE_WIDTH,
      height: IMAGE_HEIGHT,
      color: paint.background,
    },
    ...photoOps(input, layout.titleY - layout.title.size / 2),
  ];
  if (input.design === 'list') {
    ops.push({
      kind: 'rect',
      x: 0,
      y: onTop ? LIST_PHOTO_HEIGHT : 0,
      width: IMAGE_WIDTH,
      height: onTop ? PHOTO_RULE : 26,
      color: paint.highlight,
    });
  }
  ops.push({
    kind: 'text',
    text: title,
    x: LEFT,
    y: layout.titleY,
    font: fitFont(measure, title, layout.title, CONTENT - (mark ? 130 : 0)),
    color: onTop ? 'ink-foreground' : paint.title,
  });
  if (mark) {
    ops.push({
      kind: 'text',
      text: mark,
      x: RIGHT,
      y: layout.titleY + 12,
      font: layout.studio,
      color: studioColor,
      align: 'right',
    });
  }
  layout.studioLines.forEach((text, i) =>
    ops.push({
      kind: 'text',
      text,
      x: LEFT,
      y: layout.studioY + i * STUDIO_PITCH,
      font: layout.studio,
      color: studioColor,
    }),
  );
  ops.push(...noteOps(input, measure), {
    kind: 'text',
    text: 'Goooodstuff',
    x: RIGHT,
    y: (FOOTER_TOP + BOTTOM) / 2,
    font: LOGO,
    color: paint.logo,
    align: 'right',
  });
  return ops;
}

function altText(
  input: ScheduleImageInput,
  period: string,
  mark: string,
  days: string[],
): string {
  const { title, studio } = headings(input, period);
  return [
    mark ? `${title} (${mark})` : title,
    studio,
    ...days,
    input.style.note.trim(),
  ]
    .filter(Boolean)
    .join('. ');
}

// ---- Day list

// Between the Studio line and the first day
const LIST_GAP = 36;
const DAY_PADDING = 16;
const DAY_BLOCK = 110;
const SESSION_GAP = 10;
const SESSION_PITCH = 46;
const WRAPPED_PITCH = 44;
const TIME_X = 236;
const TITLE_X = 367;
const DAY_X = 140;

interface Row {
  id: string;
  time: string;
  title: string;
  price: string;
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
  const { range, language, labels, days, style } = input;
  const period = periodTitle(range.from, range.to, language);
  const layout = frame(input, measure, period);
  const paint = paintOf(input);
  const weekdayFont = bodyFont(style.bodyFont, 600, 28);
  const timeFont = bodyFont(style.bodyFont, 700, 35);
  const sessionFont = bodyFont(style.bodyFont, 400, 35);
  const block = style.dateStyle === 'block';
  const numberFont = titleFont(style.titleFont, block ? 64 : 74);

  const sessions = days.flatMap((day) => day.sessions);
  const time = (value: string) => formatImageTime(value, style.timeFormat);
  // A long time, such as 10:30 pm, moves the names to the right
  const titleX = Math.max(
    TITLE_X,
    ...sessions.map((session) =>
      Math.ceil(TIME_X + measure(time(session.time), timeFont) + 24),
    ),
  );
  const blocks = days.map((day) => ({
    day,
    rows: day.sessions.map((session) => {
      const price = style.showPrices ? session.price : '';
      const title = style.showNames ? session.title : '';
      const full = session.full ? labels.full : '';
      return {
        id: session.id,
        time: time(session.time),
        title,
        price,
        full: session.full,
        lines: title
          ? wrapText(
              measure,
              title,
              sessionFont,
              RIGHT - titleX - (price ? measure(price, timeFont) + 24 : 0),
              3,
              full && `· ${full}`,
            )
          : [full],
      };
    }),
  }));
  const listTop = layout.top + LIST_GAP;
  const pages = paginate(blocks, FOOTER_TOP - 12 - listTop);
  // A day number alone is not enough when the dates cross months
  const showMonth = range.from.slice(0, 7) !== range.to.slice(0, 7);
  // A photo or a color behind the text needs a stronger one than white
  const fullAlpha = photoBehind(input) || style.colors ? 0.6 : 0.45;

  return pages.map((page, index) => {
    const mark = pages.length > 1 ? `${index + 1}/${pages.length}` : '';
    const ops = frameOps(input, measure, layout, period, mark);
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
        ...paint.rule,
      });
      if (block) {
        ops.push({
          kind: 'rect',
          x: LEFT,
          y: content,
          width: (DAY_X - LEFT) * 2,
          height: DAY_BLOCK,
          radius: 24,
          color: paint.highlight,
        });
      }
      const date = parseIsoDate(day.dateIso)!;
      const weekday = [
        formatWeekday(date.getDay(), language),
        ...(showMonth ? [formatMonthShort(date.getMonth(), language)] : []),
      ].join(' · ');
      ops.push(
        {
          kind: 'text',
          text: weekday,
          x: DAY_X,
          y: content + (block ? 26 : 18),
          font: fitFont(measure, weekday, weekdayFont, block ? 104 : 140),
          color: block ? paint.onHighlight : paint.soft,
          align: 'center',
        },
        {
          kind: 'text',
          text: String(date.getDate()),
          x: DAY_X,
          y: content + 73,
          font: numberFont,
          color: block ? paint.onHighlight : paint.text,
          align: 'center',
        },
      );
      let line =
        content +
        (height - 2 - DAY_PADDING * 2 - sessionsHeight(rows)) / 2 +
        SESSION_PITCH / 2;
      for (const row of rows) {
        const alpha = row.full ? fullAlpha : 1;
        ops.push({
          kind: 'text',
          text: row.time,
          x: TIME_X,
          y: line,
          font: timeFont,
          color: paint.text,
          alpha,
        });
        row.lines.forEach((text, i) =>
          ops.push({
            kind: 'text',
            text,
            x: titleX,
            y: line + i * WRAPPED_PITCH,
            font: sessionFont,
            color: paint.text,
            alpha,
          }),
        );
        if (row.price) {
          ops.push({
            kind: 'text',
            text: row.price,
            x: RIGHT,
            y: line,
            font: timeFont,
            color: paint.text,
            alpha,
            align: 'right',
          });
        }
        line += rowHeight(row) + SESSION_GAP;
      }
      y += height;
    }
    return {
      ops,
      alt: altText(
        input,
        period,
        mark,
        page.map(
          ({ day, rows }) =>
            `${day.label}: ${rows
              .map((row) =>
                [row.time, row.title, row.price, row.full && `(${labels.full})`]
                  .filter(Boolean)
                  .join(' '),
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

// Faded, but still readable on the color of the cell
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
  const { range, language, labels, style } = input;
  const [year, month] = monthKey.split('-').map(Number);
  const lastDate = new Date(year, month, 0).getDate();
  const first = toIsoDate(year, month - 1, 1);
  const last = toIsoDate(year, month - 1, lastDate);
  const period = periodTitle(
    range.from > first ? range.from : first,
    range.to < last ? range.to : last,
    language,
  );
  const layout = frame(input, measure, period);
  const paint = paintOf(input);
  const ops = frameOps(input, measure, layout, period, '');
  const numberFont = titleFont(style.titleFont, 50);
  const timeFont = bodyFont(style.bodyFont, 700, 26);

  const offset = new Date(year, month - 1, 1).getDay();
  const rows = Math.ceil((offset + lastDate) / 7);
  const gridTop = layout.top + 88;
  const height = Math.min(
    CELL_HEIGHT,
    Math.floor((FOOTER_TOP - 24 - gridTop - CELL_GAP * (rows - 1)) / rows),
  );
  // A photo or a color needs stronger text and cells than plain black
  const dim =
    input.photo !== null
      ? { cell: 0.13, text: 0.86, outside: 0.72 }
      : style.colors
        ? { cell: 0.1, text: 0.8, outside: 0.4 }
        : { cell: 0.07, text: 0.52, outside: 0.2 };
  const columnX = (column: number) => LEFT + column * (CELL_WIDTH + CELL_GAP);

  for (let column = 0; column < 7; column += 1) {
    ops.push({
      kind: 'text',
      text: formatWeekday(column, language),
      x: columnX(column) + CELL_WIDTH / 2,
      y: layout.top + 61,
      font: bodyFont(style.bodyFont, 600, 26),
      color: paint.text,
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
        color: day ? paint.highlight : paint.text,
        alpha: day ? 1 : dim.cell,
      });
    }
    ops.push({
      kind: 'text',
      text: String(date),
      x: center,
      y: y + 37,
      font: numberFont,
      color: day ? paint.onHighlight : paint.text,
      alpha: day ? 1 : inRange ? dim.text : dim.outside,
      align: 'center',
    });
    if (!day) continue;
    const lines = cellLines(
      day.sessions.map((session) => ({
        ...session,
        time: formatImageTime(session.time, style.timeFormat),
      })),
      maxLines,
      labels,
    );
    // Three lines start higher and sit closer, to stay inside the cell
    const [start, pitch] = lines.length > 2 ? [84, 35] : [87, 42];
    lines.forEach(({ text, full, struck }, i) => {
      const font = fitFont(measure, text, timeFont, CELL_WIDTH - 8);
      const middle = y + start + i * pitch;
      ops.push({
        kind: 'text',
        text,
        x: center,
        y: middle,
        font,
        color: paint.onHighlight,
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
        color: paint.onHighlight,
        alpha: FULL_ALPHA,
      });
    });
    sessionIds.push(...day.sessions.map((session) => session.id));
    altDays.push(
      `${formatDayMonth(iso, language)}: ${day.sessions
        .map(
          (session) =>
            `${formatImageTime(session.time, style.timeFormat)}${session.full ? ` (${labels.full})` : ''}`,
        )
        .join(', ')}`,
    );
  }

  return { ops, alt: altText(input, period, '', altDays), sessionIds };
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
