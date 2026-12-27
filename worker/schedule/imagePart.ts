// The phone's claim about a file is never used: type and size come from the bytes.
export interface ImagePart {
  type: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
  bytes: number;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
// Canvas output puts the size near the start, so the whole part is never decoded
const HEAD_CHARS = 65_536;

const ascii = (head: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...head.subarray(start, end));

function jpegSize(head: Uint8Array) {
  const view = new DataView(head.buffer);
  let at = 2;
  while (at + 9 <= head.length && head[at] === 0xff) {
    const marker = head[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    // SOF0 to SOF15 hold the size; C4, C8 and CC are tables in the same range
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    )
      return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

function webpSize(head: Uint8Array) {
  if (head.length < 30) return null;
  const view = new DataView(head.buffer);
  const uint24 = (at: number) =>
    head[at] | (head[at + 1] << 8) | (head[at + 2] << 16);
  switch (ascii(head, 12, 16)) {
    case 'VP8 ':
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    case 'VP8L': {
      const bits = view.getUint32(21, true);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >>> 14) & 0x3fff) + 1,
      };
    }
    case 'VP8X':
      return { width: uint24(24) + 1, height: uint24(27) + 1 };
    default:
      return null;
  }
}

/** Reads a base64 JPG, PNG or WebP. Null for anything else. */
export function readImagePart(base64: string): ImagePart | null {
  if (base64.length % 4 !== 0 || !BASE64.test(base64)) return null;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const bytes = (base64.length / 4) * 3 - padding;
  const head = Uint8Array.from(atob(base64.slice(0, HEAD_CHARS)), (char) =>
    char.charCodeAt(0),
  );
  let type: ImagePart['type'];
  let size: { width: number; height: number } | null = null;
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    type = 'image/jpeg';
    size = jpegSize(head);
  } else if (ascii(head, 0, 8) === '\x89PNG\r\n\x1a\n' && head.length >= 24) {
    type = 'image/png';
    const view = new DataView(head.buffer);
    size = { width: view.getUint32(16), height: view.getUint32(20) };
  } else if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') {
    type = 'image/webp';
    size = webpSize(head);
  } else {
    return null;
  }
  return size && size.width > 0 && size.height > 0
    ? { type, ...size, bytes }
    : null;
}
