import { describe, expect, it } from 'vitest';
import { formatBytes } from '../../src/utils/transferSlip';

describe('formatBytes', () => {
  it('formats bytes, kilobytes and megabytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(1024 * 1024 * 1.5)).toBe('1.5 MB');
  });
});
