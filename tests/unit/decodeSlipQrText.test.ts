import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeSlipQrText } from '../../src/utils/slipQr';

const jsQR = vi.hoisted(() => vi.fn());
vi.mock('jsqr', () => ({ default: jsQR }));

type Found = Array<{ rawValue: string }>;

const detect = vi.fn<() => Promise<Found>>();

beforeEach(() => {
  vi.useFakeTimers();
  detect.mockReset();
  jsQR.mockReset().mockReturnValue({ data: 'from-jsqr' });
  vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10 }));
  vi.stubGlobal(
    'BarcodeDetector',
    class {
      detect = detect;
    },
  );
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({
        drawImage: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(400) }),
      }),
    }),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function settle(): Promise<string | null | 'pending'> {
  let result: string | null | 'pending' = 'pending';
  void decodeSlipQrText(new Blob()).then((value) => {
    result = value;
  });
  await vi.advanceTimersByTimeAsync(2000);
  return result;
}

describe('decodeSlipQrText', () => {
  it('reads with jsQR when detect never settles', async () => {
    detect.mockReturnValue(new Promise<Found>(() => {}));
    expect(await settle()).toBe('from-jsqr');
  });

  it('gives null when detect never settles and jsQR finds no QR', async () => {
    detect.mockReturnValue(new Promise<Found>(() => {}));
    jsQR.mockReturnValue(null);
    expect(await settle()).toBeNull();
  });

  it('waits the full 2 seconds for detect', async () => {
    detect.mockReturnValue(
      new Promise<Found>((resolve) => {
        setTimeout(resolve, 1999, [{ rawValue: 'from-detector' }]);
      }),
    );
    expect(await settle()).toBe('from-detector');
    expect(jsQR).not.toHaveBeenCalled();
  });

  it('ignores a rejection that comes after the time limit', async () => {
    let reject: (reason: Error) => void = () => {};
    detect.mockReturnValue(
      new Promise<Found>((_, fail) => {
        reject = fail;
      }),
    );
    expect(await settle()).toBe('from-jsqr');
    // Vitest fails the run on an unhandled rejection
    reject(new Error('late'));
    await vi.advanceTimersByTimeAsync(0);
  });

  it('clears the timer when detect answers in time', async () => {
    detect.mockResolvedValue([{ rawValue: 'from-detector' }]);
    expect(await decodeSlipQrText(new Blob())).toBe('from-detector');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the timer and uses jsQR when detect rejects in time', async () => {
    detect.mockRejectedValue(new Error('unsupported'));
    expect(await decodeSlipQrText(new Blob())).toBe('from-jsqr');
    expect(vi.getTimerCount()).toBe(0);
  });
});
