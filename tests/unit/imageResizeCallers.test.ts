import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compressImageToDataUrl } from '../../src/components/host/CoverPhotoPicker';
import { optimizeQrImageToDataUrl } from '../../src/components/host/PromptPayQrUploader';
import { compressSlipImage } from '../../src/utils/transferSlipImage';
import { compressListingPhotoToDataUrl } from '../../src/utils/imageResize';
import { installCanvasFakes, type CanvasEnv } from './canvasFakes';

const file = (name = 'photo.png') => new File(['x'], name);

let env: CanvasEnv;
beforeEach(() => {
  env = installCanvasFakes();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cover photo resize', () => {
  it('downsizes to 800px as JPEG 0.78 with a white backing and no smoothing settings', async () => {
    env.setImage({ w: 2000, h: 1000 });
    const url = await compressImageToDataUrl(file());
    const canvas = env.canvases[0];
    expect([canvas.width, canvas.height]).toEqual([800, 400]);
    expect(canvas.encodes).toEqual([{ type: 'image/jpeg', quality: 0.78 }]);
    expect(url.startsWith('data:image/jpeg')).toBe(true);
    expect(canvas.ctx?.fillStyle).toBe('#ffffff');
    expect(canvas.ctx?.calls).toEqual([
      'fillRect 0,0,800,400',
      'drawImage 0,0,800,400',
    ]);
    expect(canvas.ctx?.imageSmoothingEnabled).toBeUndefined();
  });

  it('never upscales', async () => {
    env.setImage({ w: 300, h: 200 });
    await compressImageToDataUrl(file());
    expect([env.canvases[0].width, env.canvases[0].height]).toEqual([300, 200]);
  });

  it('keeps today error messages', async () => {
    env.setReaderResult('error');
    await expect(compressImageToDataUrl(file())).rejects.toThrow(
      'Could not read selected file.',
    );
    env.setReaderResult('');
    await expect(compressImageToDataUrl(file())).rejects.toThrow(
      'Invalid image data.',
    );
    env.setReaderResult('data:x');
    env.setImage('error');
    await expect(compressImageToDataUrl(file())).rejects.toThrow(
      'File is not a supported image.',
    );
    env.setImage({ w: 0, h: 0 });
    await expect(compressImageToDataUrl(file())).rejects.toThrow(
      'Could not read image dimensions.',
    );
    env.setImage({ w: 10, h: 10 });
    env.setContextAvailable(false);
    await expect(compressImageToDataUrl(file())).rejects.toThrow(
      'Canvas compression is unavailable.',
    );
  });
});

describe('PromptPay QR resize', () => {
  it('downsizes to 640px with smoothing and returns PNG when small', async () => {
    env.setImage({ w: 1280, h: 1280 });
    env.setPngLength(100);
    const url = await optimizeQrImageToDataUrl(file());
    const canvas = env.canvases[0];
    expect([canvas.width, canvas.height]).toEqual([640, 640]);
    expect(canvas.ctx?.imageSmoothingEnabled).toBe(true);
    expect(canvas.ctx?.imageSmoothingQuality).toBe('high');
    expect(canvas.encodes).toEqual([{ type: 'image/png', quality: undefined }]);
    expect(url.startsWith('data:image/png')).toBe(true);
  });

  it('falls back to JPEG 0.92 when the PNG data URL exceeds 180000 characters', async () => {
    env.setImage({ w: 1280, h: 1280 });
    env.setPngLength(180_001);
    const url = await optimizeQrImageToDataUrl(file());
    expect(env.canvases[0].encodes).toEqual([
      { type: 'image/png', quality: undefined },
      { type: 'image/jpeg', quality: 0.92 },
    ]);
    expect(url.startsWith('data:image/jpeg')).toBe(true);
  });

  it('keeps a PNG of exactly 180000 characters', async () => {
    env.setImage({ w: 100, h: 100 });
    env.setPngLength(180_000);
    const url = await optimizeQrImageToDataUrl(file());
    expect(url.startsWith('data:image/png')).toBe(true);
  });

  it('turns smoothing off when the image is not downscaled', async () => {
    env.setImage({ w: 300, h: 300 });
    await optimizeQrImageToDataUrl(file());
    expect(env.canvases[0].ctx?.imageSmoothingEnabled).toBe(false);
    expect([env.canvases[0].width, env.canvases[0].height]).toEqual([300, 300]);
  });

  it('keeps today error messages', async () => {
    env.setReaderResult('error');
    await expect(optimizeQrImageToDataUrl(file())).rejects.toThrow(
      'Could not read selected file.',
    );
    env.setReaderResult('');
    await expect(optimizeQrImageToDataUrl(file())).rejects.toThrow(
      'Invalid image data.',
    );
    env.setReaderResult('data:x');
    env.setImage('error');
    await expect(optimizeQrImageToDataUrl(file())).rejects.toThrow(
      'Please choose a valid PNG, JPG, or WebP QR image.',
    );
    env.setImage({ w: 0, h: 0 });
    await expect(optimizeQrImageToDataUrl(file())).rejects.toThrow(
      'Could not read image dimensions.',
    );
    env.setImage({ w: 10, h: 10 });
    env.setContextAvailable(false);
    await expect(optimizeQrImageToDataUrl(file())).rejects.toThrow(
      'Canvas processing is unavailable.',
    );
  });
});

describe('Transfer Slip resize', () => {
  it('downsizes to 1280px, encodes JPEG 0.86 and builds a 0.8 preview', async () => {
    env.setImage({ w: 2560, h: 1280 });
    env.setBlobSize(1000);
    const result = await compressSlipImage(file('My Slip.png'));
    const canvas = env.canvases[0];
    expect([canvas.width, canvas.height]).toEqual([1280, 640]);
    expect(canvas.ctx?.imageSmoothingEnabled).toBe(true);
    expect(canvas.ctx?.imageSmoothingQuality).toBe('high');
    expect(canvas.encodes).toEqual([
      { type: 'image/jpeg', quality: 0.86 },
      { type: 'image/jpeg', quality: 0.8 },
    ]);
    expect(result.filename).toBe('My Slip.jpg');
    expect(result.sizeBytes).toBe(1000);
    expect(result.blob.type).toBe('image/jpeg');
    expect(result.previewUrl.startsWith('data:image/jpeg')).toBe(true);
  });

  it('keeps today error messages', async () => {
    env.setReaderResult('error');
    await expect(compressSlipImage(file())).rejects.toThrow(
      'Could not read the selected image file.',
    );
    env.setReaderResult('');
    await expect(compressSlipImage(file())).rejects.toThrow(
      'Invalid image file.',
    );
    env.setReaderResult('data:x');
    env.setImage('error');
    await expect(compressSlipImage(file())).rejects.toThrow(
      'Please choose a valid JPG, PNG, or WebP Transfer Slip image.',
    );
    env.setImage({ w: 0, h: 0 });
    await expect(compressSlipImage(file())).rejects.toThrow(
      'Could not read image dimensions.',
    );
    env.setImage({ w: 10, h: 10 });
    env.setContextAvailable(false);
    await expect(compressSlipImage(file())).rejects.toThrow(
      'Image processing is unavailable in this browser.',
    );
    env.setContextAvailable(true);
    env.setBlobSize(null);
    await expect(compressSlipImage(file())).rejects.toThrow(
      'Failed to optimize Transfer Slip image.',
    );
    env.setBlobSize(5 * 1024 * 1024 + 1);
    await expect(compressSlipImage(file())).rejects.toThrow(
      'Transfer Slip image must be 5 MB or smaller.',
    );
  });
});

describe('multi-photo listing upload resize', () => {
  it('downsizes to max 1440px with high smoothing as JPEG 0.82', async () => {
    env.setImage({ w: 2880, h: 3600 });
    const url = await compressListingPhotoToDataUrl(file('roll.jpg'));
    const canvas = env.canvases[0];
    expect([canvas.width, canvas.height]).toEqual([1152, 1440]);
    expect(canvas.ctx?.imageSmoothingEnabled).toBe(true);
    expect(canvas.ctx?.imageSmoothingQuality).toBe('high');
    expect(canvas.encodes).toEqual([{ type: 'image/jpeg', quality: 0.82 }]);
    expect(url.startsWith('data:image/jpeg')).toBe(true);
  });

  it('never upscales smaller camera-roll photos and skips smoothing', async () => {
    env.setImage({ w: 900, h: 1125 });
    await compressListingPhotoToDataUrl(file('small.jpg'));
    const canvas = env.canvases[0];
    expect([canvas.width, canvas.height]).toEqual([900, 1125]);
    expect(canvas.ctx?.imageSmoothingEnabled).toBe(false);
    expect(canvas.encodes).toEqual([{ type: 'image/jpeg', quality: 0.82 }]);
  });
});
