// Place search over sorted files (ADR 0025), used by the app and by scripts/load-places.ts.
// A place is listed once for each word in its name, so words that start alike are in the same file.

// name, address, latitude, longitude, confidence
export type PlaceRow = [string, string, number, number, number];

export interface PlaceIndex {
  folder: string;
  // The first key of each file, in order
  first: string[];
}

export const PLACES_BUCKET = 'places';
export const PLACES_INDEX_FILE = 'index.json.gz';
export const MIN_PLACE_QUERY_LENGTH = 3;
const ENTRIES_PER_FILE = 500;
const KEY_LENGTH = 24;
const MAX_FILES = 3;
const MAX_MATCHES = 5;

export function placeFile(folder: string, file: number): string {
  return `${folder}/${file}.json.gz`;
}

export function normalizePlaceText(text: string): string {
  return (
    text
      .normalize('NFD')
      // Latin accents only: "cafe" finds "café", and Thai marks stay
      .replace(/[\u0300-\u036f]/g, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim()
  );
}

export function buildPlaceFiles(rows: PlaceRow[]): {
  first: string[];
  files: PlaceRow[][];
} {
  // Thai has no spaces between words
  const thai = new Intl.Segmenter('th', { granularity: 'word' });
  const entries: [string, number][] = [];
  rows.forEach(([name], row) => {
    const text = normalizePlaceText(name);
    const starts = new Set<number>();
    for (const { index, isWordLike } of thai.segment(text)) {
      if (isWordLike) starts.add(index);
    }
    for (const { index } of text.matchAll(/(?<=^| )\S/g)) starts.add(index);
    for (const start of starts) {
      entries.push([text.slice(start, start + KEY_LENGTH), row]);
    }
  });
  entries.sort(([a, i], [b, j]) => (a < b ? -1 : a > b ? 1 : i - j));

  const first: string[] = [];
  const files: PlaceRow[][] = [];
  for (let at = 0; at < entries.length; at += ENTRIES_PER_FILE) {
    const page = entries.slice(at, at + ENTRIES_PER_FILE);
    first.push(page[0][0]);
    files.push([...new Set(page.map(([, row]) => row))].map((i) => rows[i]));
  }
  return { first, files };
}

function firstFileFrom(first: string[], key: string): number {
  let low = 0;
  let high = first.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (first[middle] < key) low = middle + 1;
    else high = middle;
  }
  return low;
}

// The files that can hold a word that starts with this text
function fileRange(first: string[], text: string): [number, number] {
  const key = text.slice(0, KEY_LENGTH);
  return [
    Math.max(0, firstFileFrom(first, key) - 1),
    firstFileFrom(first, `${key}\uffff`) - 1,
  ];
}

export function filesForQuery(first: string[], query: string): number[] {
  const text = normalizePlaceText(query);
  if (text.length < MIN_PLACE_QUERY_LENGTH) return [];
  const words = text.split(' ');
  const size = ([from, to]: [number, number]) => to - from + 1;
  const narrowest = (keys: string[]) =>
    keys
      .filter((key) => key.length >= MIN_PLACE_QUERY_LENGTH)
      .map((key) => fileRange(first, key))
      .sort((a, b) => size(a) - size(b))[0];

  let range = narrowest(words);
  // One word finds any word order; the words together narrow a common word
  if (!range || size(range) > MAX_FILES) {
    range = narrowest(words.map((_, i) => words.slice(i).join(' '))) ?? range;
  }
  if (!range) return [];
  const count = Math.max(0, Math.min(size(range), MAX_FILES));
  return Array.from({ length: count }, (_, i) => range[0] + i);
}

export function matchPlaces(rows: PlaceRow[], query: string): PlaceRow[] {
  const text = normalizePlaceText(query);
  const words = text.split(' ');
  const scored = rows.flatMap((row) => {
    const name = normalizePlaceText(row[0]);
    if (!words.every((word) => name.includes(word))) return [];
    const nameWords = new Set(name.split(' '));
    return {
      row,
      name,
      exact: Number(name === text),
      wholeWords: words.filter((word) => nameWords.has(word)).length,
    };
  });
  scored.sort(
    (a, b) =>
      b.exact - a.exact ||
      b.wholeWords - a.wholeWords ||
      a.name.length - b.name.length ||
      b.row[4] - a.row[4],
  );
  // The data holds the same place more than once
  const unique = new Map<string, PlaceRow>();
  for (const { row, name } of scored) {
    const key = `${name}|${row[2].toFixed(3)}|${row[3].toFixed(3)}`;
    if (!unique.has(key)) unique.set(key, row);
  }
  return [...unique.values()].slice(0, MAX_MATCHES);
}
