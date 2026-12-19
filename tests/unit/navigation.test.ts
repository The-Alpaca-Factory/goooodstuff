import { describe, expect, it } from 'vitest';
import {
  getNotificationsOriginForPath,
  appendRedirectQuery,
  createListingNavState,
  getListingOrigin,
  parseSafeRedirectPath,
  resolveAuthRedirect,
  getGuestDetails,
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
      }),
    ).toBe('/listings/clay/book');
    expect(resolveAuthRedirect('', { from: '/bookings' })).toBe('/bookings');
    expect(
      resolveAuthRedirect('?redirect=//evil.com', { from: '/bookings' }),
    ).toBe('/bookings');
  });

  it('appends a redirect query param cleanly', () => {
    expect(appendRedirectQuery('/onboarding', null)).toBe('/onboarding');
    expect(appendRedirectQuery('/onboarding', '/listings/clay/book')).toBe(
      '/onboarding?redirect=%2Flistings%2Fclay%2Fbook',
    );
    expect(
      appendRedirectQuery('/onboarding?foo=1', '/listings/clay/book'),
    ).toBe('/onboarding?foo=1&redirect=%2Flistings%2Fclay%2Fbook');
  });
});

describe('getGuestDetails', () => {
  it('reads trimmed guest details from navigation state', () => {
    const state = createListingNavState('/discover', {
      name: ' Nok ',
      contact: '081-555-0199',
      note: 'Vegetarian',
    });
    expect(getGuestDetails(state)).toEqual({
      name: 'Nok',
      contact: '081-555-0199',
      note: 'Vegetarian',
    });
  });

  it('returns nothing for missing or malformed state', () => {
    expect(getGuestDetails(undefined)).toEqual({});
    expect(getGuestDetails({ from: '/discover' })).toEqual({});
    expect(getGuestDetails({ guest: 'Nok' })).toEqual({});
    expect(getGuestDetails({ guest: { name: 42, contact: '  ' } })).toEqual({});
  });

  it('caps very long values', () => {
    const state = { guest: { note: 'x'.repeat(5000) } };
    expect(getGuestDetails(state).note).toHaveLength(1000);
  });

  it('keeps the origin when guest details are added', () => {
    const state = createListingNavState('/bookings', { contact: '0812345678' });
    expect(getListingOrigin(state)).toBe('/bookings');
  });
});

describe('getNotificationsOriginForPath', () => {
  it.each([
    ['/host', '/host'],
    ['/host/listings/new', '/host'],
    ['/bookings', '/bookings'],
    ['/profile', '/profile'],
    ['/discover', '/discover'],
    ['/listings/pottery', '/discover'],
    ['/hostile', '/discover'],
  ])('maps %s to %s', (path, origin) => {
    expect(getNotificationsOriginForPath(path)).toBe(origin);
  });
});
