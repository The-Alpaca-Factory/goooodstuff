// The public Listing read keeps to upcoming Sessions and finds the one a link names (#817).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  fetchPlainRows,
  buildListingBySlugParams,
} from '../../src/services/listingQuery';
import { fetchPublishedListingBySlug } from '../../src/services/listingsService';
import type { DbClient } from '../../src/lib/supabase';
import { createListing, createStudio } from './helpers/fixtures';
import {
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  TestUserRegistry,
  createAdminClient,
  createAnonClient,
} from './helpers/supabaseTestClients';

const HOUR_MS = 60 * 60 * 1000;
const PAST = 1100;
const UPCOMING = 2600;

const admin = createAdminClient();
const anon = createAnonClient() as unknown as DbClient;
const users = new TestUserRegistry(admin);

let few: { id: string; slug: string };
let many: { id: string; slug: string };

// `hours` counts from now; a negative value is a past Session
async function seed(
  listingId: string,
  hours: number[],
  status = 'open',
): Promise<string[]> {
  const rows = hours.map((offset) => ({
    listing_id: listingId,
    starts_at: new Date(Date.now() + offset * HOUR_MS).toISOString(),
    ends_at: new Date(Date.now() + (offset + 1) * HOUR_MS).toISOString(),
    capacity: 6,
    status,
  }));
  const { data, error } = await admin
    .from('sessions')
    .insert(rows)
    .select('id, starts_at');
  if (error || !data) throw new Error(error?.message);
  return data
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map((row) => row.id as string);
}

const range = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => from + i);

async function seedAll(listingId: string, hours: number[]) {
  const ids: string[] = [];
  for (let i = 0; i < hours.length; i += 500) {
    ids.push(...(await seed(listingId, hours.slice(i, i + 500))));
  }
  return ids;
}

let upcomingFew: string[];
let upcomingMany: string[];
let pastId: string;
let cancelledId: string;

beforeAll(async () => {
  const host = await users.createUser({ label: 'listing-read-host' });
  const studioId = await createStudio(host);
  few = await createListing(host.client, studioId);
  many = await createListing(host.client, studioId);
  [pastId] = await seedAll(few.id, range(-PAST - 1, PAST));
  upcomingFew = await seedAll(few.id, range(24, 5));
  [cancelledId] = await seed(few.id, [48], 'cancelled');
  upcomingMany = await seedAll(many.id, range(24, UPCOMING));
}, 180_000);

afterAll(async () => {
  await users.cleanupAll();
});

const read = async (slug: string, sessionId?: string) => {
  const result = await fetchPublishedListingBySlug(
    slug,
    anon,
    undefined,
    sessionId,
  );
  expect(result.error).toBeNull();
  return result.listing?.sessions?.map((s) => s.id) ?? [];
};

describe('The public Listing read', () => {
  it('shows the 5 upcoming Sessions behind 1100 past ones', async () => {
    expect(await read(few.slug)).toEqual(upcomingFew);
  });

  it('sends the same filters on the boot read', async () => {
    // The local gateway reads `apikey` from a header only; hosted Supabase takes the query param too
    const fetchImpl: typeof fetch = (input) => {
      const url = new URL(String(input));
      url.searchParams.delete('apikey');
      return fetch(url, { headers: { apikey: SUPABASE_ANON_KEY } });
    };
    const rows = (await fetchPlainRows(
      { url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY, fetchImpl },
      'listings',
      buildListingBySlugParams(few.slug),
    )) as { sessions: { id: string }[] }[];
    expect(rows[0].sessions.map((s) => s.id)).toEqual(upcomingFew);
  });

  it('finds the last of 2600 upcoming Sessions when a link names it', async () => {
    const last = upcomingMany[UPCOMING - 1];
    const listed = await read(many.slug);
    expect(listed).toEqual(upcomingMany.slice(0, 1000));
    expect(await read(many.slug, last)).toEqual([...listed, last]);
  });

  it('adds no Session that is past, cancelled, unknown or of another Listing', async () => {
    for (const id of [
      pastId,
      cancelledId,
      upcomingMany[0],
      '00000000-0000-0000-0000-000000000000',
      'not-an-id',
    ]) {
      expect(await read(few.slug, id)).toEqual(upcomingFew);
    }
  });
});
