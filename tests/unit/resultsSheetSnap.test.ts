import { describe, expect, it } from 'vitest';
import {
  nextSnapFromDrag,
  nextSnapFromKey,
  SNAP_TOP_PERCENT,
} from '../../src/utils/resultsSheetSnap';

describe('nextSnapFromDrag', () => {
  it('ignores drags shorter than 28 px', () => {
    expect(nextSnapFromDrag('mid', 27)).toBe('mid');
    expect(nextSnapFromDrag('mid', -27)).toBe('mid');
  });

  it('moves one position for drags from 28 to 180 px', () => {
    expect(nextSnapFromDrag('mid', 28)).toBe('collapsed');
    expect(nextSnapFromDrag('mid', -180)).toBe('expanded');
    expect(nextSnapFromDrag('collapsed', -100)).toBe('mid');
  });

  it('moves two positions for drags longer than 180 px', () => {
    expect(nextSnapFromDrag('collapsed', -181)).toBe('expanded');
    expect(nextSnapFromDrag('expanded', 181)).toBe('collapsed');
  });

  it('clamps at the ends', () => {
    expect(nextSnapFromDrag('collapsed', 300)).toBe('collapsed');
    expect(nextSnapFromDrag('expanded', -300)).toBe('expanded');
    expect(nextSnapFromDrag('mid', 300)).toBe('collapsed');
  });
});

describe('nextSnapFromKey', () => {
  it('moves one position with arrow keys', () => {
    expect(nextSnapFromKey('collapsed', 'ArrowUp')).toBe('mid');
    expect(nextSnapFromKey('mid', 'ArrowUp')).toBe('expanded');
    expect(nextSnapFromKey('expanded', 'ArrowDown')).toBe('mid');
    expect(nextSnapFromKey('mid', 'ArrowDown')).toBe('collapsed');
  });

  it('ignores other keys', () => {
    expect(nextSnapFromKey('mid', 'Enter')).toBe('mid');
  });
});

describe('SNAP_TOP_PERCENT', () => {
  it('uses 82 / 48 / 0 percent', () => {
    expect(SNAP_TOP_PERCENT).toEqual({ collapsed: 82, mid: 48, expanded: 0 });
  });
});
