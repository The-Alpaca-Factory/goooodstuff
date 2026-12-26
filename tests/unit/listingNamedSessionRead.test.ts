import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { fetchPublishedListingBySlug } from '../../src/services/listingsService';
import type { DbClient } from '../../src/lib/supabase';

const sessionRow = (id: string) => ({
  id,
  listing_id: 'l1',
  starts_at: '2099-01-01T03:00:00.000Z',
  ends_at: '2099-01-01T05:00:00.000Z',
  capacity: 4,
  booked_seats: 0,
  status: 'open',
  cancel_reason: null,
});

const listingRow = {
  id: 'l1',
  slug: 'pottery',
  title: 'Pottery',
  category: 'Craft',
  neighborhood: 'Ari',
  price: 0,
  status: 'published',
  sessions: [sessionRow('listed')],
};

function fake(named: () => { status: number; body: unknown }) {
  const urls: URL[] = [];
  const client = createClient('http://db.test', 'anon-key', {
    global: {
      fetch: async (input) => {
        const url = new URL(String(input));
        urls.push(url);
        const { status, body } = url.pathname.endsWith('/sessions')
          ? named()
          : { status: 200, body: [listingRow] };
        return new Response(JSON.stringify(body), { status });
      },
    },
  });
  return { urls, client: client as unknown as DbClient };
}

const read = (client: DbClient, sessionId?: string) =>
  fetchPublishedListingBySlug('pottery', client, undefined, sessionId);
const ids = (result: Awaited<ReturnType<typeof read>>) =>
  result.listing?.sessions?.map((s) => s.id);

describe('The Session that a link names', () => {
  it('is not read again when the Listing read holds it', async () => {
    const { urls, client } = fake(() => ({ status: 200, body: [] }));
    expect(ids(await read(client, 'listed'))).toEqual(['listed']);
    expect(urls).toHaveLength(1);
  });

  it('is added when it is past the row limit, for this Listing only', async () => {
    const { urls, client } = fake(() => ({
      status: 200,
      body: [sessionRow('far')],
    }));
    expect(ids(await read(client, 'far'))).toEqual(['listed', 'far']);
    expect(urls[1].searchParams.get('id')).toBe('eq.far');
    expect(urls[1].searchParams.get('listing_id')).toBe('eq.l1');
    expect(urls[1].searchParams.get('status')).toBe('neq.cancelled');
    expect(urls[1].searchParams.get('starts_at')).toMatch(/^gte\./);
  });

  it.each([
    ['no row', 200, []],
    ['text that is not an ID', 400, { code: '22P02', message: 'bad uuid' }],
  ])('is missing on %s', async (_name, status, body) => {
    const { client } = fake(() => ({ status, body }));
    const result = await read(client, 'gone');
    expect(result.error).toBeNull();
    expect(ids(result)).toEqual(['listed']);
  });

  it('is a failed read, not a missing Session, on another error', async () => {
    const { client } = fake(() => ({ status: 500, body: { message: 'down' } }));
    expect(await read(client, 'far')).toEqual({
      listing: null,
      error: 'down',
    });
  });
});
