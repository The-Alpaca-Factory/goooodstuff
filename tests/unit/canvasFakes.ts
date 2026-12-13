import { vi } from 'vitest';

export interface FakeCanvas {
  width: number;
  height: number;
  ctx: FakeContext | null;
  encodes: Array<{ type: string | undefined; quality: number | undefined }>;
  toDataURL: (type?: string, quality?: number) => string;
  toBlob: (
    cb: (blob: Blob | null) => void,
    type?: string,
    quality?: number,
  ) => void;
  getContext: () => FakeContext | null;
}

export interface FakeContext {
  fillStyle: string;
  imageSmoothingEnabled: boolean | undefined;
  imageSmoothingQuality: string | undefined;
  calls: string[];
  fillRect: (...a: number[]) => void;
  drawImage: (...a: unknown[]) => void;
}

export interface CanvasEnv {
  canvases: FakeCanvas[];
  setImage: (size: { w: number; h: number } | 'error') => void;
  setReaderResult: (result: string | null | 'error') => void;
  setPngLength: (length: number) => void;
  setBlobSize: (size: number | null) => void;
  setContextAvailable: (available: boolean) => void;
}

export function installCanvasFakes(): CanvasEnv {
  const env = {
    image: { w: 2000, h: 1000 } as { w: number; h: number } | 'error',
    reader: 'data:image/png;base64,AAAA' as string | null | 'error',
    pngLength: 10,
    blobSize: 1000 as number | null,
    contextAvailable: true,
  };
  const canvases: FakeCanvas[] = [];

  class FakeFileReader {
    result: string | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL() {
      queueMicrotask(() => {
        if (env.reader === 'error') {
          this.onerror?.();
          return;
        }
        this.result = env.reader;
        this.onload?.();
      });
    }
  }

  class FakeImage {
    naturalWidth = 0;
    naturalHeight = 0;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) {
      queueMicrotask(() => {
        if (env.image === 'error') {
          this.onerror?.();
          return;
        }
        this.naturalWidth = env.image.w;
        this.naturalHeight = env.image.h;
        this.onload?.();
      });
    }
  }

  const createCanvas = (): FakeCanvas => {
    const canvas: FakeCanvas = {
      width: 0,
      height: 0,
      ctx: null,
      encodes: [],
      getContext: () => {
        if (!env.contextAvailable) return null;
        canvas.ctx = {
          fillStyle: '',
          imageSmoothingEnabled: undefined,
          imageSmoothingQuality: undefined,
          calls: [],
          fillRect: (...a) => canvas.ctx!.calls.push(`fillRect ${a.join(',')}`),
          drawImage: (...a) =>
            canvas.ctx!.calls.push(`drawImage ${a.slice(1).join(',')}`),
        };
        return canvas.ctx;
      },
      toDataURL: (type, quality) => {
        canvas.encodes.push({ type, quality });
        const kind = type ?? 'image/png';
        const pad = kind === 'image/png' ? env.pngLength : 10;
        return `data:${kind};base64,`.padEnd(pad, 'A');
      },
      toBlob: (cb, type, quality) => {
        canvas.encodes.push({ type, quality });
        queueMicrotask(() =>
          cb(
            env.blobSize === null
              ? null
              : new Blob([new Uint8Array(env.blobSize)], { type }),
          ),
        );
      },
    };
    canvases.push(canvas);
    return canvas;
  };

  vi.stubGlobal('FileReader', FakeFileReader);
  vi.stubGlobal('Image', FakeImage);
  vi.stubGlobal('document', { createElement: createCanvas });

  return {
    canvases,
    setImage: (v) => {
      env.image = v;
    },
    setReaderResult: (v) => {
      env.reader = v;
    },
    setPngLength: (v) => {
      env.pngLength = v;
    },
    setBlobSize: (v) => {
      env.blobSize = v;
    },
    setContextAvailable: (v) => {
      env.contextAvailable = v;
    },
  };
}
