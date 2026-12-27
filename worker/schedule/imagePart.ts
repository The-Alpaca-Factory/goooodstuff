// The phone's claim about a file is never used: type and size come from the bytes.
export interface ImagePart {
  type: ImageType;
  width: number;
  height: number;
  bytes: number;
}

type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

/** For a part that readImagePart accepted: the first characters are enough, so no second scan. */
export const imageTypeOf = (base64: string): ImageType =>
  base64.startsWith('/9j/')
    ? 'image/jpeg'
    : base64.startsWith('iVBOR')
      ? 'image/png'
      : 'image/webp';

// Workers Free allows 10 ms of CPU: one native atob, then only the bytes the header needs
function decode(base64: string) {
  if (base64.length % 4 !== 0) return null;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  try {
    const binary = atob(base64);
    // atob skips white space, which makes the result shorter than the input says
    return binary.length === (base64.length / 4) * 3 - padding ? binary : null;
  } catch {
    return null;
  }
}

const at = (data: string, index: number) => data.charCodeAt(index);
const be16 = (data: string, i: number) => (at(data, i) << 8) | at(data, i + 1);
const be32 = (data: string, i: number) =>
  be16(data, i) * 0x10000 + be16(data, i + 2);
const le16 = (data: string, i: number) => at(data, i) | (at(data, i + 1) << 8);
const le24 = (data: string, i: number) =>
  le16(data, i) | (at(data, i + 2) << 16);

function jpegSize(data: string) {
  let i = 2;
  while (i + 9 <= data.length && at(data, i) === 0xff) {
    const marker = at(data, i + 1);
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    // SOF0 to SOF15 hold the size; C4, C8 and CC are tables in the same range
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    )
      return { width: be16(data, i + 7), height: be16(data, i + 5) };
    i += 2 + be16(data, i + 2);
  }
  return null;
}

function webpSize(data: string) {
  if (data.length < 30) return null;
  switch (data.slice(12, 16)) {
    case 'VP8 ':
      return {
        width: le16(data, 26) & 0x3fff,
        height: le16(data, 28) & 0x3fff,
      };
    case 'VP8L': {
      const bits = le16(data, 21) + le16(data, 23) * 0x10000;
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >>> 14) & 0x3fff) + 1,
      };
    }
    case 'VP8X':
      return { width: le24(data, 24) + 1, height: le24(data, 27) + 1 };
    default:
      return null;
  }
}

/** Reads a base64 JPG, PNG or WebP. Null for anything else. */
export function readImagePart(base64: string): ImagePart | null {
  const data = decode(base64);
  if (!data) return null;
  let size: { width: number; height: number } | null = null;
  if (data.startsWith('\xff\xd8\xff')) {
    size = jpegSize(data);
  } else if (data.startsWith('\x89PNG\r\n\x1a\n') && data.length >= 24) {
    size = { width: be32(data, 16), height: be32(data, 20) };
  } else if (data.startsWith('RIFF') && data.slice(8, 12) === 'WEBP') {
    size = webpSize(data);
  }
  return size && size.width > 0 && size.height > 0
    ? { type: imageTypeOf(base64), ...size, bytes: data.length }
    : null;
}
