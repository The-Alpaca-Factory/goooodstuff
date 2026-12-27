import { JPEG_MIME, resizeImageToCanvas } from './imageResize';
import {
  SCHEDULE_MAX_IMAGE_EDGE,
  scheduleGridCrops,
  scheduleImageCrops,
} from './scheduleImport';

// The quality the model was tested with (scripts/test-schedule-model.ts)
const JPEG_QUALITY = 0.85;
function cropToBase64(
  source: HTMLCanvasElement,
  { top, height }: { top: number; height: number },
): string {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable.');
  context.drawImage(source, 0, -top);
  const url = canvas.toDataURL(JPEG_MIME, JPEG_QUALITY);
  if (!url.startsWith(`data:${JPEG_MIME};base64,`)) {
    throw new Error('Could not encode the picture.');
  }
  return url.slice(url.indexOf(',') + 1);
}

export async function prepareScheduleImage(file: File) {
  const source = await resizeImageToCanvas(file, {
    maxDimension: SCHEDULE_MAX_IMAGE_EDGE,
    smoothOnDownscale: true,
    errors: {
      read: 'Could not read the file.',
      invalid: 'Invalid picture.',
      decode: 'Not a picture.',
      noContext: 'Canvas is unavailable.',
    },
  });
  const { width, height } = source;
  const parts = scheduleImageCrops(width, height).map((crop) =>
    cropToBase64(source, crop),
  );
  const gridParts = scheduleGridCrops(height).map((crop) =>
    cropToBase64(source, crop),
  );
  return { parts, gridParts };
}
