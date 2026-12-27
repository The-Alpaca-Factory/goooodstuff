import { describe, expect, it, vi } from 'vitest';
import {
  SCHEDULE_MAX_IMAGE_PART_BYTES,
  SCHEDULE_MAX_IMAGE_TOTAL_BYTES,
} from '../../shared/utils/scheduleImport';
import {
  encodeWithinLimits,
  ImageTooLarge,
  IMPORT_JPEG_QUALITIES,
} from '../../src/utils/scheduleImportImage';

const bytes = (count: number) => Buffer.alloc(count).toString('base64');

// A picture whose parts fit from this quality down
const encoder = (fitsAt: number, big: string[], small: string[]) =>
  vi.fn((quality: number) => ({
    parts: quality <= fitsAt ? small : big,
    gridParts: [],
  }));

describe('the JPEG quality of the picture parts', () => {
  const small = [bytes(SCHEDULE_MAX_IMAGE_PART_BYTES)];

  it('stays at the tested quality when the parts fit', async () => {
    const encode = encoder(1, small, small);
    await encodeWithinLimits(encode);
    expect(encode.mock.calls).toEqual([[0.85]]);
  });

  it('steps down while one part is too large', async () => {
    const big = [bytes(SCHEDULE_MAX_IMAGE_PART_BYTES + 1)];
    const encode = encoder(0.7, big, small);
    await expect(encodeWithinLimits(encode)).resolves.toMatchObject({
      parts: small,
    });
    expect(encode.mock.calls).toEqual([[0.85], [0.8], [0.75], [0.7]]);
  });

  it('steps down while the parts together are too large', async () => {
    const part = bytes(SCHEDULE_MAX_IMAGE_PART_BYTES);
    const count =
      SCHEDULE_MAX_IMAGE_TOTAL_BYTES / SCHEDULE_MAX_IMAGE_PART_BYTES;
    const fits = Array(count).fill(part);
    const encode = encoder(0.8, [...fits, bytes(1)], fits);
    await encodeWithinLimits(encode);
    expect(encode).toHaveBeenCalledTimes(2);
  });

  it('gives up at the floor', async () => {
    const big = [bytes(SCHEDULE_MAX_IMAGE_PART_BYTES + 1)];
    const encode = encoder(0, big, small);
    await expect(encodeWithinLimits(encode)).rejects.toThrow(ImageTooLarge);
    expect(encode).toHaveBeenCalledTimes(IMPORT_JPEG_QUALITIES.length);
    expect(IMPORT_JPEG_QUALITIES.at(-1)).toBe(0.5);
  });
});
