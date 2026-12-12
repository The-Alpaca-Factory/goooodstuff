import { describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { DbClient } from '../../src/lib/supabase';
import {
  buildListingBySlugParams,
  fetchPublishedListingBySlug,
  LISTING_PUBLIC_SELECT,
} from '../../src/services/listingsService';
import {
  buildReviewsBySlugParams,
  fetchListingReviewsBySlug,
  mapDbReviewRow,
} from '../../src/services/reviewsService';
import {
  createListingCaches,
  createPlainLoaders,
} from '../../src/services/listingPrefetch';
import {
  buildPlainRestUrl,
  matchListingSlug,
} from '../../src/services/listingQuery';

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

const listingRow = {
  id: 'l1',
  studio_id: 's1',
  slug: 'pottery',
  title: 'Pottery',
  tagline: '',
  category: 'Craft',
  custom_category_label: null,
  neighborhood: 'Ari',
  meeting_point: 'Ari',
  price: 900,
  youth_allowed: false,
  youth_price: null,
  duration_hours: 2,
  max_group_size: 6,
  images: [],
  status: 'published',
  rating_avg: 0,
  review_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  studio: { id: 's1', name: 'Ari', verification_status: 'approved' },
  sessions: [],
};

const CONFIG = { url: 'https://x.supabase.co', anonKey: 'anon-key' };

async function captureSupabaseUrl(
  run: (client: DbClient) => PromiseLike<unknown>,
): Promise<URL> {
  let captured = '';
  const client = createClient(CONFIG.url, CONFIG.anonKey, {
    global: {
      fetch: (input) => {
        captured = String(input);
        return Promise.resolve(
          new Response('[]', {
            headers: { 'content-type': 'application/json' },
          }),
        );
      },
    },
  });
  await run(client as unknown as DbClient);
  return new URL(captured);
}

describe('plain fetch builders', () => {
  it('builds the same listing URL as supabase-js', async () => {
    const real = await captureSupabaseUrl((c) =>
      c
        .from('listings')
        .select(LISTING_PUBLIC_SELECT)
        .eq('slug', 'pottery')
        .eq('status', 'published')
        .maybeSingle(),
    );
    const plain = new URL(
      buildPlainRestUrl(
        CONFIG,
        'listings',
        buildListingBySlugParams('pottery'),
      ),
    );
    expect(plain.pathname).toBe(real.pathname);
    expect(plain.searchParams.get('apikey')).toBe('anon-key');
    plain.searchParams.delete('apikey');
    expect([...plain.searchParams].sort()).toEqual(
      [...real.searchParams].sort(),
    );
  });

  it('builds the same reviews URL as supabase-js', async () => {
    const real = await captureSupabaseUrl((c) =>
      fetchListingReviewsBySlug('pottery', c),
    );
    const plain = new URL(
      buildPlainRestUrl(CONFIG, 'reviews', buildReviewsBySlugParams('pottery')),
    );
    expect(plain.pathname).toBe(real.pathname);
    plain.searchParams.delete('apikey');
    expect([...plain.searchParams].sort()).toEqual(
      [...real.searchParams].sort(),
    );
  });
});

describe('plain loaders', () => {
  const json = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

  it('maps a listing row like the supabase-js path', async () => {
    const row = listingRow;
    const loaders = createPlainLoaders({
      ...CONFIG,
      fetchImpl: () => json([row]),
    });
    const early = await loaders.earlyListing('pottery');
    const viaClient = await fetchPublishedListingBySlug('pottery', {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: row, error: null }),
            }),
          }),
        }),
      }),
    } as unknown as DbClient);
    expect(early?.listing?.slug).toBe(row.slug);
    expect(early?.listing).toEqual({
      ...viaClient.listing,
    });
  });

  it('maps review rows with the shared mapper', async () => {
    const reviewRow = {
      id: 'r1',
      listing_id: 'l1',
      booking_id: 'b1',
      user_id: 'u1',
      reviewer_name: 'Mali Chai',
      rating: 5,
      comment: 'Lovely',
      created_at: '2026-01-01T00:00:00Z',
    };
    const loaders = createPlainLoaders({
      ...CONFIG,
      fetchImpl: () => json([reviewRow]),
    });
    expect((await loaders.earlyReviews('pottery'))?.reviews).toEqual([
      mapDbReviewRow(reviewRow),
    ]);
  });

  it('returns null on non-OK, network error, empty or bad body', async () => {
    const make = (fetchImpl: typeof fetch) =>
      createPlainLoaders({ ...CONFIG, fetchImpl });
    expect(await make(() => json({}, 401)).earlyListing('a')).toBeNull();
    expect(await make(() => json([])).earlyListing('a')).toBeNull();
    expect(
      await make(() => json({ not: 'array' })).earlyListing('a'),
    ).toBeNull();
    expect(
      await make(() => Promise.reject(new Error('offline'))).earlyReviews('a'),
    ).toBeNull();
  });

  it('falls back to the supabase-js loader in the same cache entry', async () => {
    const { listing, reviews } = setup();
    const fallback = { listing: null, error: null };
    listing.mockResolvedValue(fallback);
    const caches = createListingCaches({
      listing,
      reviews,
      earlyListing: () => Promise.resolve(null),
      earlyReviews: () =>
        Promise.resolve({ reviews: [], error: null as string | null }),
    });
    caches.prefetchEarly('a');
    expect(await caches.listing('a')).toBe(fallback);
    await caches.reviews('a');
    expect(listing).toHaveBeenCalledTimes(1);
    expect(reviews).toHaveBeenCalledTimes(1);
  });
});

describe('cache details', () => {
  it('prunes entries older than the TTL when a new one is inserted', async () => {
    const { caches, listing, advance } = setup(1000);
    await caches.listing('a');
    advance(1500);
    await caches.listing('b');
    await caches.listing('a');
    expect(listing).toHaveBeenCalledTimes(3);
  });

  it('does not keep anon reviews when the early listing is missing', async () => {
    const { listing, reviews } = setup();
    const earlyReviews = vi.fn(() =>
      Promise.resolve({ reviews: [], error: null as string | null }),
    );
    const caches = createListingCaches({
      listing,
      reviews,
      earlyListing: () => Promise.resolve(null),
      earlyReviews,
    });
    caches.prefetchEarly('a');
    await caches.reviews('a');
    expect(earlyReviews).toHaveBeenCalledTimes(1);
    expect(reviews).toHaveBeenCalledTimes(1);
  });
});
