import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addSavedListings,
  fetchSavedSlugs,
  removeSavedListing,
} from '../../src/services/savedListingsService';
import { createListing, createStudio } from './helpers/fixtures';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

describe('T34 (#799): Saved Listings in the account', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  let host: TestUserContext;
  let studioId: string;

  const newUser = (label: string) =>
    registry.createUser({ label: `t34-${label}` });
  const newListing = async (status = 'published') => {
    const listing = await createListing(host.client, studioId, { status });
    return listing as { id: string; slug: string };
  };
  const stored = async (userId: string) => {
    const { data, error } = await admin
      .from('saved_listings')
      .select('listing_slug')
      .eq('user_id', userId)
      .order('created_at');
    expect(error).toBeNull();
    return (data ?? []).map((row) => row.listing_slug as string);
  };

  beforeAll(async () => {
    host = await newUser('host');
    const approvedBy = await registry.createUser({
      label: 't34-admin',
      isAdmin: true,
    });
    studioId = await createStudio(host, { approvedBy });
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('keeps the list in saved order, with no duplicates when a move runs twice', async () => {
    const user = await newUser('owner');
    const first = await newListing();
    const second = await newListing();
    const slugs = [second.slug, first.slug];
    const options = { client: user.client };
    for (let run = 0; run < 2; run += 1) {
      const moved = await addSavedListings(user.id, slugs, options);
      expect(moved).toEqual({ added: slugs, gone: [], error: null });
    }
    expect(await fetchSavedSlugs(user.id, options)).toEqual({
      slugs,
      error: null,
    });
    expect(await removeSavedListing(user.id, second.slug, options)).toEqual({
      error: null,
    });
    expect(await stored(user.id)).toEqual([first.slug]);
  });

  it('stores the others when a slug has no Listing, and saves a Listing that is not public', async () => {
    const user = await newUser('gone');
    const open = await newListing();
    const hidden = await newListing('paused');
    const moved = await addSavedListings(
      user.id,
      [open.slug, 'no-such-listing', hidden.slug],
      { client: user.client },
    );
    expect(moved).toEqual({
      added: [open.slug, hidden.slug],
      gone: ['no-such-listing'],
      error: null,
    });
    expect(await stored(user.id)).toEqual([open.slug, hidden.slug]);
  });

  it('does not let one User read, add or remove another User’s list', async () => {
    const owner = await newUser('a');
    const other = await newUser('b');
    const listing = await newListing();
    const extra = await newListing();
    await addSavedListings(owner.id, [listing.slug], { client: owner.client });

    const read = await other.client.from('saved_listings').select('*');
    expect(read).toMatchObject({ error: null, data: [] });
    const insert = await other.client
      .from('saved_listings')
      .insert({ user_id: owner.id, listing_slug: extra.slug });
    expect(insert.error?.code).toBe('42501');
    const removed = await other.client
      .from('saved_listings')
      .delete()
      .eq('user_id', owner.id)
      .select();
    expect(removed.data).toEqual([]);
    const update = await owner.client
      .from('saved_listings')
      .update({ user_id: other.id })
      .eq('user_id', owner.id);
    expect(update.error?.code).toBe('42501');
    expect(await stored(owner.id)).toEqual([listing.slug]);

    // The service refuses before the request, so a write never reports a false success
    const asOther = { client: other.client };
    expect((await fetchSavedSlugs(owner.id, asOther)).error).toBeTruthy();
    expect(
      (await removeSavedListing(owner.id, listing.slug, asOther)).error,
    ).toBeTruthy();
  });

  it('does not let a visitor use the table', async () => {
    const user = await newUser('anon-target');
    const listing = await newListing();
    await addSavedListings(user.id, [listing.slug], { client: user.client });
    const table = createAnonClient().from('saved_listings');
    for (const result of [
      await table.select('*'),
      await table.insert({ user_id: user.id, listing_slug: listing.slug }),
      await table.delete().eq('user_id', user.id),
    ]) {
      expect(result.error?.code).toBe('42501');
    }
    expect(await stored(user.id)).toEqual([listing.slug]);
  });

  it('drops the row when the Listing or the User is deleted', async () => {
    const user = await newUser('cascade');
    const kept = await newListing();
    const deleted = await newListing();
    await addSavedListings(user.id, [kept.slug, deleted.slug], {
      client: user.client,
    });
    expect(
      (await admin.from('listings').delete().eq('id', deleted.id)).error,
    ).toBeNull();
    expect(await stored(user.id)).toEqual([kept.slug]);
    expect((await admin.auth.admin.deleteUser(user.id)).error).toBeNull();
    expect(await stored(user.id)).toEqual([]);
  });

  it('still counts a User with only Saved Listings as empty', async () => {
    const user = await newUser('empty');
    const listing = await newListing();
    await addSavedListings(user.id, [listing.slug], { client: user.client });
    const result = await admin.rpc('delete_empty_user', { p_user_id: user.id });
    expect(result).toMatchObject({ error: null, data: true });
    expect(await stored(user.id)).toEqual([]);
  });
});
