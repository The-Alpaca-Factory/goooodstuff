import { describe, expect, it } from 'vitest';
import { mapPinTopPercent } from '../../src/utils/mapPinPosition';
import { SNAP_TOP_PERCENT } from '../../src/utils/resultsSheetSnap';

describe('mapPinTopPercent', () => {
  it('keeps y 85 and y 100 above the collapsed panel', () => {
    expect(mapPinTopPercent(85)).toBeLessThan(SNAP_TOP_PERCENT.collapsed - 4);
    expect(mapPinTopPercent(100)).toBeLessThan(SNAP_TOP_PERCENT.collapsed - 4);
  });

  it('keeps y 0 below the top edge and preserves order', () => {
    expect(mapPinTopPercent(0)).toBeGreaterThan(0);
    expect(mapPinTopPercent(20)).toBeLessThan(mapPinTopPercent(85));
  });

  it('clamps out-of-range values', () => {
    expect(mapPinTopPercent(150)).toBe(mapPinTopPercent(100));
    expect(mapPinTopPercent(-10)).toBe(mapPinTopPercent(0));
  });
});
