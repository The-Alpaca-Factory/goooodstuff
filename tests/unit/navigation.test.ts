import { describe, expect, it } from 'vitest';
import {
  createListingNavState,
  getListingOrigin,
  parseListingOrigin,
} from '../../src/utils/navigation';

describe('getActivityOrigin', () => {
  it.each(['/discover', '/profile', '/bookings', '/host'] as const)(
    'returns the valid origin %s',
    (from) => {
      expect(getListingOrigin({ from })).toBe(from);
      expect(getListingOrigin(createListingNavState(from))).toBe(from);
    }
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

describe('discover origin with at', () => {
  it.each([
    ['/discover?view=swipe', '/discover?view=swipe'],
    ['/discover?at=yoga-flow', '/discover?at=yoga-flow'],
    ['/discover?view=swipe&at=yoga-flow-2', '/discover?view=swipe&at=yoga-flow-2'],
    ['/discover?at=yoga-flow&view=swipe', '/discover?view=swipe&at=yoga-flow'],
  ])('accepts %s', (from, expected) => {
    expect(parseListingOrigin(from)).toBe(expected);
    expect(getListingOrigin({ from })).toBe(expected);
  });

  it.each([
    '/discover?foo=1',
    '/discover?view=map',
    '/discover?view=swipe&foo=bar',
    '/discover?at=Bad_Slug',
    '/discover?at=',
    `/discover?at=${'a'.repeat(81)}`,
    '/discover?at=a&at=b',
    '/discover?at=%2e%2e%2f',
    '/discover?at=%3Cscript%3E',
    '/discover?at=a%20b',
    '/discover/extra?at=a',
    '/discover#x',
    '//evil.com',
    '//evil.com/discover?at=a',
    'https://evil.com',
    'https://evil.com/discover?at=a',
    'javascript:alert(1)',
    '/discoverx',
  ])('rejects %s', (from) => {
    expect(parseListingOrigin(from)).toBeNull();
    expect(getListingOrigin({ from })).toBe('/discover');
  });
});
