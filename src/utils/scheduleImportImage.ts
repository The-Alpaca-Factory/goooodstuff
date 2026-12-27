import { JPEG_MIME, resizeImageToCanvas } from './imageResize';
import {
  SCHEDULE_MAX_IMAGE_EDGE,
  SCHEDULE_MAX_IMAGE_PART_BYTES,
  SCHEDULE_MAX_IMAGE_TOTAL_BYTES,
  scheduleGridCrops,
  scheduleImageCrops,
} from '../../shared/utils/scheduleImport';

// The model was tested at the first one; the lower ones are only for a picture that does not fit
export const IMPORT_JPEG_QUALITIES = [
  0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5,
];

export class ImageTooLarge extends Error {}

const byteLength = (base64: string) =>
  (base64.length / 4) * 3 - (base64.match(/=*$/)?.[0].length ?? 0);

// The highest quality at which every part, and all of them together, fit the Worker's limits
export async function encodeWithinLimits(
  encode: (quality: number) => { parts: string[]; gridParts: string[] },
) {
  for (const quality of IMPORT_JPEG_QUALITIES) {
    const encoded = encode(quality);
    const sizes = [...encoded.parts, ...encoded.gridParts].map(byteLength);
    if (
      sizes.every((size) => size <= SCHEDULE_MAX_IMAGE_PART_BYTES) &&
      sizes.reduce((sum, size) => sum + size, 0) <=
        SCHEDULE_MAX_IMAGE_TOTAL_BYTES
    ) {
      return encoded;
    }
    // Lets the screen draw between two rounds of encoding
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new ImageTooLarge();
}

function cropCanvas(
  source: HTMLCanvasElement,
  { top, height }: { top: number; height: number },
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable.');
  context.drawImage(source, 0, -top);
  return canvas;
}

function toJpegBase64(canvas: HTMLCanvasElement, quality: number): string {
  const url = canvas.toDataURL(JPEG_MIME, quality);
  if (!url.startsWith(`data:${JPEG_MIME};base64,`)) {
    throw new Error('Could not encode the picture.');
  }
  return url.slice(url.indexOf(',') + 1);
}

export async function prepareScheduleImage(file: File) {
  const source = await resizeImageToCanvas(file, {
    maxDimension: SCHEDULE_MAX_IMAGE_EDGE,
    smoothOnDownscale: true,
    // The model's accuracy was measured on pictures enlarged to this edge as well
    enlarge: true,
    errors: {
      read: 'Could not read the file.',
      invalid: 'Invalid picture.',
      decode: 'Not a picture.',
      noContext: 'Canvas is unavailable.',
    },
  });
  const { width, height } = source;
  const parts = scheduleImageCrops(width, height).map((crop) =>
    cropCanvas(source, crop),
  );
  const gridParts = scheduleGridCrops(height).map((crop) =>
    cropCanvas(source, crop),
  );
  return encodeWithinLimits((quality) => ({
    parts: parts.map((canvas) => toJpegBase64(canvas, quality)),
    gridParts: gridParts.map((canvas) => toJpegBase64(canvas, quality)),
  }));
}
