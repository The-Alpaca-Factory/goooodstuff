export interface SlipQr {
  transRef: string;
  sendingBank: string | null;
}

const API_ID = '000001';

// CRC-16/CCITT-FALSE: polynomial 0x1021, initial value 0xFFFF, over the UTF-8 bytes (Thai merchant names)
export function crc16(text: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// EMVCo-style TLV: a 2 character tag, a 2 digit length in UTF-8 bytes, then the value
export function parseTlv(text: string): Map<string, string> | null {
  const bytes = new TextEncoder().encode(text);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const fields = new Map<string, string>();
  let i = 0;
  while (i < bytes.length) {
    const header = String.fromCharCode(...bytes.subarray(i, i + 4));
    const lengthText = header.slice(2);
    if (header.length < 4 || !/^\d{2}$/.test(lengthText)) return null;
    const length = Number(lengthText);
    const raw = bytes.subarray(i + 4, i + 4 + length);
    if (raw.length !== length) return null;
    try {
      fields.set(header.slice(0, 2), decoder.decode(raw));
    } catch {
      return null;
    }
    i += 4 + length;
  }
  return fields;
}

// Returns the bank reference of a Thai slip QR, or null for any other QR. The result is only a hint: the Worker re-reads the slip.
export function parseSlipQr(payload: string): SlipQr | null {
  const text = payload.trim();
  const crcIndex = text.lastIndexOf('9104');
  if (crcIndex < 0 || text.length !== crcIndex + 8) return null;
  if (
    crc16(text.slice(0, crcIndex + 4)) !==
    text.slice(crcIndex + 4).toUpperCase()
  ) {
    return null;
  }

  const fields = parseTlv(text);
  if (!fields || fields.get('51') !== 'TH') return null;
  const api = parseTlv(fields.get('00') ?? '');
  if (!api || api.get('00') !== API_ID) return null;
  const transRef = api.get('02')?.trim();
  if (!transRef) return null;
  return { transRef, sendingBank: api.get('01') ?? null };
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
}

const MAX_DECODE_DIMENSION = 2000;
const DETECT_TIMEOUT_MS = 2000;

// detect() can stay pending for ever (headless Chromium on macOS), so it gets a time limit
async function detectInTime(
  detector: BarcodeDetectorLike,
  bitmap: ImageBitmap,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<[]>((resolve) => {
    timer = setTimeout(resolve, DETECT_TIMEOUT_MS, []);
  });
  try {
    return await Promise.race([detector.detect(bitmap), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function decodeWithJsQr(bitmap: ImageBitmap): Promise<string | null> {
  const scale = Math.min(
    1,
    MAX_DECODE_DIMENSION / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, width, height);
  const { default: jsQR } = await import('jsqr');
  return (
    jsQR(context.getImageData(0, 0, width, height).data, width, height)?.data ??
    null
  );
}

// BarcodeDetector where the browser has it, jsQR otherwise. Null when no QR is readable.
export async function decodeSlipQrText(image: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(image);
    const Detector = (
      globalThis as {
        BarcodeDetector?: new (options: {
          formats: string[];
        }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    if (Detector) {
      try {
        const found = await detectInTime(
          new Detector({ formats: ['qr_code'] }),
          bitmap,
        );
        if (found[0]?.rawValue) return found[0].rawValue;
      } catch {
        // Fall through to jsQR
      }
    }
    return await decodeWithJsQr(bitmap);
  } catch {
    return null;
  }
}
