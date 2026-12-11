import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchListingsBySlugs } from '../../src/services/listingsService';

function makeClient(result: {
  data: unknown;
  error: { message: string } | null;
}) {
  const builder: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const name of ['select', 'in', 'gte', 'neq']) {
    builder[name] = vi.fn(() => builder);
  }
  builder.order = vi.fn(() => Promise.resolve(result));
  const from = vi.fn(() => builder);
  return { client: { from } as unknown as SupabaseClient, from, builder };
}

const row = {
  id: 'l9',
  studio_id: 's1',
  slug: 'old-saved',
  title: 'Old saved',
  tagline: '',
  category: 'Craft',
  custom_category_label: null,
  neighborhood: 'Ari',
  meeting_point: 'Ari',
  price: 0,
  youth_allowed: false,
  youth_price: null,
  duration_hours: 2,
  max_group_size: 6,
  images: [],
  status: 'published',
  rating_avg: 0,
  review_count: 0,
  created_at: '2026-01-01T00:00:00Z',
  studio: { id: 's1', name: 'Ari', verification_status: 'unverified' },
  sessions: [],
};

describe('fetchListingsBySlugs', () => {
  it('skips the request when there are no slugs', async () => {
    const { client, from } = makeClient({ data: [], error: null });
    expect(await fetchListingsBySlugs([], client)).toEqual({
      listings: [],
      error: null,
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('reads the public view by slug', async () => {
    const { client, from, builder } = makeClient({ data: [row], error: null });
    const { listings, error } = await fetchListingsBySlugs(
      ['old-saved'],
      client,
    );
    expect(from).toHaveBeenCalledWith('public_listings');
    expect(builder.in).toHaveBeenCalledWith('slug', ['old-saved']);
    expect(error).toBeNull();
    expect(listings.map((l) => l.slug)).toEqual(['old-saved']);
  });

  it('returns the error message', async () => {
    const { client } = makeClient({ data: null, error: { message: 'boom' } });
    expect(await fetchListingsBySlugs(['x'], client)).toEqual({
      listings: [],
      error: 'boom',
    });
  });
});
