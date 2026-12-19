import { describe, expect, it, vi } from 'vitest';
import { buildShareUrl, shareLink } from '../../src/utils/shareLink';

const url = 'https://example.com/listings/pottery';
const title = 'Pottery';

describe('shareLink', () => {
  it('shares with the share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await shareLink(title, url, { share })).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title, url });
  });

  it('does nothing more when the share sheet is closed', async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException('closed', 'AbortError'));
    const writeText = vi.fn();
    expect(
      await shareLink(title, url, { share, clipboard: { writeText } }),
    ).toBe('closed');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the link with no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await shareLink(title, url, { clipboard: { writeText } })).toBe(
      'copied',
    );
    expect(writeText).toHaveBeenCalledWith(url);
  });

  it('copies the link when the share sheet fails', async () => {
    const share = vi.fn().mockRejectedValue(new Error('nope'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(
      await shareLink(title, url, { share, clipboard: { writeText } }),
    ).toBe('copied');
  });

  it('fails when nothing can share or copy', async () => {
    expect(await shareLink(title, url, {})).toBe('failed');
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    expect(await shareLink(title, url, { clipboard: { writeText } })).toBe(
      'failed',
    );
  });
});

describe('buildShareUrl', () => {
  it('uses the root base path', () => {
    expect(buildShareUrl('/listings/pottery', 'https://a.co', '/')).toBe(
      'https://a.co/listings/pottery',
    );
  });

  it('follows a /sub/ base path', () => {
    expect(buildShareUrl('/listings/pottery', 'https://a.co', '/sub/')).toBe(
      'https://a.co/sub/listings/pottery',
    );
  });
});
