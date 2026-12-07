import { describe, expect, it } from 'vitest';
import {
  buildListingShareUrl,
  indexOfSlug,
  parseDiscoverView,
  slideIndexFromScroll,
} from '../../src/utils/swipeFeed';
import { getListingOrigin } from '../../src/utils/navigation';

describe('buildListingShareUrl', () => {
  it('includes the base path', () => {
    expect(buildListingShareUrl('https://x.test', '/goooodstuff/', 'a-b')).toBe(
      'https://x.test/goooodstuff/listings/a-b'
    );
  });
  it('adds a missing trailing slash and encodes the slug', () => {
    expect(buildListingShareUrl('http://localhost:1', '/base', 'a b')).toBe(
      'http://localhost:1/base/listings/a%20b'
    );
  });
});

describe('indexOfSlug', () => {
  it('finds the slug', () => expect(indexOfSlug(['a', 'b', 'c'], 'c')).toBe(2));
  it('falls back to 0', () => {
    expect(indexOfSlug(['a'], 'z')).toBe(0);
    expect(indexOfSlug(['a'], null)).toBe(0);
  });
});

describe('slideIndexFromScroll', () => {
  it('rounds to the nearest slide', () => {
    expect(slideIndexFromScroll(0, 500, 3)).toBe(0);
    expect(slideIndexFromScroll(260, 500, 3)).toBe(1);
    expect(slideIndexFromScroll(1000, 500, 3)).toBe(2);
  });
  it('clamps and guards bad input', () => {
    expect(slideIndexFromScroll(9999, 500, 3)).toBe(2);
    expect(slideIndexFromScroll(-50, 500, 3)).toBe(0);
    expect(slideIndexFromScroll(100, 0, 3)).toBe(0);
    expect(slideIndexFromScroll(100, 500, 0)).toBe(0);
  });
});

describe('view mode', () => {
  it('parses the view param', () => {
    expect(parseDiscoverView('swipe')).toBe('swipe');
    expect(parseDiscoverView('x')).toBe('map');
    expect(parseDiscoverView(null)).toBe('map');
  });
  it('keeps the swipe origin for back navigation', () => {
    expect(getListingOrigin({ from: '/discover?view=swipe' })).toBe(
      '/discover?view=swipe'
    );
  });
});
