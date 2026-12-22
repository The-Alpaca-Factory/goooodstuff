// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savePromptPayQr } from '../../src/utils/promptpayQrDownload';

const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgo=';

describe('savePromptPayQr', () => {
  let downloads: { href: string; name: string }[];

  beforeEach(() => {
    vi.useFakeTimers();
    downloads = [];
    URL.createObjectURL = vi.fn(() => 'blob:qr');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloads.push({
        href: this.getAttribute('href') ?? '',
        name: this.download,
      });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('saves a data URL without fetching and revokes the URL after 1 s', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(await savePromptPayQr(PNG_DATA_URL, 'clay-ari')).toBe(true);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(downloads).toEqual([
      { href: 'blob:qr', name: 'promptpay-clay-ari.png' },
    ]);
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:qr');
  });

  it('fetches a remote URL and names the file by the blob type', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['x'], { type: 'image/png' }),
      }),
    );
    expect(await savePromptPayQr('https://x.test/qr', 'a')).toBe(true);
    expect(downloads[0].name).toBe('promptpay-a.png');
  });

  it('falls back to a jpg extension for other blob types', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        blob: async () => new Blob(['x'], { type: 'image/webp' }),
      }),
    );
    expect(await savePromptPayQr('https://x.test/qr', 'a')).toBe(true);
    expect(downloads[0].name).toBe('promptpay-a.jpg');
  });

  it('downloads nothing once it is no longer wanted', async () => {
    let wanted = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        wanted = false;
        return { ok: true, blob: async () => new Blob(['x']) };
      }),
    );
    await savePromptPayQr('https://x.test/qr', 'a', () => wanted);
    expect(downloads).toEqual([]);
  });

  it('returns false for a failed response without downloading', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    expect(await savePromptPayQr('https://x.test/qr', 'a')).toBe(false);
    expect(downloads).toEqual([]);
  });

  it('returns false when the fetch throws', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await savePromptPayQr('https://x.test/qr', 'a')).toBe(false);
  });
});
