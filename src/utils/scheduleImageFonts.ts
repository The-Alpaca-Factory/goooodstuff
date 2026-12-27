import type { FontSpec } from './scheduleImageText';

// Canvas-only names: a CSS face that failed to load once rejects until a reload
export const CANVAS_FAMILIES: Record<FontSpec['family'], string> = {
  display: 'Story Instrument Serif',
  sans: 'Story DM Sans',
  logo: 'Story Caveat',
};

const FACES: [FontSpec['family'], FontSpec['weight'], string][] = [
  ['sans', 400, 'dm-sans-latin-400-normal'],
  ['sans', 600, 'dm-sans-latin-600-normal'],
  ['sans', 700, 'dm-sans-latin-700-normal'],
  ['display', 400, 'instrument-serif-latin-400-normal'],
  ['logo', 700, 'caveat-latin-700-normal'],
];

let loaded: Promise<void> | null = null;

async function loadFaces(): Promise<void> {
  const faces = await Promise.all(
    FACES.map(([family, weight, file]) =>
      new FontFace(
        CANVAS_FAMILIES[family],
        `url("${import.meta.env.BASE_URL}fonts/${file}.woff2")`,
        { weight: String(weight) },
      ).load(),
    ),
  );
  faces.forEach((face) => document.fonts.add(face));
}

// A failure is forgotten, so the next attempt makes new faces and asks again
export function loadScheduleFonts(): Promise<void> {
  loaded ??= loadFaces().catch((error: unknown) => {
    loaded = null;
    throw error;
  });
  return loaded;
}
