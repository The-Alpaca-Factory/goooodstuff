// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasBootListing,
  startBootListingFetch,
  takeBootRows,
} from '../../src/services/listingQuery';

const config = {
  url: 'https://x.supabase.co',
  anonKey: 'anon',
};

afterEach(() => {
  window.__bootListing = null;
  vi.unstubAllGlobals();
});

describe('boot listing fetch', () => {
  it('sends one listings and one reviews request on a deep link', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(new Response('[{"id":"1"}]', { status: 200 })),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(startBootListingFetch('/listings/pottery', '/', config)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toContain('/rest/v1/listings?');
    expect(urls[1]).toContain('/rest/v1/reviews?');
    expect(urls.every((u) => u.includes('apikey=anon'))).toBe(true);
    expect(hasBootListing('pottery')).toBe(true);
    expect(await takeBootRows('pottery', 'listing')).toEqual([{ id: '1' }]);
    expect(takeBootRows('pottery', 'listing')).toBeNull();
    expect(takeBootRows('other', 'reviews')).toBeNull();
    await takeBootRows('pottery', 'reviews');
    expect(hasBootListing('pottery')).toBe(false);
  });

  it('does nothing off the detail route or without config', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(startBootListingFetch('/discover', '/', config)).toBe(false);
    expect(
      startBootListingFetch('/listings/pottery', '/', { url: '', anonKey: '' }),
    ).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
