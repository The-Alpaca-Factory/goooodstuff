// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadCsvFile } from '../../src/utils/guestListFileActions';

describe('downloadCsvFile', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('downloads a BOM-prefixed UTF-8 CSV and revokes the URL after 1 s', async () => {
    vi.useFakeTimers();
    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((b: Blob) => {
      blob = b;
      return 'blob:guests';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    downloadCsvFile('a,b', 'guests.csv');
    const clicked = click.mock.contexts[0] as HTMLAnchorElement;

    expect(clicked.getAttribute('href')).toBe('blob:guests');
    expect(clicked.getAttribute('download')).toBe('guests.csv');
    expect(document.body.querySelector('a')).toBeNull();
    expect(blob?.type).toBe('text/csv;charset=utf-8;');
    const bytes = new Uint8Array((await blob?.arrayBuffer()) ?? []);
    expect([...bytes]).toEqual([0xef, 0xbb, 0xbf, 0x61, 0x2c, 0x62]);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:guests');
  });
});
