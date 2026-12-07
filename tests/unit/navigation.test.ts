import { describe, expect, it } from 'vitest';
import {
  appendRedirectQuery,
  createListingNavState,
  getListingOrigin,
  parseListingOrigin,
  parseSafeRedirectPath,
  resolveAuthRedirect,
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

describe('auth redirect helpers', () => {
  it.each([
    '/discover',
    '/bookings',
    '/listings/pottery-ari/book',
    '/listings/pottery-ari/book?date=2026-12-10&time=14%3A00',
  ])('accepts safe internal path %s', (target) => {
    expect(parseSafeRedirectPath(target)).toBe(target);
  });

  it.each([
    '',
    'discover',
    '//evil.com',
    'https://evil.com/discover',
    'javascript:alert(1)',
    '/listings\\evil',
    '/listings/a\n/b',
    '/login',
    '/login?redirect=%2Fdiscover',
    '/onboarding',
    '/onboarding?redirect=%2Fdiscover',
    '/onboarding/explore',
  ])('rejects unsafe or looping path %s', (target) => {
    expect(parseSafeRedirectPath(target)).toBeNull();
  });

  it('prefers the redirect query param over state.from', () => {
    expect(
      resolveAuthRedirect('?redirect=%2Flistings%2Fclay%2Fbook', {
        from: '/bookings',
      })
    ).toBe('/listings/clay/book');
    expect(resolveAuthRedirect('', { from: '/bookings' })).toBe('/bookings');
    expect(resolveAuthRedirect('?redirect=//evil.com', { from: '/bookings' })).toBe(
      '/bookings'
    );
  });

  it('appends a redirect query param cleanly', () => {
    expect(appendRedirectQuery('/onboarding', null)).toBe('/onboarding');
    expect(
      appendRedirectQuery('/onboarding', '/listings/clay/book')
    ).toBe('/onboarding?redirect=%2Flistings%2Fclay%2Fbook');
    expect(
      appendRedirectQuery('/onboarding?foo=1', '/listings/clay/book')
    ).toBe('/onboarding?foo=1&redirect=%2Flistings%2Fclay%2Fbook');
  });
});
