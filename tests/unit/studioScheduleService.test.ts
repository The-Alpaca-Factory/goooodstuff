import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchStudioSchedule } from '../../src/services/studioScheduleService';

type Answer = {
  data: unknown;
  count?: number | null;
  error: { message: string } | null;
};

const answers = vi.hoisted(() => ({
  read: (_table: string, _from: number): unknown => null,
}));

vi.mock('../../src/lib/supabase', () => {
  const chain = (table: string) => {
    let from = 0;
    const query: Record<string, unknown> = {
      range: (start: number) => ((from = start), query),
      maybeSingle: () => Promise.resolve(answers.read(table, 0)),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve(answers.read(table, from)).then(resolve),
    };
    for (const name of ['select', 'eq', 'neq', 'gt', 'order']) {
      query[name] = () => query;
    }
    return query;
  };
  return { getAnonSupabase: () => Promise.resolve({ from: chain }) };
});

const NOW = new Date('2026-12-26T00:00:00Z');

const studio = {
  id: 'studio-1',
  slug: 'clay-house',
  name: 'Clay House',
  bio: '',
  primary_neighborhood: 'Ari',
};

const listing = (over: Record<string, unknown> = {}) => ({
  id: 'listing-1',
  studio_id: 'studio-1',
  slug: 'wheel',
  title: 'Wheel',
  price: 0,
  pricing_options: null,
  status: 'published',
  duration_hours: 2,
  images: [],
  category: 'Craft',
  neighborhood: 'Ari',
  studio: { id: 'studio-1', name: 'Clay House', verification_status: 'pending' },
  ...over,
});

const session = (id: number, listingId = 'listing-1') => ({
  id: `session-${id}`,
  listing_id: listingId,
  starts_at: new Date(NOW.getTime() + (id + 1) * 60_000).toISOString(),
  ends_at: new Date(NOW.getTime() + 7_200_000).toISOString(),
  capacity: 8,
  booked_seats: 0,
  status: 'open',
});

function serve(tables: Record<string, (from: number) => Answer>) {
  answers.read = (table, from) => tables[table](from);
}

const found = () => ({ data: studio, error: null });
const rows =
  (all: unknown[], cap = 1000) =>
  (from: number) => ({
    data: all.slice(from, from + cap),
    count: all.length,
    error: null,
  });

describe('fetchStudioSchedule', () => {
  beforeEach(() => serve({}));

  it('reads every Session when the API cuts the answer', async () => {
    const sessions = Array.from({ length: 2500 }, (_, i) => session(i));
    serve({
      studios: found,
      public_listings: rows([listing()]),
      sessions: rows(sessions, 700),
    });
    const schedule = await fetchStudioSchedule('clay-house', NOW);
    expect(schedule?.listings[0].sessions).toHaveLength(2500);
  });

  it('leaves out a Paid Listing of a Studio that is not Approved', async () => {
    serve({
      studios: found,
      public_listings: rows([listing({ price: 500 })]),
      sessions: rows([session(1)]),
    });
    const schedule = await fetchStudioSchedule('clay-house', NOW);
    expect(schedule?.listings).toEqual([]);
  });

  it('is null for a Studio the public cannot see', async () => {
    serve({ studios: () => ({ data: null, error: null }) });
    expect(await fetchStudioSchedule('nobody', NOW)).toBeNull();
  });

  it('throws on a failed read', async () => {
    serve({
      studios: found,
      public_listings: rows([listing()]),
      sessions: () => ({ data: null, error: { message: 'offline' } }),
    });
    await expect(fetchStudioSchedule('clay-house', NOW)).rejects.toThrow(
      'offline',
    );
  });
});
