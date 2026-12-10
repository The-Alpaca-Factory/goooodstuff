import { TRANSFER_SLIP_MAX_BYTES } from '../services/bookingsService';
import type { PreparedSlip } from './transferSlip';

const MAX_SLIP_DIMENSION = 1280;
const SLIP_JPEG_QUALITY = 0.86;

export function compressSlipImage(file: File): Promise<PreparedSlip> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Invalid image file.'));
        return;
      }

      const img = new Image();
      img.onerror = () =>
        reject(
          new Error(
            'Please choose a valid JPG, PNG, or WebP Transfer Slip image.',
          ),
        );
      img.onload = () => {
        const { naturalWidth: w, naturalHeight: h } = img;
        if (!w || !h) {
          reject(new Error('Could not read image dimensions.'));
          return;
        }

        const scale = Math.min(1, MAX_SLIP_DIMENSION / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Image processing is unavailable in this browser.'));
          return;
        }

        // Canvas 2D cannot read CSS variables
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.imageSmoothingEnabled = scale < 1;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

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
            const previewUrl = canvas.toDataURL('image/jpeg', 0.8);
            const stem =
              file.name.replace(/\.[^.]+$/, '').trim() || 'transfer-slip';
            resolve({
              blob,
              previewUrl,
              filename: `${stem}.jpg`,
              sizeBytes: blob.size,
            });
          },
          'image/jpeg',
          SLIP_JPEG_QUALITY,
        );
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
