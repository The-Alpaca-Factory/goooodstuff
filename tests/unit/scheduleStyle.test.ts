import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  contrast,
  contrastOverPhoto,
  DEFAULT_STYLE,
  formatImageTime,
  GOOOODSTUFF_COLORS,
  LOOK_NAMES,
  lookOf,
  LOOKS,
  parseScheduleStyle,
  readableOn,
  scheduleStyleRow,
  type HexColor,
  type ScheduleStyle,
} from '../../src/utils/scheduleStyle';

const custom: ScheduleStyle = {
  ...DEFAULT_STYLE,
  ...LOOKS.clay,
  design: 'calendar',
  photoPlace: 'background',
  photoFade: 10,
  noPhoto: true,
  titleSize: 150,
  note: 'Glazing included',
  showNames: false,
  showPrices: true,
  showFull: false,
  timeFormat: 'ampm',
};

describe('the saved style (#864)', () => {
  it.each([DEFAULT_STYLE, custom])('reads back what it wrote', (style) => {
    expect(parseScheduleStyle(scheduleStyleRow(style))).toEqual(style);
  });

  it('gives an unknown, wrong or missing value its default', () => {
    expect(parseScheduleStyle({})).toEqual(DEFAULT_STYLE);
    expect(
      parseScheduleStyle({
        ...scheduleStyleRow(custom),
        design: 'poster',
        photo_place: null,
        photo_fade: 101,
        title_size: '150',
        title_font: 'comic',
        time_format: 7,
        show_full: 'no',
        ink: 'red',
      }),
    ).toEqual({
      ...custom,
      design: 'list',
      photoPlace: 'top',
      photoFade: 50,
      titleSize: 116,
      titleFont: 'classic',
      timeFormat: 'colon',
      showFull: true,
      colors: null,
    });
    expect(parseScheduleStyle({ note: 'x'.repeat(80) }).note).toHaveLength(50);
  });

  it('names a look, and calls any change to it custom', () => {
    for (const name of LOOK_NAMES) {
      const style = { ...custom, ...LOOKS[name] };
      expect(lookOf(style)).toBe(name);
      expect(lookOf({ ...style, bodyFont: 'bold' })).toBe('custom');
    }
  });

  it('uses the same colors as the --story tokens', () => {
    const css = readFileSync('src/index.css', 'utf8');
    const token = (name: string) =>
      new RegExp(`--story-${name}: (#[0-9a-f]{6});`).exec(css)?.[1];
    expect(GOOOODSTUFF_COLORS).toEqual({
      list: {
        background: token('background'),
        ink: token('ink'),
        highlight: token('brand'),
      },
      calendar: {
        background: token('ink'),
        ink: token('ink-foreground'),
        highlight: token('brand'),
      },
    });
  });
});

describe('contrast (#864)', () => {
  it('matches known values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    expect(contrastOverPhoto('#ffffff', '#121318', 1)).toBeCloseTo(
      contrast('#ffffff', '#121318'),
    );
  });

  it('finds a readable text color for any background', () => {
    const steps = [0, 51, 102, 119, 128, 153, 204, 255];
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const background = `#${hex(r)}${hex(g)}${hex(b)}` as HexColor;
          expect(
            contrast(readableOn(background), background),
            background,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('gives every look a readable text', () => {
    for (const { colors } of Object.values(LOOKS)) {
      if (!colors) continue;
      expect(contrast(colors.ink, colors.background)).toBeGreaterThan(4.5);
      // Also over the darkest and the lightest photo, at the fade it starts with
      expect(
        contrastOverPhoto(colors.ink, colors.background, 0.74),
      ).toBeGreaterThan(4.5);
    }
  });
});

it.each([
  ['19:30', '19.30', '7:30 pm'],
  ['00:05', '00.05', '12:05 am'],
  ['12:00', '12.00', '12:00 pm'],
  ['09:15', '09.15', '9:15 am'],
])('formats %s (#864)', (time, dot, ampm) => {
  expect(formatImageTime(time, 'colon')).toBe(time);
  expect(formatImageTime(time, 'dot')).toBe(dot);
  expect(formatImageTime(time, 'ampm')).toBe(ampm);
});
