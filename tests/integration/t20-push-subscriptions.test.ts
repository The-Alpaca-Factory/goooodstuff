import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { uniqueSuffix } from './helpers/fixtures';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

describe('T20 (#450): Push Subscriptions', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  let alice: TestUserContext;
  let bob: TestUserContext;

  const endpoint = () =>
    `https://fcm.googleapis.com/fcm/send/t20-${uniqueSuffix()}`;
  const keys = { p: 'p256dh-key', a: 'auth-secret' };
  const save = (
    user: TestUserContext,
    url: string,
    label: string | null = null,
  ) =>
    user.client.rpc('save_push_subscription', {
      p_endpoint: url,
      p_p256dh: keys.p,
      p_auth: keys.a,
      p_device_label: label ?? undefined,
    });
  const rowsOf = (user: TestUserContext, url: string) =>
    user.client.from('push_subscriptions').select('*').eq('endpoint', url);

  beforeAll(async () => {
    alice = await registry.createUser({ label: 't20-alice' });
    bob = await registry.createUser({ label: 't20-bob' });
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('saves a device and lets its owner read it', async () => {
    const url = endpoint();
    const { error } = await save(alice, url, '  iPhone  ');
    expect(error).toBeNull();

    const { data } = await rowsOf(alice, url);
    expect(data).toHaveLength(1);
    expect(data?.[0]).toMatchObject({
      user_id: alice.id,
      endpoint: url,
      p256dh: keys.p,
      auth: keys.a,
      device_label: 'iPhone',
      last_used_at: null,
    });
  });

  it('saving the same endpoint again updates the row instead of adding one', async () => {
    const url = endpoint();
    await save(alice, url, 'Old');
    await save(alice, url, 'New');
    const { data } = await rowsOf(alice, url);
    expect(data).toHaveLength(1);
    expect(data?.[0].device_label).toBe('New');
  });

  it('hides a User rows from every other User', async () => {
    const url = endpoint();
    await save(alice, url);
    const { data } = await rowsOf(bob, url);
    expect(data).toEqual([]);
    const { data: seen } = await bob.client
      .from('push_subscriptions')
      .select('endpoint')
      .eq('user_id', alice.id);
    expect(seen).toEqual([]);
  });

  it('refuses another User a delete of the row', async () => {
    const url = endpoint();
    await save(alice, url);
    await bob.client.from('push_subscriptions').delete().eq('endpoint', url);
    const { data } = await admin
      .from('push_subscriptions')
      .select('id')
      .eq('endpoint', url);
    expect(data).toHaveLength(1);
  });

  it('lets the owner delete the row', async () => {
    const url = endpoint();
    await save(alice, url);
    const { error } = await alice.client
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', url);
    expect(error).toBeNull();
    const { data } = await admin
      .from('push_subscriptions')
      .select('id')
      .eq('endpoint', url);
    expect(data).toEqual([]);
  });

  it('refuses a direct insert or update from a User', async () => {
    const url = endpoint();
    const insert = await alice.client.from('push_subscriptions').insert({
      user_id: alice.id,
      endpoint: url,
      p256dh: keys.p,
      auth: keys.a,
    });
    expect(insert.error).not.toBeNull();

    const own = endpoint();
    await save(alice, own);
    const update = await alice.client
      .from('push_subscriptions')
      .update({ user_id: bob.id })
      .eq('endpoint', own)
      .select();
    expect(update.error).not.toBeNull();
    const { data } = await admin
      .from('push_subscriptions')
      .select('user_id')
      .eq('endpoint', own);
    expect(data?.[0].user_id).toBe(alice.id);
  });

  it('moves an endpoint to the User who saves it next', async () => {
    const url = endpoint();
    await save(alice, url, 'Shared phone');
    const { error } = await save(bob, url, 'Bob phone');
    expect(error).toBeNull();

    const { data: forAdmin } = await admin
      .from('push_subscriptions')
      .select('user_id, device_label')
      .eq('endpoint', url);
    expect(forAdmin).toEqual([{ user_id: bob.id, device_label: 'Bob phone' }]);
    expect((await rowsOf(alice, url)).data).toEqual([]);
    expect((await rowsOf(bob, url)).data).toHaveLength(1);
  });

  it('refuses to move an endpoint when the keys differ, and leaves the row unchanged', async () => {
    const url = endpoint();
    await save(alice, url, 'Alice phone');
    const { error } = await bob.client.rpc('save_push_subscription', {
      p_endpoint: url,
      p_p256dh: 'other-p256dh',
      p_auth: 'other-auth',
      p_device_label: 'Taken',
    });
    expect(error?.code).toBe('PT409');

    const { data } = await admin
      .from('push_subscriptions')
      .select('user_id, p256dh, auth, device_label')
      .eq('endpoint', url);
    expect(data).toEqual([
      {
        user_id: alice.id,
        p256dh: keys.p,
        auth: keys.a,
        device_label: 'Alice phone',
      },
    ]);
  });

  it('lets the owner save the same endpoint again with new keys', async () => {
    const url = endpoint();
    await save(alice, url, 'Phone');
    const { error } = await alice.client.rpc('save_push_subscription', {
      p_endpoint: url,
      p_p256dh: 'new-p256dh',
      p_auth: 'new-auth',
      p_device_label: 'Phone 2',
    });
    expect(error).toBeNull();
    const { data } = await rowsOf(alice, url);
    expect(data).toHaveLength(1);
    expect(data?.[0]).toMatchObject({
      p256dh: 'new-p256dh',
      auth: 'new-auth',
      device_label: 'Phone 2',
    });
  });

  it('handles two simultaneous first saves without an error', async () => {
    const url = endpoint();
    const results = await Promise.all([save(alice, url), save(alice, url)]);
    expect(results.map((r) => r.error)).toEqual([null, null]);
    const { data } = await rowsOf(alice, url);
    expect(data).toHaveLength(1);
  });

  it('refuses a signed-out caller and an endpoint that is not HTTPS', async () => {
    const anon = await createAnonClient().rpc('save_push_subscription', {
      p_endpoint: endpoint(),
      p_p256dh: keys.p,
      p_auth: keys.a,
    });
    expect(anon.error).not.toBeNull();

    const http = await save(alice, 'http://fcm.googleapis.com/fcm/send/plain');
    expect(http.error).not.toBeNull();
  });

  it('deletes the rows with the User', async () => {
    const carol = await registry.createUser({ label: 't20-carol' });
    const url = endpoint();
    await save(carol, url);
    await admin.auth.admin.deleteUser(carol.id);
    const { data } = await admin
      .from('push_subscriptions')
      .select('id')
      .eq('endpoint', url);
    expect(data).toEqual([]);
  });
});
