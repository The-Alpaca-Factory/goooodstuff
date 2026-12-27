import {
  IMAGE_HEIGHT,
  IMAGE_WIDTH,
  layoutScheduleImages,
  type DrawOp,
  type ImageColor,
  type ImagePage,
  type ScheduleImageInput,
} from './scheduleImage';
import { formatWeekday } from '../../shared/utils/format';
import { coverCrop } from './schedulePhotos';
import { CANVAS_FAMILIES, loadScheduleFonts } from './scheduleImageFonts';
import type { FontFamily, FontSpec, Measure } from './scheduleImageText';

// From the line middle to the baseline, as CSS places these fonts
const BASELINE = 0.34;

const FALLBACK: Partial<Record<FontFamily, string>> = {
  classic: 'font-display',
  logo: 'font-logo',
};

function cssTokens() {
  const style = getComputedStyle(document.documentElement);
  const value = (name: string) => style.getPropertyValue(`--${name}`).trim();
  return {
    color: (color: ImageColor) =>
      color.startsWith('#') ? color : value(`story-${color}`),
    font: ({ family, weight, size }: FontSpec) =>
      `${weight} ${size}px '${CANVAS_FAMILIES[family]}', ${value(FALLBACK[family] ?? 'font-sans')}`,
  };
}

// The --story-* tokens and the colors of a style are #rrggbb
const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;

type Tokens = ReturnType<typeof cssTokens>;

// The Host can choose another photo, so this is told apart from a failed drawing
export class PhotoError extends Error {}

async function loadPhoto(url: string): Promise<HTMLImageElement> {
  const photo = new Image();
  // Without it, a photo from Storage makes the canvas unreadable
  photo.crossOrigin = 'anonymous';
  photo.src = url;
  try {
    await photo.decode();
  } catch (cause) {
    throw new PhotoError('Could not load the photo', { cause });
  }
  if (!photo.naturalWidth || !photo.naturalHeight) {
    throw new PhotoError('The photo is empty');
  }
  return photo;
}

function draw(
  ctx: CanvasRenderingContext2D,
  op: DrawOp,
  tokens: Tokens,
  photo: HTMLImageElement | null,
) {
  if (op.kind === 'photo') {
    if (!photo) return;
    const crop = coverCrop(
      { width: photo.naturalWidth, height: photo.naturalHeight },
      op,
    );
    ctx.globalAlpha = 1;
    ctx.drawImage(
      photo,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      op.x,
      op.y,
      op.width,
      op.height,
    );
    return;
  }
  if (op.kind === 'shade') {
    const gradient = ctx.createLinearGradient(0, op.y, 0, op.y + op.height);
    const color = tokens.color(op.color);
    for (const [at, alpha] of op.stops) {
      gradient.addColorStop(at, withAlpha(color, alpha));
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = gradient;
    ctx.fillRect(op.x, op.y, op.width, op.height);
    return;
  }
  ctx.globalAlpha = op.alpha ?? 1;
  ctx.fillStyle = tokens.color(op.color);
  if (op.kind === 'rect') {
    const { x, y, width, height, radius: r } = op;
    if (!r) {
      ctx.fillRect(x, y, width, height);
      return;
    }
    // roundRect needs iOS 16
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.fill();
    return;
  }
  ctx.font = tokens.font(op.font);
  ctx.textAlign = op.align ?? 'left';
  ctx.fillText(op.text, op.x, op.y + op.font.size * BASELINE);
}

function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error('Could not make a PNG')),
      'image/png',
    ),
  );
}

export interface ScheduleImage {
  blob: Blob;
  alt: string;
}

// One canvas for all the images, emptied at the end, because phones limit canvas memory
export async function drawScheduleImages(
  input: ScheduleImageInput,
  stopped: () => boolean,
): Promise<ScheduleImage[]> {
  const [photo] = await Promise.all([
    input.photo === null ? null : loadPhoto(input.photo),
    // The names of months and days follow the language
    loadScheduleFonts(
      input.style.titleFont,
      input.style.bodyFont,
      `${JSON.stringify(input)}${formatWeekday(0, input.language)}`,
    ),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = IMAGE_WIDTH;
  canvas.height = IMAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  const tokens = cssTokens();
  const measure: Measure = (text, font) => {
    ctx.font = tokens.font(font);
    return ctx.measureText(text).width;
  };
  try {
    const pages: ImagePage[] = layoutScheduleImages(input, measure);
    const images: ScheduleImage[] = [];
    for (const page of pages) {
      if (stopped()) break;
      for (const op of page.ops) draw(ctx, op, tokens, photo);
      images.push({ blob: await toPng(canvas), alt: page.alt });
    }
    return images;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
