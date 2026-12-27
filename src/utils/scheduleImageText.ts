import type { FontChoice } from './scheduleStyle';

export type FontFamily = FontChoice | 'logo';

export interface FontSpec {
  family: FontFamily;
  weight: 400 | 600 | 700;
  size: number;
}

export type Measure = (text: string, font: FontSpec) => number;

const graphemeSegmenter = new Intl.Segmenter('th', {
  granularity: 'grapheme',
});

// A leading vowel stays with its consonant, although Unicode lets them part
function clusters(text: string): string[] {
  const out: string[] = [];
  let lead = '';
  for (const { segment } of graphemeSegmenter.segment(text)) {
    if (/^[เ-ไ]$/.test(segment)) {
      lead += segment;
    } else {
      out.push(lead + segment);
      lead = '';
    }
  }
  if (lead) out.push(lead);
  return out;
}

// Pieces that a line can end after: words, with their punctuation and space
function words(text: string): string[] {
  const out: string[] = [];
  let opening = '';
  const segmenter = new Intl.Segmenter('th', { granularity: 'word' });
  for (const { segment, isWordLike } of segmenter.segment(text)) {
    const last = out.length - 1;
    if (/^\p{Ps}+$/u.test(segment)) {
      opening += segment;
    } else if (
      !opening &&
      last >= 0 &&
      (/^\s+$/.test(segment) ||
        /^[ๆฯ]/.test(segment) ||
        (!isWordLike && !/\s$/.test(out[last])))
    ) {
      out[last] += segment;
    } else {
      out.push(opening + segment);
      opening = '';
    }
  }
  if (opening) out.push(opening);
  return out;
}

// `suffix` is never cut: it ends the last line
export function wrapText(
  measure: Measure,
  text: string,
  font: FontSpec,
  width: number,
  maxLines: number,
  suffix = '',
): string[] {
  const fits = (line: string) => measure(line.trimEnd(), font) <= width;
  const pieces = words(text.trim()).flatMap((word) =>
    fits(word) ? [word] : clusters(word),
  );
  if (suffix) pieces.push(suffix);
  const lines: string[] = [];
  let line = '';
  for (const piece of pieces) {
    const next = line + (piece === suffix && line ? ' ' : '') + piece;
    if (!line || fits(next)) {
      line = next;
    } else {
      lines.push(line.trimEnd());
      line = piece;
    }
  }
  if (line) lines.push(line.trimEnd());
  // Blank text still takes a line, or the next one is drawn over it
  if (lines.length === 0) return [''];
  if (lines.length <= maxLines) return lines;

  const tail = suffix ? `… ${suffix}` : '…';
  const kept = clusters(lines.slice(maxLines - 1).join(' '));
  while (kept.length > 0 && !fits(kept.join('').trimEnd() + tail)) kept.pop();
  return [...lines.slice(0, maxLines - 1), kept.join('').trimEnd() + tail];
}

// Makes the font smaller until one line fits
export function fitFont(
  measure: Measure,
  text: string,
  font: FontSpec,
  width: number,
): FontSpec {
  const wide = measure(text, font);
  return wide <= width
    ? font
    : { ...font, size: Math.floor((font.size * width) / wide) };
}

// Makes the font smaller until the text fits its lines, and cuts it only at the smallest size
export function fitLines(
  measure: Measure,
  text: string,
  font: FontSpec,
  width: number,
  maxLines: number,
  minSize: number,
): { font: FontSpec; lines: string[] } {
  for (let { size } = font; size > minSize; size -= 1) {
    const smaller = { ...font, size };
    const lines = wrapText(measure, text, smaller, width, Infinity);
    if (lines.length <= maxLines) return { font: smaller, lines };
  }
  const smallest = { ...font, size: minSize };
  return {
    font: smallest,
    lines: wrapText(measure, text, smallest, width, maxLines),
  };
}
