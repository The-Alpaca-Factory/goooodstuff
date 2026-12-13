import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { createListing, createStudio, uniqueSuffix } from './helpers/fixtures';
import {
  fetchListingsBySlugs,
  fetchPublishedListings,
} from '../../src/services/listingsService';

describe('T11 (#236): public_listings view and saved listings by slug', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const suffix = uniqueSuffix();
  const hiddenSlug = `t11-${suffix}-hidden-paid`;
  const freeSlug = `t11-${suffix}-free`;

  let host: TestUserContext;
  let admin: TestUserContext;

  beforeAll(async () => {
    host = await registry.createUser({
      label: 't11-host',
      displayName: 'T11 Host',
    });
    admin = await registry.createUser({
      label: 't11-admin',
      displayName: 'T11 Admin',
      isAdmin: true,
    });

    const studioId = await createStudio(host, { approvedBy: admin });
    await createListing(host.client, studioId, {
      slug: hiddenSlug,
      price: 900,
      promptpay_qr_url: 'https://storage.example.com/promptpay/t11.png',
    });
    await createListing(host.client, studioId, { slug: freeSlug, price: 0 });

    // The paid listing is already published, so it stays in `listings` but must leave the view
    const { error } = await admin.client
      .from('studios')
      .update({ verification_status: 'rejected' })
      .eq('id', studioId);
    if (error) throw new Error(`status rejected: ${error.message}`);
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it.each([
    ['anon', () => anonClient],
    ['its owner', () => host.client],
  ])(
    'keeps a paid listing of an unapproved studio out of the view for %s',
    async (_who, getClient) => {
      const { data, error } = await getClient()
        .from('public_listings')
        .select('slug')
        .in('slug', [hiddenSlug, freeSlug]);
      expect(error).toBeNull();
      expect((data ?? []).map((r) => r.slug)).toEqual([freeSlug]);
    },
  );

  it('still lets the owner read the hidden listing from listings', async () => {
    const { data: ownRows } = await host.client
      .from('listings')
      .select('slug')
      .eq('slug', hiddenSlug);
    expect(ownRows).toHaveLength(1);
  });

  it('keeps the hidden listing out of the Discover query', async () => {
    const { listings, error } = await fetchPublishedListings(anonClient);
    expect(error).toBeNull();
    expect(listings.some((l) => l.slug === hiddenSlug)).toBe(false);
  });

  it('loads saved listings by slug and skips hidden ones', async () => {
    const { listings, error } = await fetchListingsBySlugs(
      [freeSlug, hiddenSlug, 'does-not-exist'],
      anonClient,
    );
    expect(error).toBeNull();
    expect(listings.map((l) => l.slug)).toEqual([freeSlug]);
  });
});
