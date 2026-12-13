import { TRANSFER_SLIP_MAX_BYTES } from '../services/bookingsService';
import { JPEG_MIME, resizeImageToCanvas } from './imageResize';
import type { PreparedSlip } from './transferSlip';

const MAX_SLIP_DIMENSION = 1280;
const SLIP_JPEG_QUALITY = 0.86;

const SLIP_PREVIEW_JPEG_QUALITY = 0.8;

export async function compressSlipImage(file: File): Promise<PreparedSlip> {
  const canvas = await resizeImageToCanvas(file, {
    maxDimension: MAX_SLIP_DIMENSION,
    smoothOnDownscale: true,
    errors: {
      read: 'Could not read the selected image file.',
      invalid: 'Invalid image file.',
      decode: 'Please choose a valid JPG, PNG, or WebP Transfer Slip image.',
      noContext: 'Image processing is unavailable in this browser.',
    },
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to optimize Transfer Slip image.'));
          return;
        }
        if (blob.size > TRANSFER_SLIP_MAX_BYTES) {
          reject(new Error('Transfer Slip image must be 5 MB or smaller.'));
          return;
        }
        const previewUrl = canvas.toDataURL(
          JPEG_MIME,
          SLIP_PREVIEW_JPEG_QUALITY,
        );
        const stem =
          file.name.replace(/\.[^.]+$/, '').trim() || 'transfer-slip';
        resolve({
          blob,
          previewUrl,
          filename: `${stem}.jpg`,
          sizeBytes: blob.size,
        });
      },
      JPEG_MIME,
      SLIP_JPEG_QUALITY,
    );
  });
}
