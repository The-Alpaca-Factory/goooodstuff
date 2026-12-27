import { describe, expect, it } from 'vitest';
import {
  getNotificationsOriginForPath,
  appendRedirectQuery,
  createListingNavState,
  getListingOrigin,
  createStudioScheduleOrigin,
  getOriginTarget,
  getListingScheduleLink,
  getScheduleOrigin,
  getScheduleTarget,
  getStudioSchedulePath,
  withOriginParam,
  parseSafeRedirectPath,
  resolveAuthRedirect,
  getGuestDetails,
} from '../../shared/utils/navigation';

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

describe('Studio Schedule origins', () => {
  const studio = getStudioSchedulePath('clay-house');
  const fromListing = createStudioScheduleOrigin(
    'clay-house',
    '/listings/wheel-1',
  );

  it('accepts a Studio Schedule, with or without its own origin', () => {
    expect(getListingOrigin({ from: studio })).toBe(studio);
    expect(getListingOrigin({ from: fromListing })).toBe(fromListing);
    expect(createStudioScheduleOrigin('clay-house', '/discover')).toBe(studio);
  });

  it.each([
    '/studios/',
    '/studios/a/b',
    '/studios/..',
    '/studios/a#x',
    '/studios/a?x=1',
    '/studios/a?from=',
    '/studios/a?from=%2Fadmin',
    '/studios/a?from=%2Fstudios%2Fb',
    '/studios/a?from=%2F%2Fevil.example',
    '/studios/a?from=%2Fhost&x=1',
    '//evil.example/studios/a',
  ])('refuses %s', (from) => {
    expect(getListingOrigin({ from })).toBe('/discover');
    expect(getListingOrigin(null, `?from=${encodeURIComponent(from)}`)).toBe(
      '/discover',
    );
  });

  it('reads the URL only with no state', () => {
    const search = `?from=${encodeURIComponent(studio)}`;
    expect(getListingOrigin(null, search)).toBe(studio);
    expect(getListingOrigin({ from: '/bookings' }, search)).toBe('/bookings');
    expect(getListingOrigin(null, '?from=%2Fhost')).toBe('/host');
    expect(getListingOrigin(null, '?from=%2Fadmin')).toBe('/discover');
  });

  it('gives a Studio Schedule its origin back in state', () => {
    expect(getOriginTarget(fromListing)).toEqual({
      to: studio,
      state: { from: '/listings/wheel-1' },
    });
    expect(getOriginTarget(studio)).toEqual({ to: studio, state: null });
    expect(getOriginTarget('/host')).toEqual({ to: '/host', state: null });
  });

  it('validates the origin of the Studio Schedule itself', () => {
    expect(getScheduleOrigin({ from: '/listings/wheel-1' })).toBe(
      '/listings/wheel-1',
    );
    expect(getScheduleOrigin({ from: '/host' })).toBe('/host');
    expect(getScheduleOrigin(null)).toBe('/discover');
    expect(getScheduleOrigin({ from: studio })).toBe('/discover');
    expect(getScheduleOrigin({ from: '/listings/a/book' })).toBe('/discover');
  });

  it.each(['/profile', '/bookings', '/host', fromListing] as const)(
    'adds %s to a sign-in return URL',
    (origin) => {
      const url = '/listings/wheel-1/book?sessionId=s1';
      const marked = withOriginParam(url, origin);
      const search = marked.slice(marked.indexOf('?'));
      expect(getListingOrigin(null, search)).toBe(origin);
      expect(new URLSearchParams(search).get('sessionId')).toBe('s1');
    },
  );

  it('leaves a sign-in return URL as it is for Discover', () => {
    const url = '/listings/wheel-1/book';
    expect(withOriginParam(url, '/discover')).toBe(url);
  });
});

describe('Listing page, Studio Schedule and back', () => {
  const link = (origin: Parameters<typeof getListingScheduleLink>[2]) =>
    getListingScheduleLink('clay-house', 'wheel-1', origin);

  it.each(['/discover', '/bookings', '/profile', '/host'] as const)(
    'returns to the Listing and then to %s',
    (tab) => {
      const { to, state } = link(tab);
      expect(to).toBe('/studios/clay-house');

      // Schedule, date step and Back keep the whole chain
      const fromSchedule = createStudioScheduleOrigin(
        'clay-house',
        getScheduleOrigin(state),
      );
      const search = `?from=${encodeURIComponent(fromSchedule)}`;
      const reopened = getOriginTarget(getListingOrigin(null, search));
      expect(reopened.to).toBe('/studios/clay-house');

      const back = getScheduleTarget(getScheduleOrigin(reopened.state));
      expect(back.to).toBe('/listings/wheel-1');
      expect(getListingOrigin(back.state)).toBe(tab);
    },
  );

  it('keeps only the tab behind an earlier Studio Schedule', () => {
    const first = link('/bookings').state.from;
    const stacked = createStudioScheduleOrigin('clay-house', first);
    expect(link(stacked).state.from).toBe(first);
    expect(link(createStudioScheduleOrigin('other', '/host')).state.from).toBe(
      link('/host').state.from,
    );
    expect(link(getStudioSchedulePath('other')).state.from).toBe(
      '/listings/wheel-1',
    );
  });

  it('gives a tab no state', () => {
    expect(getScheduleTarget('/host')).toEqual({ to: '/host', state: null });
  });

  const listingBack = (from: string) =>
    `/listings/a?${new URLSearchParams({ from }).toString()}`;

  it.each([
    listingBack(''),
    listingBack('/admin'),
    listingBack('//evil.example'),
    listingBack('https://evil.example'),
    listingBack('/studios/b'),
    listingBack('/listings/b'),
    listingBack('/listings/b?from=%2Fhost'),
    `${listingBack('/host')}&x=1`,
    `${listingBack('/host')}?from=%2Fhost`,
    '/listings/a?x=1',
    '/listings/a/book?from=%2Fhost',
  ])('refuses the schedule origin %s', (from) => {
    expect(getScheduleOrigin({ from })).toBe('/discover');
    const studio = `/studios/s?${new URLSearchParams({ from }).toString()}`;
    expect(getListingOrigin({ from: studio })).toBe('/discover');
  });
});
