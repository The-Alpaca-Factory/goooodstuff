import crypto from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
} from './helpers/supabaseTestClients';

describe('#751: profiles.email follows the confirmed Auth email', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  const extraUserIds: string[] = [];

  afterAll(async () => {
    for (const id of extraUserIds) await admin.auth.admin.deleteUser(id);
    await registry.cleanupAll();
  });

  const address = (label: string) =>
    `itest-751-${label}-${crypto.randomBytes(6).toString('hex')}@goooodstuff.test`;

  async function profileEmail(id: string) {
    const { data, error } = await admin
      .from('profiles')
      .select('email')
      .eq('id', id)
      .single<{ email: string | null }>();
    expect(error).toBeNull();
    return data!.email;
  }

  async function confirm(tokenHash: string, type: 'signup' | 'email_change') {
    return createAnonClient().auth.verifyOtp({ token_hash: tokenHash, type });
  }

  it('copies the address of a sign-up only after it is confirmed', async () => {
    const email = address('signup');
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'signup',
      email,
      password: `Test!${crypto.randomBytes(12).toString('hex')}`,
    });
    expect(error).toBeNull();
    const id = data.user!.id;
    extraUserIds.push(id);
    expect(await profileEmail(id)).toBeNull();

    expect(
      (await confirm(data.properties!.hashed_token, 'signup')).error,
    ).toBeNull();
    expect(await profileEmail(id)).toBe(email);
  });

  it('keeps the old address until the User confirms the change', async () => {
    const user = await registry.createUser({ label: '751-change' });
    const newEmail = address('changed');
    const { data: link, error } = await admin.auth.admin.generateLink({
      type: 'email_change_current',
      email: user.email,
      newEmail,
    });
    expect(error).toBeNull();
    expect(await profileEmail(user.id)).toBe(user.email);

    expect(
      (await confirm(link.properties!.hashed_token, 'email_change')).error,
    ).toBeNull();

    const { data } = await admin.auth.admin.getUserById(user.id);
    expect(data.user?.email).toBe(newEmail);
    expect(await profileEmail(user.id)).toBe(newEmail);
  });

  it('copies the first confirmed address of a User who had none', async () => {
    const { data, error } = await admin.auth.admin.createUser({
      phone: `66${crypto.randomInt(800_000_000, 899_999_999)}`,
      phone_confirm: true,
    });
    expect(error).toBeNull();
    const id = data.user!.id;
    extraUserIds.push(id);
    expect(await profileEmail(id)).toBeNull();

    const unconfirmed = address('unconfirmed');
    await admin.auth.admin.updateUserById(id, { email: unconfirmed });
    expect(await profileEmail(id)).toBeNull();

    const email = address('added');
    const update = await admin.auth.admin.updateUserById(id, {
      email,
      email_confirm: true,
    });
    expect(update.error).toBeNull();
    expect(await profileEmail(id)).toBe(email);
  });

  it('refuses a client write of email', async () => {
    const user = await registry.createUser({ label: '751-guard' });

    for (const email of [address('spoof'), null]) {
      const { error } = await user.client
        .from('profiles')
        .update({ email })
        .eq('id', user.id);
      expect(error?.code).toBe('42501');
    }

    const row = { id: user.id, email: address('spoof') };
    const inserted = await user.client.from('profiles').insert(row);
    expect(inserted.error?.code).toBe('42501');
    const upserted = await user.client.from('profiles').upsert(row);
    expect(upserted.error?.code).toBe('42501');

    expect(await profileEmail(user.id)).toBe(user.email);
  });

  it('still saves the other fields, also with an unchanged email', async () => {
    const user = await registry.createUser({ label: '751-save' });
    const patch = {
      display_name: 'Mint',
      contact_phone_or_line: '081-234-5678',
      interests: ['Craft'],
      custom_categories: ['Clay'],
      favorite_neighborhoods: ['Ari'],
      onboarding_completed: true,
      language: 'th',
    };

    for (const body of [patch, { ...patch, email: user.email }]) {
      const { data, error } = await user.client
        .from('profiles')
        .update(body)
        .eq('id', user.id)
        .select()
        .single();
      expect(error).toBeNull();
      expect(data).toMatchObject({ ...patch, email: user.email });
    }
  });

  it('lets the service role write email', async () => {
    const user = await registry.createUser({ label: '751-service' });
    const email = address('service');
    const { error } = await admin
      .from('profiles')
      .update({ email })
      .eq('id', user.id);
    expect(error).toBeNull();
    expect(await profileEmail(user.id)).toBe(email);
  });
});
