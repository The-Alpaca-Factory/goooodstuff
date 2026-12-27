import { describe, expect, it } from 'vitest';
import {
  cellLines,
  COVERED,
  IMAGE_HEIGHT,
  layoutScheduleImages,
  type DrawOp,
  type ScheduleImageInput,
} from '../../src/utils/scheduleImage';
import {
  wrapText,
  type FontSpec,
  type Measure,
} from '../../src/utils/scheduleImageText';
import {
  contrast,
  DEFAULT_STYLE,
  FONT_CHOICES,
  LOOKS,
  type HexColor,
  type ScheduleStyle,
} from '../../src/utils/scheduleStyle';
import type { ScheduleDay } from '../../src/utils/scheduleText';

// Half the font size for each character
const measure: Measure = (text, font) => [...text].length * font.size * 0.5;

const day = (
  dateIso: string,
  times: string[] = ['10:00'],
  title = 'Wheel Throwing',
  full = false,
): ScheduleDay => ({
  dateIso,
  label: dateIso,
  sessions: times.map((time) => ({
    id: `${dateIso} ${time}`,
    time,
    title,
    price: '฿900',
    full,
  })),
});

const input = (
  days: ScheduleDay[],
  overrides: Partial<ScheduleImageInput> = {},
): ScheduleImageInput => ({
  design: 'list',
  style: DEFAULT_STYLE,
  title: '',
  studioName: 'Clay House',
  neighborhood: 'Ari',
  photo: null,
  range: { from: '2027-01-01', to: '2027-01-31' },
  days,
  language: 'en',
  labels: { full: 'Full', more: '+# more' },
  ...overrides,
});

type TextOp = Extract<DrawOp, { kind: 'text' }>;
const texts = (ops: DrawOp[]) =>
  ops.filter((op): op is TextOp => op.kind === 'text');
const words = (ops: DrawOp[]) => texts(ops).map((op) => op.text);
const january = (n: number) => `2027-01-${String(n).padStart(2, '0')}`;

function expectInside(ops: DrawOp[]) {
  for (const op of texts(ops)) {
    expect(op.y - op.font.size / 2).toBeGreaterThanOrEqual(COVERED);
    expect(op.y + op.font.size / 2).toBeLessThanOrEqual(IMAGE_HEIGHT - COVERED);
    const width = measure(op.text, op.font);
    const left =
      op.align === 'center'
        ? op.x - width / 2
        : op.align === 'right'
          ? op.x - width
          : op.x;
    expect(left).toBeGreaterThanOrEqual(60);
    expect(left + width).toBeLessThanOrEqual(1000);
  }
}

describe('the list images (#848)', () => {
  it('puts the eight days of the approved design on one image', () => {
    const days = [3, 4, 10, 11, 17, 18, 24, 31].map((n, i) =>
      day(january(n), i === 0 || i === 2 ? ['10:00', '14:00'] : ['10:00']),
    );
    const pages = layoutScheduleImages(input(days), measure);
    expect(pages).toHaveLength(1);
    expect(words(pages[0].ops)).toContain('January');
    expect(words(pages[0].ops)).not.toContain('1/1');
    expectInside(pages[0].ops);
  });

  it('gives a busy month several images with every Session on exactly one', () => {
    const days = Array.from({ length: 31 }, (_, i) =>
      day(january(i + 1), ['09:00', '13:00', '17:00']),
    );
    const pages = layoutScheduleImages(input(days), measure);
    expect(pages.length).toBeGreaterThan(1);
    pages.forEach((page, i) => {
      expect(words(page.ops)).toContain(`${i + 1}/${pages.length}`);
      expectInside(page.ops);
    });
    const ids = pages.flatMap((page) => page.sessionIds);
    expect(ids).toEqual(
      days.flatMap((d) => d.sessions.map((session) => session.id)),
    );
    // No day is split
    const dates = pages.map(
      (page) => new Set(page.sessionIds.map((id) => id.slice(0, 10))),
    );
    expect(dates.reduce((sum, set) => sum + set.size, 0)).toBe(31);
  });

  it('splits only a day that is too long for one image', () => {
    const times = Array.from({ length: 40 }, (_, i) => `t${i}`);
    const long = day(january(2), times);
    const pages = layoutScheduleImages(
      input([day(january(1)), long, day(january(3))]),
      measure,
    );
    expect(pages[0].sessionIds).toEqual([`${january(1)} 10:00`]);
    expect(pages.length).toBeGreaterThan(2);
    expect(pages.flatMap((page) => page.sessionIds)).toHaveLength(42);
    pages.forEach((page) => expectInside(page.ops));
  });

  it('keeps very long names inside', () => {
    const [page] = layoutScheduleImages(
      input([day(january(1), ['10:00'], 'Pottery '.repeat(60), true)], {
        studioName: 'The Very Long Pottery and Ceramics Studio '.repeat(4),
      }),
      measure,
    );
    expectInside(page.ops);
    expect(words(page.ops).some((text) => text.endsWith('… · Full'))).toBe(
      true,
    );
  });

  it('shows the dates, and the month of each day, when they cross months', () => {
    const [page] = layoutScheduleImages(
      input([day('2027-02-06')], {
        range: { from: '2027-01-15', to: '2027-02-14' },
      }),
      measure,
    );
    expect(words(page.ops)).toContain('15 Jan – 14 Feb');
    expect(words(page.ops)).toContain('Sat · Feb');
  });

  it('gives no image when there is no Session', () => {
    expect(layoutScheduleImages(input([]), measure)).toEqual([]);
    expect(
      layoutScheduleImages(input([], { design: 'calendar' }), measure),
    ).toEqual([]);
  });
});

describe('the calendar images (#848)', () => {
  const calendar = (
    days: ScheduleDay[],
    from = '2027-01-01',
    to = '2027-01-31',
  ) =>
    layoutScheduleImages(
      input(days, { design: 'calendar', range: { from, to } }),
      measure,
    );

  it('gives one image for each month of the range', () => {
    const pages = calendar(
      [day('2027-01-16'), day('2027-02-06')],
      '2027-01-15',
      '2027-02-14',
    );
    expect(pages).toHaveLength(2);
    expect(words(pages[0].ops)).toContain('15–31 Jan');
    expect(words(pages[1].ops)).toContain('1–14 Feb');
    expect(pages.map((page) => page.sessionIds)).toEqual([
      ['2027-01-16 10:00'],
      ['2027-02-06 10:00'],
    ]);
    // Days outside the range are dim
    const alpha = (text: string) =>
      texts(pages[0].ops).find((op) => op.text === text)?.alpha;
    expect(alpha('14')).toBe(0.2);
    expect(alpha('15')).toBe(0.52);
    expect(alpha('16')).toBe(1);
  });

  it('crosses a year', () => {
    const pages = calendar([day('2027-01-02')], '2026-12-01', '2027-01-31');
    expect(pages.map((page) => page.ops).map(words)[0]).toContain('December');
    expect(words(pages[1].ops)).toContain('January');
  });

  it('counts the times that do not fit', () => {
    const [page] = calendar([
      day(january(2), ['09:00', '11:00', '13:00', '15:00', '17:00']),
    ]);
    expect(words(page.ops)).toEqual(
      expect.arrayContaining(['09:00', '11:00', '+3 more']),
    );
    expect(words(page.ops)).not.toContain('13:00');
    expect(page.alt).toContain('17:00');
  });

  it('keeps a month of six weeks above the footer', () => {
    // 1 May 2027 is a Saturday
    const [page] = calendar(
      [day('2027-05-31', ['09:00', '11:00', '13:00'])],
      '2027-05-01',
      '2027-05-31',
    );
    expectInside(page.ops);
    expect(words(page.ops)).toContain('13:00');
  });

  const session = (time: string, full: boolean) => ({
    id: `${time} ${full}`,
    time,
    title: 'x',
    full,
  });
  const lines = (sessions: ReturnType<typeof session>[], max = 3) =>
    cellLines(sessions, max, { full: 'Full', more: '+# more' }).map(
      ({ text, struck }) => (struck ? `-${text}-` : text),
    );

  it('crosses out a time only when all of its Sessions are full', () => {
    expect(
      lines([
        session('10:00', true),
        session('10:00', false),
        session('14:00', true),
      ]),
    ).toEqual(['10:00', '-14:00-']);
  });

  it('says Full once when every Session of a day is full', () => {
    expect(
      lines([
        session('09:00', true),
        session('11:00', true),
        session('13:00', true),
        session('15:00', true),
      ]),
    ).toEqual(['Full']);
  });

  it('keeps the order of the times before the "more" line', () => {
    expect(
      lines([
        session('09:00', true),
        session('11:00', false),
        session('13:00', false),
        session('15:00', false),
      ]),
    ).toEqual(['-09:00-', '11:00', '+2 more']);
  });

  it('draws the line over a full time, and the text still says Full', () => {
    const [page] = calendar([
      {
        ...day(january(2)),
        sessions: [session('10:00', true), session('14:00', false)],
      },
    ]);
    const time = texts(page.ops).find((op) => op.text === '10:00')!;
    const line = page.ops.find(
      (op) => op.kind === 'rect' && op.height === 3,
    ) as Extract<DrawOp, { kind: 'rect' }>;
    expect(line.y + line.height / 2).toBe(time.y);
    expect(line.x).toBeLessThan(time.x - measure(time.text, time.font) / 2);
    expect(
      page.ops.filter((op) => op.kind === 'rect' && op.height === 3),
    ).toHaveLength(1);
    expect(page.alt).toContain('10:00 (Full), 14:00');
  });

  it('draws no line in the list', () => {
    const [page] = layoutScheduleImages(
      input([day(january(2), ['10:00'], 'x', true)]),
      measure,
    );
    expect(page.ops.some((op) => op.kind === 'rect' && op.height === 3)).toBe(
      false,
    );
  });
});

describe('the images with a photo (#863)', () => {
  const photo = 'https://x.test/w.jpg';
  const saturdays = [2, 9, 16, 23, 30].map((n) =>
    day(january(n), ['10:00', '14:00']),
  );
  const find = <K extends DrawOp['kind']>(ops: DrawOp[], kind: K) =>
    ops.find((op) => op.kind === kind) as Extract<DrawOp, { kind: K }>;

  const HEX = {
    ink: [18, 19, 24],
    'ink-foreground': [252, 252, 252],
    brand: [62, 240, 72],
  } as const;
  const luminance = (rgb: readonly number[]) => {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const mix = (top: readonly number[], under: readonly number[], a: number) =>
    top.map((v, i) => v * a + under[i] * (1 - a));
  const contrast = (a: readonly number[], b: readonly number[]) => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
  };
  const shadeAt = (
    { y, height, stops }: ReturnType<typeof shadeOf>,
    at: number,
  ) => {
    const part = (at - y) / height;
    const next = Math.max(
      1,
      stops.findIndex(([stop]) => stop >= part),
    );
    const [from, a] = stops[next - 1];
    const [to, b] = stops[next];
    return a + ((b - a) * (part - from)) / (to - from);
  };
  const shadeOf = (ops: DrawOp[]) => find(ops, 'shade');

  // The worst case: a white photo
  function expectReadable(ops: DrawOp[]) {
    const shade = shadeOf(ops);
    const area = find(ops, 'photo');
    for (const op of texts(ops)) {
      if (op.y > area.height) continue;
      if (op.color === 'brand-foreground') continue;
      const top = op.y - op.font.size / 2;
      const ground = mix(HEX.ink, [255, 255, 255], shadeAt(shade, top));
      const cell = ops.findLast(
        (rect): rect is Extract<DrawOp, { kind: 'rect' }> =>
          rect.kind === 'rect' &&
          rect.radius !== undefined &&
          op.x > rect.x &&
          op.x < rect.x + rect.width &&
          op.y > rect.y &&
          op.y < rect.y + rect.height,
      );
      const under = cell
        ? mix(HEX['ink-foreground'], ground, cell.alpha ?? 1)
        : ground;
      const color = HEX[op.color as keyof typeof HEX];
      expect(
        contrast(mix(color, under, op.alpha ?? 1), under),
        op.text,
      ).toBeGreaterThanOrEqual(4.5);
    }
  }

  it.each(['list', 'calendar'] as const)(
    'has no address, and no photo without a choice (%s)',
    (design) => {
      const [page] = layoutScheduleImages(
        input(saturdays, { design }),
        measure,
      );
      expect(page.ops.some((op) => op.kind === 'photo')).toBe(false);
      expect(JSON.stringify(page)).not.toMatch(/studios\/|goooodstuff\.com/);
      expect(words(page.ops)).toContain('Goooodstuff');
    },
  );

  it('puts the photo at the top of every list image, above the days', () => {
    const days = Array.from({ length: 31 }, (_, i) =>
      day(january(i + 1), ['09:00', '13:00', '17:00']),
    );
    const without = layoutScheduleImages(input(days), measure);
    const pages = layoutScheduleImages(input(days, { photo }), measure);
    expect(pages.length).toBeGreaterThan(without.length);
    for (const page of pages) {
      const { height } = find(page.ops, 'photo');
      expect(height).toBe(640);
      const days = texts(page.ops).filter((op) => op.text === '09:00');
      days.forEach((op) => expect(op.y).toBeGreaterThan(height));
      expectInside(page.ops);
      expectReadable(page.ops);
    }
    expect(pages.flatMap((page) => page.sessionIds)).toEqual(
      days.flatMap((d) => d.sessions.map((session) => session.id)),
    );
  });

  it('fits a Studio name of three lines on the list photo', () => {
    const [page] = layoutScheduleImages(
      input(saturdays, {
        photo,
        studioName: 'The Very Long Pottery and Ceramics Studio '.repeat(4),
      }),
      measure,
    );
    const names = texts(page.ops).filter(
      (op) => op.font.size === 40 && op.align === undefined,
    );
    expect(names).toHaveLength(3);
    names.forEach((op) => expect(op.y + 20).toBeLessThan(640));
    expectInside(page.ops);
    expectReadable(page.ops);
  });

  it('fills the calendar with the photo and stays readable', () => {
    const [page] = layoutScheduleImages(
      input(saturdays, {
        photo,
        design: 'calendar',
        range: { from: '2027-01-05', to: '2027-01-31' },
      }),
      measure,
    );
    expect(find(page.ops, 'photo')).toMatchObject({
      width: 1080,
      height: IMAGE_HEIGHT,
    });
    expectInside(page.ops);
    expectReadable(page.ops);
  });
});

describe('the images with a style (#864)', () => {
  const days = [
    day(january(2), ['10:00', '19:30'], 'Clay class', true),
    day(january(9), ['14:00']),
  ];
  const page = (
    style: Partial<ScheduleStyle>,
    overrides: Partial<ScheduleImageInput> = {},
  ) =>
    layoutScheduleImages(
      input(days, { style: { ...DEFAULT_STYLE, ...style }, ...overrides }),
      measure,
    )[0];

  it('shows a title of the Host, and keeps the month in the Studio line', () => {
    for (const design of ['list', 'calendar'] as const) {
      const { ops, alt } = page({}, { design, title: ' Clay days ' });
      expect(words(ops)).toContain('Clay days');
      expect(words(ops)).toContain('January · Clay House · Ari');
      expect(alt).toMatch(/^Clay days\. January · Clay House · Ari\./);
    }
  });

  it('shows names, prices and times as chosen, also in the text alternative', () => {
    const shown = page({ showPrices: true, timeFormat: 'ampm' });
    expect(words(shown.ops)).toEqual(
      expect.arrayContaining(['7:30 pm', 'Clay class · Full', '฿900']),
    );
    expect(shown.alt).toContain('7:30 pm Clay class ฿900 (Full)');
    const bare = page({ showNames: false, timeFormat: 'dot' });
    expect(words(bare.ops)).toEqual(expect.arrayContaining(['19.30', 'Full']));
    expect(bare.alt).toContain('19.30 (Full)');
    expect(JSON.stringify(bare)).not.toMatch(/Clay class|฿/);
    expect(page({ timeFormat: 'ampm' }, { design: 'calendar' }).alt).toContain(
      '2:00 pm',
    );
  });

  it('puts the note left of the logo and in the text alternative', () => {
    const note = 'Glazing and firing are in the price of every class';
    const { ops, alt } = page({ note });
    const lines = texts(ops).filter((op) => note.includes(op.text));
    const logo = texts(ops).find((op) => op.text === 'Goooodstuff')!;
    expect(lines.map((op) => op.text).join(' ')).toBe(note);
    for (const op of lines) {
      expect(op.x + measure(op.text, op.font)).toBeLessThan(
        logo.x - measure(logo.text, logo.font),
      );
    }
    expect(alt.endsWith(note)).toBe(true);
  });

  it('moves the photo behind the list, under the background color', () => {
    const photo = 'https://x.test/w.jpg';
    const { ops } = page(
      { ...LOOKS.clay, photoPlace: 'background' },
      { photo },
    );
    expect(ops.find((op) => op.kind === 'photo')).toMatchObject({
      height: IMAGE_HEIGHT,
    });
    const alpha = (photoFade: number) => {
      const shade = page(
        { photoFade, photoPlace: 'background' },
        { photo },
      ).ops.find((op) => op.kind === 'shade');
      return shade?.kind === 'shade' ? shade.stops[0][1] : 0;
    };
    expect(alpha(0)).toBeLessThan(alpha(50));
    expect(alpha(50)).toBeLessThan(alpha(100));
  });

  it('keeps the logo and the text on the highlight color readable', () => {
    const colors = {
      background: '#ffe066',
      ink: '#ffffff',
      highlight: '#ffff00',
    } as const;
    const { ops } = page({ colors, dateStyle: 'block' });
    const color = (text: string) =>
      texts(ops).find((op) => op.text === text)!.color as HexColor;
    expect(color('10:00')).toBe('#ffffff');
    expect(contrast(color('Goooodstuff'), colors.background)).toBeGreaterThan(
      4.5,
    );
    expect(contrast(color('9'), colors.highlight)).toBeGreaterThan(4.5);
  });

  it.each(
    FONT_CHOICES.flatMap((font) => [
      [font, 'list'] as const,
      [font, 'calendar'] as const,
    ]),
  )('keeps the longest texts inside in %s (%s)', (font, design) => {
    const pages = layoutScheduleImages(
      input(
        [1, 2, 3, 4, 5].map((n) =>
          day(january(n), ['10:30', '22:30'], 'Pottery '.repeat(40), n === 2),
        ),
        {
          design,
          title: 'W'.repeat(30),
          studioName: 'The Very Long Pottery Studio '.repeat(6),
          style: {
            ...DEFAULT_STYLE,
            titleFont: font,
            bodyFont: font,
            titleSize: 160,
            note: 'W'.repeat(50),
            showPrices: true,
            timeFormat: 'ampm',
            dateStyle: 'block',
          },
        },
      ),
      measure,
    );
    expect(new Set(pages.flatMap((p) => p.sessionIds)).size).toBe(10);
    expect(pages.flatMap((p) => p.sessionIds)).toHaveLength(10);
    pages.forEach((p) => expectInside(p.ops));
  });
});

describe('text wrapping (#848)', () => {
  const font: FontSpec = { family: 'sans', weight: 400, size: 20 };
  const thai = 'เวิร์กช็อปปั้นเซรามิกสำหรับผู้เริ่มต้นพร้อมเคลือบสีธรรมชาติที่บ้านดินของเรา';

  it('breaks Thai between words, never before a mark', () => {
    const lines = wrapText(measure, thai, font, 200, 10);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join('')).toBe(thai);
    const boundaries = new Set(
      [...new Intl.Segmenter('th', { granularity: 'word' }).segment(thai)].map(
        (part) => part.index,
      ),
    );
    let index = 0;
    for (const line of lines) {
      expect(boundaries).toContain(index);
      expect(line).not.toMatch(/^\p{M}|^[ะาำๅๆฯ]|[เ-ไ]$/u);
      expect(measure(line, font)).toBeLessThanOrEqual(200);
      index += line.length;
    }
  });

  it('breaks a word that is wider than the line between clusters', () => {
    for (const line of wrapText(measure, 'ที่'.repeat(30), font, 100, 40)) {
      expect(line).not.toMatch(/^\p{M}/u);
      expect(measure(line, font)).toBeLessThanOrEqual(100);
    }
  });

  it('gives blank text one empty line', () => {
    expect(wrapText(measure, '   ', font, 200, 3)).toEqual(['']);
  });

  it('ends a cut text with an ellipsis and keeps the suffix', () => {
    const lines = wrapText(measure, thai, font, 200, 2, '· เต็มแล้ว');
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('… · เต็มแล้ว')).toBe(true);
    expect(measure(lines[1], font)).toBeLessThanOrEqual(200);
  });
});
