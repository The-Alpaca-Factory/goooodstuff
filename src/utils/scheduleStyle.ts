export const FONT_CHOICES = [
  'classic',
  'clean',
  'modern',
  'bold',
  'round',
  'elegant',
  'hand',
  'playful',
] as const;
export type FontChoice = (typeof FONT_CHOICES)[number];

export type HexColor = `#${string}`;

export interface StyleColors {
  background: HexColor;
  ink: HexColor;
  highlight: HexColor;
}

// What is saved for a Studio
export interface ScheduleStyle {
  design: 'list' | 'calendar';
  photoPlace: 'top' | 'background';
  photoFade: number;
  noPhoto: boolean;
  titleSize: number;
  note: string;
  titleFont: FontChoice;
  bodyFont: FontChoice;
  // Null is the Goooodstuff look, which is light in the list and dark in the calendar
  colors: StyleColors | null;
  showNames: boolean;
  showPrices: boolean;
  showFull: boolean;
  timeFormat: 'dot' | 'colon' | 'ampm';
  dateStyle: 'plain' | 'block';
}

export const TITLE_SIZE = { min: 72, max: 160 };
export const MAX_NOTE = 50;
export const MAX_TITLE = 30;

export const DEFAULT_STYLE: ScheduleStyle = {
  design: 'list',
  photoPlace: 'top',
  photoFade: 50,
  noPhoto: false,
  titleSize: 116,
  note: '',
  titleFont: 'classic',
  bodyFont: 'clean',
  colors: null,
  showNames: true,
  showPrices: false,
  showFull: true,
  timeFormat: 'colon',
  dateStyle: 'plain',
};

// The --story-* tokens as values, for the color pickers and the contrast check
export const GOOOODSTUFF_COLORS: Record<ScheduleStyle['design'], StyleColors> =
  {
    list: { background: '#ffffff', ink: '#121318', highlight: '#3ef048' },
    calendar: { background: '#121318', ink: '#fcfcfc', highlight: '#3ef048' },
  };

export const colorsOf = (style: ScheduleStyle): StyleColors =>
  style.colors ?? GOOOODSTUFF_COLORS[style.design];

export type Look = Pick<
  ScheduleStyle,
  'titleFont' | 'bodyFont' | 'colors' | 'dateStyle'
>;

export const LOOK_NAMES = [
  'goooodstuff',
  'night',
  'clay',
  'garden',
  'sunny',
  'sweet',
] as const;
export type LookName = (typeof LOOK_NAMES)[number];

const look = (
  titleFont: FontChoice,
  bodyFont: FontChoice,
  [background, ink, highlight]: [HexColor, HexColor, HexColor],
): Look => ({
  titleFont,
  bodyFont,
  colors: { background, ink, highlight },
  dateStyle: 'block',
});

export const LOOKS: Record<LookName, Look> = {
  goooodstuff: {
    titleFont: DEFAULT_STYLE.titleFont,
    bodyFont: DEFAULT_STYLE.bodyFont,
    colors: null,
    dateStyle: DEFAULT_STYLE.dateStyle,
  },
  night: look('modern', 'modern', ['#121318', '#fcfcfc', '#3ef048']),
  clay: look('elegant', 'round', ['#f3e9dc', '#40241a', '#a63d1f']),
  garden: look('hand', 'clean', ['#e3efdc', '#17382a', '#2f7d4f']),
  sunny: look('bold', 'modern', ['#ffe066', '#3a0d0d', '#d62828']),
  sweet: look('playful', 'round', ['#ffe3ec', '#4a1230', '#c2255c']),
};

export function lookOf(style: ScheduleStyle): LookName | 'custom' {
  const same = (name: LookName) => {
    const { titleFont, bodyFont, colors, dateStyle } = LOOKS[name];
    return (
      style.titleFont === titleFont &&
      style.bodyFont === bodyFont &&
      style.dateStyle === dateStyle &&
      style.colors?.background === colors?.background &&
      style.colors?.ink === colors?.ink &&
      style.colors?.highlight === colors?.highlight
    );
  };
  return LOOK_NAMES.find(same) ?? 'custom';
}

// ---- Contrast

export const MIN_CONTRAST = 4.5;

const channels = (hex: HexColor) =>
  [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

function luminance(rgb: number[]): number {
  const [r, g, b] = rgb.map((value) => {
    const part = value / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: number[], b: number[]): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export const contrast = (a: HexColor, b: HexColor) =>
  ratio(channels(a), channels(b));

// The lowest contrast when `background` covers any photo with this alpha
export function contrastOverPhoto(
  color: HexColor,
  background: HexColor,
  alpha: number,
): number {
  const under = channels(background);
  return Math.min(
    ...[0, 255].map((photo) =>
      ratio(
        channels(color),
        under.map((value) => value * alpha + photo * (1 - alpha)),
      ),
    ),
  );
}

// Soft black or white where one is enough. Pure black covers the few colors in the middle.
export function readableOn(background: HexColor): HexColor {
  const best = (['#121318', '#ffffff'] as const).reduce((a, b) =>
    contrast(a, background) >= contrast(b, background) ? a : b,
  );
  return contrast(best, background) >= MIN_CONTRAST ? best : '#000000';
}

export function formatImageTime(
  time: string,
  format: ScheduleStyle['timeFormat'],
): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match || format === 'colon') return time;
  const [, hours, minutes] = match;
  if (format === 'dot') return `${hours}.${minutes}`;
  const hour = Number(hours);
  return `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'am' : 'pm'}`;
}

// ---- Reading a saved row

const isHex = (value: unknown): value is HexColor =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value);

function oneOf<T extends string>(
  value: unknown,
  options: readonly T[],
  fallback: T,
): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function within(
  value: unknown,
  { min, max }: { min: number; max: number },
  fallback: number,
): number {
  return Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max
    ? (value as number)
    : fallback;
}

const flag = (value: unknown, fallback: boolean) =>
  typeof value === 'boolean' ? value : fallback;

// An unknown or missing value gets the default, so an old or a newer style still works
export function parseScheduleStyle(
  row: Record<string, unknown>,
): ScheduleStyle {
  const { background, ink, highlight } = row;
  const d = DEFAULT_STYLE;
  return {
    design: oneOf(row.design, ['list', 'calendar'], d.design),
    photoPlace: oneOf(row.photo_place, ['top', 'background'], d.photoPlace),
    photoFade: within(row.photo_fade, { min: 0, max: 100 }, d.photoFade),
    noPhoto: flag(row.no_photo, d.noPhoto),
    titleSize: within(row.title_size, TITLE_SIZE, d.titleSize),
    note: typeof row.note === 'string' ? row.note.slice(0, MAX_NOTE) : d.note,
    titleFont: oneOf(row.title_font, FONT_CHOICES, d.titleFont),
    bodyFont: oneOf(row.body_font, FONT_CHOICES, d.bodyFont),
    colors:
      isHex(background) && isHex(ink) && isHex(highlight)
        ? { background, ink, highlight }
        : null,
    showNames: flag(row.show_names, d.showNames),
    showPrices: flag(row.show_prices, d.showPrices),
    showFull: flag(row.show_full, d.showFull),
    timeFormat: oneOf(row.time_format, ['dot', 'colon', 'ampm'], d.timeFormat),
    dateStyle: oneOf(row.date_style, ['plain', 'block'], d.dateStyle),
  };
}

export function scheduleStyleRow(style: ScheduleStyle) {
  return {
    design: style.design,
    photo_place: style.photoPlace,
    photo_fade: style.photoFade,
    no_photo: style.noPhoto,
    title_size: style.titleSize,
    note: style.note.trim(),
    title_font: style.titleFont,
    body_font: style.bodyFont,
    background: style.colors?.background ?? null,
    ink: style.colors?.ink ?? null,
    highlight: style.colors?.highlight ?? null,
    show_names: style.showNames,
    show_prices: style.showPrices,
    show_full: style.showFull,
    time_format: style.timeFormat,
    date_style: style.dateStyle,
  };
}
