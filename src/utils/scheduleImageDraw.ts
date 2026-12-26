import {
  IMAGE_HEIGHT,
  IMAGE_WIDTH,
  layoutScheduleImages,
  type DrawOp,
  type ImagePage,
  type ScheduleImageInput,
} from './scheduleImage';
import type { FontSpec, Measure } from './scheduleImageText';

// From the line middle to the baseline, as CSS places these fonts
const BASELINE = 0.34;

// Faces that only canvas draws are not loaded by the page
const FACES = [
  "400 40px 'DM Sans'",
  "600 40px 'DM Sans'",
  "700 40px 'DM Sans'",
  "400 40px 'Instrument Serif'",
  "700 40px 'Caveat'",
];

async function loadFonts(): Promise<void> {
  const loaded = await Promise.all(
    FACES.map((face) => document.fonts.load(face)),
  );
  if (loaded.some((faces) => faces.length === 0)) {
    throw new Error('A font for the schedule image is missing');
  }
}

function cssTokens() {
  const style = getComputedStyle(document.documentElement);
  const value = (name: string) => style.getPropertyValue(`--${name}`).trim();
  return {
    color: (token: string) => value(`story-${token}`),
    font: ({ family, weight, size }: FontSpec) =>
      `${weight} ${size}px ${value(`font-${family}`)}`,
  };
}

type Tokens = ReturnType<typeof cssTokens>;

function draw(ctx: CanvasRenderingContext2D, op: DrawOp, tokens: Tokens) {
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
  await loadFonts();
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
      for (const op of page.ops) draw(ctx, op, tokens);
      images.push({ blob: await toPng(canvas), alt: page.alt });
    }
    return images;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
