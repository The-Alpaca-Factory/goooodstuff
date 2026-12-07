import { describe, expect, it } from 'vitest';
import {
  createListingNavState,
  getListingOrigin,
} from '../../src/utils/navigation';

describe('getActivityOrigin', () => {
  it.each(['/discover', '/profile', '/bookings', '/host'] as const)(
    'returns the valid origin %s',
    (from) => {
      expect(getListingOrigin({ from })).toBe(from);
      expect(getListingOrigin(createListingNavState(from))).toBe(from);
    },
  );

  it('falls back to /discover for missing state', () => {
    expect(getListingOrigin(undefined)).toBe('/discover');
    expect(getListingOrigin(null)).toBe('/discover');
    expect(getListingOrigin({})).toBe('/discover');
    expect(getListingOrigin('/profile')).toBe('/discover');
  });

  it('falls back to /discover for booking and activity routes', () => {
    expect(getListingOrigin({ from: '/booking/abc' })).toBe('/discover');
    expect(getListingOrigin({ from: '/activity/abc' })).toBe('/discover');
    expect(getListingOrigin({ from: '/listings/abc' })).toBe('/discover');
  });

  it('falls back to /discover for non-string origins', () => {
    expect(getListingOrigin({ from: 1 })).toBe('/discover');
    expect(getListingOrigin({ from: null })).toBe('/discover');
  });
});
