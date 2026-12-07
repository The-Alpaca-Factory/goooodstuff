import { describe, expect, it } from 'vitest';
import { qrDataUrlToBlob } from '../../src/utils/promptpayQrFile';

describe('qrDataUrlToBlob', () => {
  it('decodes a PNG data URL', () => {
    const parsed = qrDataUrlToBlob('data:image/png;base64,aGVsbG8=');
    expect(parsed?.ext).toBe('png');
    expect(parsed?.blob.type).toBe('image/png');
    expect(parsed?.blob.size).toBe(5);
  });

  it('uses jpg for other image types', () => {
    expect(qrDataUrlToBlob('data:image/webp;base64,aGVsbG8=')?.ext).toBe('jpg');
  });

  it('returns null for non-image or invalid input', () => {
    expect(qrDataUrlToBlob('https://x.test/qr.png')).toBeNull();
    expect(qrDataUrlToBlob('data:text/plain;base64,aGVsbG8=')).toBeNull();
    expect(qrDataUrlToBlob('data:image/png;base64,***')).toBeNull();
  });
});
