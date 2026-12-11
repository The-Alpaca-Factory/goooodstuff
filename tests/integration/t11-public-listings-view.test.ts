import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  fetchListingsBySlugs,
  fetchPublishedListings,
} from '../../src/services/listingsService';

describe('T11 (#236): public_listings view and saved listings by slug', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const suffix = crypto.randomBytes(4).toString('hex');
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

    const { data: studio, error: studioErr } = await host.client
      .from('studios')
      .insert({
        owner_id: host.id,
        name: 'T11 Studio',
        bio: 'Visibility test.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();
    if (studioErr || !studio) throw new Error(`studio: ${studioErr?.message}`);

    const setStatus = async (status: 'approved' | 'rejected') => {
      const { error } = await admin.client
        .from('studios')
        .update({ verification_status: status })
        .eq('id', studio.id);
      if (error) throw new Error(`status ${status}: ${error.message}`);
    };

    await setStatus('approved');
    const base = {
      studio_id: studio.id,
      title: 'T11 listing',
      tagline: 'Visibility test',
      category: 'Craft',
      neighborhood: 'Ari',
      meeting_point: 'Ari BTS',
      cancellation_policy: 'free_24h',
      status: 'published',
    };
    const { error: paidErr } = await host.client.from('listings').insert({
      ...base,
      slug: hiddenSlug,
      price: 900,
      promptpay_qr_url: 'https://storage.example.com/promptpay/t11.png',
    });
    if (paidErr) throw new Error(`paid listing: ${paidErr.message}`);
    const { error: freeErr } = await host.client
      .from('listings')
      .insert({ ...base, slug: freeSlug, price: 0 });
    if (freeErr) throw new Error(`free listing: ${freeErr.message}`);

    // The paid listing is already published, so it stays in `listings` but must leave the view
    await setStatus('rejected');
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('keeps a paid listing of an unapproved studio out of the view for anon and for its owner', async () => {
    for (const client of [anonClient, host.client]) {
      const { data, error } = await client
        .from('public_listings')
        .select('slug')
        .in('slug', [hiddenSlug, freeSlug]);
      expect(error).toBeNull();
      expect((data ?? []).map((r) => r.slug)).toEqual([freeSlug]);
    }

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
