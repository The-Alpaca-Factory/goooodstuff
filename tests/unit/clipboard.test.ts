import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyTextToClipboard } from '../../src/utils/browserActions';

describe('copyTextToClipboard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns true when the Clipboard API succeeds', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    expect(await copyTextToClipboard('x')).toBe(true);
  });

  it('returns false when the Clipboard API and the execCommand fallback both fail', async () => {
    vi.stubGlobal('navigator', {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    const textarea = {
      style: {},
      setAttribute: vi.fn(),
      focus: vi.fn(),
      select: vi.fn(),
    };
    vi.stubGlobal('document', {
      createElement: () => textarea,
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
      execCommand: vi.fn().mockReturnValue(false),
    });
    expect(await copyTextToClipboard('x')).toBe(false);
  });

  it('returns false when the fallback throws', async () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('document', {
      createElement: () => {
        throw new Error('no dom');
      },
    });
    expect(await copyTextToClipboard('x')).toBe(false);
  });

  describe('execCommand fallback', () => {
    const stubDom = (execCommand: () => boolean) => {
      const removeChild = vi.fn();
      const textarea = {
        style: {},
        setAttribute: vi.fn(),
        focus: vi.fn(),
        select: vi.fn(),
      };
      vi.stubGlobal('document', {
        createElement: () => textarea,
        body: { appendChild: vi.fn(), removeChild },
        execCommand,
      });
      return { removeChild, textarea };
    };

    it('returns true when the Clipboard API is missing and execCommand succeeds', async () => {
      vi.stubGlobal('navigator', {});
      stubDom(() => true);
      expect(await copyTextToClipboard('x')).toBe(true);
    });

    it('returns true when the Clipboard API rejects and execCommand succeeds', async () => {
      vi.stubGlobal('navigator', {
        clipboard: {
          writeText: vi.fn().mockRejectedValue(new Error('denied')),
        },
      });
      stubDom(() => true);
      expect(await copyTextToClipboard('x')).toBe(true);
    });

    it('removes the textarea after success', async () => {
      vi.stubGlobal('navigator', {});
      const { removeChild, textarea } = stubDom(() => true);
      await copyTextToClipboard('x');
      expect(removeChild).toHaveBeenCalledWith(textarea);
    });

    it('removes the textarea after execCommand returns false', async () => {
      vi.stubGlobal('navigator', {});
      const { removeChild, textarea } = stubDom(() => false);
      expect(await copyTextToClipboard('x')).toBe(false);
      expect(removeChild).toHaveBeenCalledWith(textarea);
    });

    it('removes the textarea after execCommand throws', async () => {
      vi.stubGlobal('navigator', {});
      const { removeChild, textarea } = stubDom(() => {
        throw new Error('boom');
      });
      expect(await copyTextToClipboard('x')).toBe(false);
      expect(removeChild).toHaveBeenCalledWith(textarea);
    });
  });
});
