import { describe, expect, it, vi } from 'vitest';
import {
  createListingCaches,
  matchListingSlug,
} from '../../src/services/listingPrefetch';

function setup(ttl = 1000) {
  let time = 0;
  const listing = vi.fn(() =>
    Promise.resolve({ listing: null, error: null as string | null }),
  );
  const reviews = vi.fn(() =>
    Promise.resolve({ reviews: [], error: null as string | null }),
  );
  const caches = createListingCaches({ listing, reviews }, ttl, () => time);
  return { caches, listing, reviews, advance: (ms: number) => (time += ms) };
}

describe('listing cache', () => {
  it('reuses one in-flight request for a prefetch and the page fetch', async () => {
    const { caches, listing, reviews } = setup();
    caches.prefetch('pottery');
    await Promise.all([caches.listing('pottery'), caches.reviews('pottery')]);
    expect(listing).toHaveBeenCalledTimes(1);
    expect(reviews).toHaveBeenCalledTimes(1);
  });

  it('keys by trimmed slug', async () => {
    const { caches, listing } = setup();
    await caches.listing('a');
    await caches.listing(' a ');
    await caches.listing('b');
    expect(listing).toHaveBeenCalledTimes(2);
  });

  it('refetches after the TTL', async () => {
    const { caches, listing, advance } = setup(1000);
    await caches.listing('a');
    advance(999);
    await caches.listing('a');
    expect(listing).toHaveBeenCalledTimes(1);
    advance(2);
    await caches.listing('a');
    expect(listing).toHaveBeenCalledTimes(2);
  });

  it('evicts a result with an error', async () => {
    const { caches, listing } = setup();
    listing.mockResolvedValueOnce({ listing: null, error: 'boom' });
    expect((await caches.listing('a')).error).toBe('boom');
    await caches.listing('a');
    expect(listing).toHaveBeenCalledTimes(2);
  });

  it('evicts a rejected request and does not throw from prefetch', async () => {
    const { caches, reviews } = setup();
    reviews.mockRejectedValueOnce(new Error('network'));
    caches.prefetch('a');
    await expect(caches.reviews('a')).rejects.toThrow('network');
    await caches.reviews('a');
    expect(reviews).toHaveBeenCalledTimes(2);
  });

  it('invalidate drops both entries', async () => {
    const { caches, listing } = setup();
    await caches.listing('a');
    caches.invalidate('a');
    await caches.listing('a');
    expect(listing).toHaveBeenCalledTimes(2);
  });
});

describe('matchListingSlug', () => {
  it('matches the detail route only', () => {
    expect(matchListingSlug('/listings/pottery', '/')).toBe('pottery');
    expect(matchListingSlug('/listings/pottery/', '/')).toBe('pottery');
    expect(matchListingSlug('/listings/pottery/book', '/')).toBeNull();
    expect(matchListingSlug('/discover', '/')).toBeNull();
    expect(matchListingSlug('/listings', '/')).toBeNull();
  });

  it('honours the base path', () => {
    expect(matchListingSlug('/app/listings/pottery', '/app/')).toBe('pottery');
    expect(matchListingSlug('/listings/pottery', '/app/')).toBeNull();
  });

  it('decodes the slug and survives bad encoding', () => {
    expect(matchListingSlug('/listings/a%20b', '/')).toBe('a b');
    expect(matchListingSlug('/listings/%E0%A4%A', '/')).toBeNull();
  });
});
