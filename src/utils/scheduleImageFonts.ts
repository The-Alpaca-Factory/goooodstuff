import type { FontFamily, FontSpec } from './scheduleImageText';
import type { FontChoice } from './scheduleStyle';

// Canvas-only names: a CSS face that failed to load once rejects until a reload
export const CANVAS_FAMILIES: Record<FontFamily, string> = {
  classic: 'Story Classic',
  clean: 'Story Clean',
  modern: 'Story Modern',
  bold: 'Story Bold',
  round: 'Story Round',
  elegant: 'Story Elegant',
  hand: 'Story Hand',
  playful: 'Story Playful',
  logo: 'Story Logo',
};

interface FontInfo {
  weights: FontSpec['weight'][];
  titleWeight: FontSpec['weight'];
  // These fonts look bigger or smaller than each other at one size
  titleScale: number;
  bodyScale: number;
}

const FONTS: Record<FontChoice, FontInfo> = {
  classic: { weights: [400], titleWeight: 400, titleScale: 1, bodyScale: 1.1 },
  clean: {
    weights: [400, 600, 700],
    titleWeight: 700,
    titleScale: 0.84,
    bodyScale: 1,
  },
  modern: {
    weights: [400, 600, 700],
    titleWeight: 700,
    titleScale: 0.8,
    bodyScale: 0.9,
  },
  bold: {
    weights: [400, 600, 700],
    titleWeight: 700,
    titleScale: 0.92,
    bodyScale: 0.98,
  },
  round: {
    weights: [400, 600],
    titleWeight: 600,
    titleScale: 0.84,
    bodyScale: 0.92,
  },
  elegant: {
    weights: [400],
    titleWeight: 400,
    titleScale: 0.8,
    bodyScale: 0.86,
  },
  hand: { weights: [400], titleWeight: 400, titleScale: 0.92, bodyScale: 1 },
  playful: {
    weights: [400],
    titleWeight: 400,
    titleScale: 0.98,
    bodyScale: 1.02,
  },
};

export function titleFont(family: FontChoice, size: number): FontSpec {
  const { titleWeight, titleScale } = FONTS[family];
  return { family, weight: titleWeight, size: Math.round(size * titleScale) };
}

export function bodyFont(
  family: FontChoice,
  weight: FontSpec['weight'],
  size: number,
): FontSpec {
  const { weights, bodyScale } = FONTS[family];
  return {
    family,
    // The heaviest one that is not above the asked weight
    weight: weights.filter((has) => has <= weight).pop() ?? weights[0],
    size: Math.round(size * bodyScale),
  };
}

const THAI = 'U+0E00-0E7F, U+200C-200D, U+25CC';
const NOT_THAI = 'U+0000-0DFF, U+0E80-FFFF';

const thaiText = /[\u0E00-\u0E7F]/;

const FILES: Record<
  Exclude<FontFamily, 'logo'>,
  { latin: string; thai: string | null }
> = {
  // Thai in this one uses a font of the device until #662 is decided
  classic: { latin: 'instrument-serif-latin', thai: null },
  clean: { latin: 'dm-sans-latin', thai: 'story/bai-jamjuree-thai' },
  modern: { latin: 'story/prompt-latin', thai: 'story/prompt-thai' },
  bold: { latin: 'story/kanit-latin', thai: 'story/kanit-thai' },
  round: { latin: 'story/mitr-latin', thai: 'story/mitr-thai' },
  elegant: { latin: 'story/chonburi-latin', thai: 'story/chonburi-thai' },
  hand: { latin: 'story/sriracha-latin', thai: 'story/sriracha-thai' },
  playful: { latin: 'story/itim-latin', thai: 'story/itim-thai' },
};

const loading = new Map<string, Promise<void>>();

function loadFace(
  family: FontFamily,
  weight: number,
  file: string,
  unicodeRange: string,
): Promise<void> {
  const name = `${file}-${weight}-normal`;
  const known = loading.get(name);
  if (known) return known;
  const face = new FontFace(
    CANVAS_FAMILIES[family],
    `url("${import.meta.env.BASE_URL}fonts/${name}.woff2")`,
    { weight: String(weight), unicodeRange },
  );
  const load = face.load().then(
    () => {
      document.fonts.add(face);
    },
    (error: unknown) => {
      // A failure is forgotten, so the next attempt asks again
      loading.delete(name);
      throw error;
    },
  );
  loading.set(name, load);
  return load;
}

function loadFamily(
  family: FontChoice,
  weights: number[],
  text: string,
): Promise<void>[] {
  const { latin, thai } = FILES[family];
  return weights.flatMap((weight) => [
    loadFace(family, weight, latin, NOT_THAI),
    ...(thai && thaiText.test(text)
      ? [loadFace(family, weight, thai, THAI)]
      : []),
  ]);
}

// Loads only what these images draw. `text` is all of their text, and tells if Thai letters are needed.
export async function loadScheduleFonts(
  title: FontChoice,
  body: FontChoice,
  text: string,
): Promise<void> {
  await Promise.all([
    loadFace('logo', 700, 'caveat-latin', NOT_THAI),
    ...loadFamily(title, [FONTS[title].titleWeight], text),
    ...loadFamily(body, FONTS[body].weights, text),
  ]);
}

// One weight of each font, for the samples in the editor
export async function loadFontSamples(text: string): Promise<void> {
  await Promise.allSettled(
    (Object.keys(FONTS) as FontChoice[]).flatMap((family) =>
      loadFamily(family, [FONTS[family].titleWeight], text),
    ),
  );
}

export const sampleFont = (family: FontChoice) => ({
  fontFamily: `'${CANVAS_FAMILIES[family]}', var(--font-${family === 'classic' ? 'display' : 'sans'})`,
  fontWeight: FONTS[family].titleWeight,
});
