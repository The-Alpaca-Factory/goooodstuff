import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { createListing, createStudio } from './helpers/fixtures';
import {
  duplicateListing,
  fetchMyListingBySlug,
} from '../../src/services/hostListingsService';

const admin = createAdminClient();
const registry = new TestUserRegistry(admin);
let host: TestUserContext;

beforeAll(async () => {
  host = await registry.createUser({ label: 't40-host' });
});

afterAll(async () => {
  await registry.cleanupAll();
});

describe('the place search files', () => {
  it('can be written only by the service role', async () => {
    const body = new Blob(['x'], { type: 'application/gzip' });
    const path = `test-${crypto.randomUUID()}.gz`;
    for (const client of [createAnonClient(), host.client]) {
      const bucket = client.storage.from('places');
      expect((await bucket.upload(path, body)).error).not.toBeNull();
      // Storage answers an empty list, not an error, when RLS hides the files
      expect((await bucket.list()).data ?? []).toEqual([]);
    }
    const files = admin.storage.from('places');
    expect((await files.upload(path, body)).error).toBeNull();
    const { publicUrl } = files.getPublicUrl(path).data;
    expect((await fetch(publicUrl)).status).toBe(200);
    await host.client.storage.from('places').remove([path]);
    expect((await files.exists(path)).data).toBe(true);
    await files.remove([path]);
  });
});

describe('the venue pin of a Listing', () => {
  it('refuses half a pin and an impossible one', async () => {
    const studioId = await createStudio(host);
    const { id, slug } = await createListing(host.client, studioId);
    const update = async (pin: object) =>
      (await host.client.from('listings').update(pin).eq('id', id)).error?.code;
    expect(await update({ venue_lat: 13.7 })).toBe('23514');
    expect(await update({ venue_lat: 91, venue_lng: 100 })).toBe('23514');
    expect(await update({ venue_lat: 13.7, venue_lng: 100.5 })).toBeUndefined();

    const client = host.client as never;
    const { listing } = await fetchMyListingBySlug(slug, { client });
    expect(listing?.venuePin).toEqual({ lat: 13.7, lng: 100.5 });
    const copy = await duplicateListing(id, { client });
    expect(copy.listing?.venuePin).toEqual({ lat: 13.7, lng: 100.5 });
  });
});
