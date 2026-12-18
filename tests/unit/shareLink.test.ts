import { describe, expect, it, vi } from 'vitest';
import { copyShareLink, shareLinkMessage } from '../../src/utils/shareLink';

const url = 'https://example.com/listings/pottery';

describe('copyShareLink', () => {
  it('copies the link and reports success', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const copied = await copyShareLink(url, { writeText });
    expect(writeText).toHaveBeenCalledWith(url);
    expect(copied).toBe(true);
    expect(shareLinkMessage(copied)).toBe('Link copied to clipboard');
  });

  it('reports a failed write', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    const copied = await copyShareLink(url, { writeText });
    expect(copied).toBe(false);
    expect(shareLinkMessage(copied)).toBe(
      "Couldn't copy the link. Copy it from the address bar.",
    );
  });

  it('reports a missing clipboard API', async () => {
    expect(await copyShareLink(url, undefined)).toBe(false);
    expect(await copyShareLink(url, {})).toBe(false);
  });
});
