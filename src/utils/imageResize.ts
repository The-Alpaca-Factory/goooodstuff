export interface ImageResizeErrors {
  read: string;
  invalid: string;
  decode: string;
  noContext: string;
}

export interface ImageResizeOptions {
  maxDimension: number;
  // Callers differ today: only some set smoothing, and only on downscale
  smoothOnDownscale: boolean;
  errors: ImageResizeErrors;
}

export const JPEG_MIME = 'image/jpeg';
export const PNG_MIME = 'image/png';

export const LISTING_PHOTO_MAX_DIMENSION = 1440;
export const LISTING_PHOTO_JPEG_QUALITY = 0.82;
export const MAX_LISTING_PHOTOS = 8;

export const LISTING_PHOTO_RESIZE_ERRORS: ImageResizeErrors = {
  read: 'Could not read selected file.',
  invalid: 'Invalid image data.',
  decode: 'File is not a supported image.',
  noContext: 'Canvas compression is unavailable.',
};

export async function compressListingPhotoToDataUrl(
  file: File,
): Promise<string> {
  const canvas = await resizeImageToCanvas(file, {
    maxDimension: LISTING_PHOTO_MAX_DIMENSION,
    smoothOnDownscale: true,
    errors: LISTING_PHOTO_RESIZE_ERRORS,
  });
  try {
    return canvas.toDataURL(JPEG_MIME, LISTING_PHOTO_JPEG_QUALITY);
  } catch {
    throw new Error('Could not compress this image.');
  }
}

export function resizeImageToCanvas(
  file: File,
  { maxDimension, smoothOnDownscale, errors }: ImageResizeOptions,
): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(errors.read));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error(errors.invalid));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error(errors.decode));
      img.onload = () => {
        const { naturalWidth: w, naturalHeight: h } = img;
        if (!w || !h) {
          reject(new Error('Could not read image dimensions.'));
          return;
        }

        const scale = Math.min(1, maxDimension / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error(errors.noContext));
          return;
        }

        // Canvas 2D cannot read CSS variables
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        if (smoothOnDownscale) {
          ctx.imageSmoothingEnabled = scale < 1;
          ctx.imageSmoothingQuality = 'high';
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
