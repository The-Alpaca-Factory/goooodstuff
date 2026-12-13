// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compressSlipImage } from '../../src/utils/transferSlipImage';

interface ImageSetup {
  width?: number;
  height?: number;
  fail?: boolean;
}

interface CanvasSetup {
  noContext?: boolean;
  blobSize?: number | null;
}

let image: ImageSetup;
let canvasSetup: CanvasSetup;
let canvas: { width: number; height: number };
let drawn: { w: number; h: number } | null;

class FakeImage {
  naturalWidth = 0;
  naturalHeight = 0;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_value: string) {
    queueMicrotask(() => {
      if (image.fail) {
        this.onerror?.();
        return;
      }
      this.naturalWidth = image.width ?? 0;
      this.naturalHeight = image.height ?? 0;
      this.onload?.();
    });
  }
}

function jpegFile(name: string): File {
  return new File(['x'], name, { type: 'image/jpeg' });
}

describe('compressSlipImage', () => {
  beforeEach(() => {
    image = { width: 800, height: 600 };
    canvasSetup = { blobSize: 1000 };
    drawn = null;
    vi.stubGlobal('Image', FakeImage);
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      if (tag !== 'canvas') return realCreate(tag);
      canvas = {
        width: 0,
        height: 0,
        getContext: () =>
          canvasSetup.noContext
            ? null
            : {
                fillRect: vi.fn(),
                drawImage: (
                  _i: unknown,
                  _x: number,
                  _y: number,
                  w: number,
                  h: number,
                ) => {
                  drawn = { w, h };
                },
              },
        toBlob: (cb: (b: Blob | null) => void) => {
          const size = canvasSetup.blobSize;
          cb(
            size === null || size === undefined
              ? null
              : new Blob([new Uint8Array(size)]),
          );
        },
        toDataURL: () => 'data:image/jpeg;base64,PREVIEW',
      } as unknown as typeof canvas;
      return canvas as unknown as HTMLCanvasElement;
    }) as typeof document.createElement);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('returns the compressed blob, preview, jpg filename and size', async () => {
    const slip = await compressSlipImage(jpegFile('receipt.png'));
    expect(slip.filename).toBe('receipt.jpg');
    expect(slip.sizeBytes).toBe(1000);
    expect(slip.blob.size).toBe(1000);
    expect(slip.previewUrl).toBe('data:image/jpeg;base64,PREVIEW');
  });

  it('keeps a small image at its natural size', async () => {
    await compressSlipImage(jpegFile('a.jpg'));
    expect(drawn).toEqual({ w: 800, h: 600 });
  });

  it('scales a large image so its long edge is 1280 px', async () => {
    image = { width: 2560, height: 1280 };
    await compressSlipImage(jpegFile('a.jpg'));
    expect(drawn).toEqual({ w: 1280, h: 640 });
  });

  it('uses transfer-slip when the file name has no stem', async () => {
    const slip = await compressSlipImage(jpegFile('.png'));
    expect(slip.filename).toBe('transfer-slip.jpg');
  });

  it('rejects an image that fails to decode', async () => {
    image = { fail: true };
    await expect(compressSlipImage(jpegFile('a.jpg'))).rejects.toThrow(
      'Please choose a valid JPG, PNG, or WebP Transfer Slip image.',
    );
  });

  it('rejects an image with no dimensions', async () => {
    image = { width: 0, height: 0 };
    await expect(compressSlipImage(jpegFile('a.jpg'))).rejects.toThrow(
      'Could not read image dimensions.',
    );
  });

  it('rejects when the canvas has no 2D context', async () => {
    canvasSetup = { noContext: true };
    await expect(compressSlipImage(jpegFile('a.jpg'))).rejects.toThrow(
      'Image processing is unavailable in this browser.',
    );
  });

  it('rejects when the canvas cannot produce a blob', async () => {
    canvasSetup = { blobSize: null };
    await expect(compressSlipImage(jpegFile('a.jpg'))).rejects.toThrow(
      'Failed to optimize Transfer Slip image.',
    );
  });

  it('rejects a blob over 5 MB', async () => {
    canvasSetup = { blobSize: 5 * 1024 * 1024 + 1 };
    await expect(compressSlipImage(jpegFile('a.jpg'))).rejects.toThrow(
      'Transfer Slip image must be 5 MB or smaller.',
    );
  });

  it('rejects when the file cannot be read', async () => {
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(
      function (this: FileReader) {
        queueMicrotask(() =>
          this.onerror?.(new ProgressEvent('error') as never),
        );
      },
    );
    await expect(compressSlipImage(jpegFile('a.jpg'))).rejects.toThrow(
      'Could not read the selected image file.',
    );
  });

  it('rejects when the file reads as an empty string', async () => {
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(
      function (this: FileReader) {
        queueMicrotask(() => {
          Object.defineProperty(this, 'result', { value: '' });
          this.onload?.(new ProgressEvent('load') as never);
        });
      },
    );
    await expect(compressSlipImage(jpegFile('a.jpg'))).rejects.toThrow(
      'Invalid image file.',
    );
  });
});
