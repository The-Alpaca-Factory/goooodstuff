import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudio, studioRow, uniqueSuffix } from './helpers/fixtures';
import { openTransaction } from './helpers/openTransaction';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

describe('T34 (#805): Studio link name', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  let platformAdmin: TestUserContext;

  const newHost = () => registry.createUser({ label: 't34-host' });
  const insertStudio = async (
    name: string,
    overrides: Record<string, unknown> = {},
  ) => {
    const host = await newHost();
    const { data, error } = await host.client
      .from('studios')
      .insert(studioRow(host, { name, ...overrides }))
      .select('id, slug')
      .single();
    expect(error).toBeNull();
    return { host, id: data!.id as string, slug: data!.slug as string };
  };

  beforeAll(async () => {
    platformAdmin = await registry.createUser({
      label: 't34-admin',
      isAdmin: true,
    });
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('makes the slug from the name, and suffixes a second Studio with the same name', async () => {
    const id = uniqueSuffix();
    const first = await insertStudio(`  Clay House & Co. ${id}!`);
    // RLS hides the first Studio from the second Host, and the slug must still be seen as taken
    const second = await insertStudio(`Clay House & Co. ${id}`);

    expect(first.slug).toBe(`clay-house-co-${id}`);
    expect(second.slug).toMatch(
      new RegExp(`^clay-house-co-${id}-[0-9a-f]{4}$`),
    );
  });

  it('cuts a long name to 48 characters', async () => {
    const id = uniqueSuffix();
    const { slug } = await insertStudio(`${id} ${'a'.repeat(60)}`);

    expect(slug).toBe(`${id}-${'a'.repeat(39)}`);
  });

  it('gives a Thai-only name a studio- slug', async () => {
    const { slug } = await insertStudio('บ้านดิน');

    expect(slug).toMatch(/^studio-[0-9a-f]{6}$/);
  });

  it('lets two Studios created at the same moment both succeed', async () => {
    const name = `Same Moment ${uniqueSuffix()}`;
    const plain = name.toLowerCase().replaceAll(' ', '-');
    const [holder, waiter] = [await newHost(), await newHost()];
    const tx = await openTransaction(
      `insert into public.studios (owner_id, name) values ('${holder.id}', '${name}')`,
    );
    let pending;
    try {
      pending = waiter.client
        .from('studios')
        .insert(studioRow(waiter, { name }))
        .select('slug')
        .single()
        .then((result) => result);
      await expect.poll(() => tx.isBlockingSomeone()).toBe(true);
    } finally {
      await tx.commit();
    }
    const { data, error } = await pending;

    expect(error).toBeNull();
    expect(data!.slug).toMatch(new RegExp(`^${plain}-[0-9a-f]{4}$`));
  });

  it('ignores a slug that the owner sends, and keeps the slug on a rename', async () => {
    const id = uniqueSuffix();
    const {
      host,
      id: studioId,
      slug,
    } = await insertStudio(`Rename ${id}`, {
      slug: `chosen-${id}`,
    });
    expect(slug).toBe(`rename-${id}`);

    for (const change of [
      { name: `Renamed ${id}` },
      { slug: `chosen-${id}` },
    ]) {
      const { data, error } = await host.client
        .from('studios')
        .update(change)
        .eq('id', studioId)
        .select('slug')
        .single();
      expect(error).toBeNull();
      expect(data!.slug).toBe(slug);
    }
  });

  it('lets a Visitor read the slug of a public Studio, but no private column', async () => {
    const host = await newHost();
    const studioId = await createStudio(host, { approvedBy: platformAdmin });
    const anon = createAnonClient();

    const { data, error } = await anon
      .from('studios')
      .select('slug')
      .eq('id', studioId)
      .single();
    expect(error).toBeNull();
    expect(data!.slug).toMatch(/^integration-studio-/);

    for (const column of ['host_contact', 'verification_note']) {
      const refused = await anon
        .from('studios')
        .select(column)
        .eq('id', studioId);
      expect(refused.error?.code).toBe('42501');
    }
  });
});
