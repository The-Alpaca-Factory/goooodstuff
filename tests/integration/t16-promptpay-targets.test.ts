import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

describe('T16 (#331): PromptPay target columns', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  const run = crypto.randomBytes(4).toString('hex');
  let host: TestUserContext;
  let studioId = '';
  let count = 0;

  const listing = (extra: Record<string, unknown> = {}) => ({
    studio_id: studioId,
    slug: `t16-${run}-${(count += 1)}`,
    title: 'T16 Class',
    tagline: 't',
    category: 'Craft',
    neighborhood: 'Ari',
    meeting_point: 'Studio',
    price: 500,
    duration_hours: 2,
    max_group_size: 4,
    cancellation_policy: 'free_24h',
    promptpay_qr_url: 'https://example.com/qr.png',
    status: 'paused',
    ...extra,
  });

  beforeAll(async () => {
    host = await registry.createUser({ label: 't16-host', displayName: 'T16' });
    const { data, error } = await host.client
      .from('studios')
      .insert({
        owner_id: host.id,
        name: `T16 Studio ${run}`,
        bio: 'b',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();
    if (error || !data) throw new Error(`studio: ${error?.message}`);
    studioId = data.id;
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('still saves a Listing from the live frontend, which writes only promptpay_id', async () => {
    const { data, error } = await host.client
      .from('listings')
      .insert(listing({ promptpay_id: '0812345678' }))
      .select('promptpay_id, promptpay_target_type, promptpay_target')
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({
      promptpay_id: '0812345678',
      promptpay_target_type: null,
      promptpay_target: null,
    });
  });

  it.each([
    ['phone', '0812345678'],
    ['national_id', '1234567890123'],
    ['ewallet', '004990000000123'],
    ['biller', '010753600031501'],
  ])('accepts a %s target', async (type, target) => {
    const { error } = await host.client
      .from('listings')
      .insert(
        listing({ promptpay_target_type: type, promptpay_target: target }),
      );
    expect(error).toBeNull();
  });

  it.each([
    ['phone', '812345678'],
    ['phone', '08123456789'],
    ['national_id', '123456789012'],
    ['ewallet', '00499000000012'],
    ['ewallet', '00499000000012a'],
    ['biller', ''],
    ['biller', '1'.repeat(21)],
    ['other', '0812345678'],
  ])('rejects a %s target of %s', async (type, target) => {
    const { error } = await host.client
      .from('listings')
      .insert(
        listing({ promptpay_target_type: type, promptpay_target: target }),
      );
    expect(error?.message).toContain('promptpay_target_valid');
  });

  it('requires the type and the target together', async () => {
    for (const half of [
      { promptpay_target_type: 'phone' },
      { promptpay_target: '0812345678' },
    ]) {
      const { error } = await host.client
        .from('listings')
        .insert(listing(half));
      expect(error?.message).toContain('promptpay_target_valid');
    }
  });

  it('applies the same rules to Studio defaults', async () => {
    const ok = await host.client
      .from('studios')
      .update({
        default_promptpay_target_type: 'ewallet',
        default_promptpay_target: '004990000000123',
      })
      .eq('id', studioId);
    expect(ok.error).toBeNull();

    const bad = await host.client
      .from('studios')
      .update({
        default_promptpay_target_type: 'phone',
        default_promptpay_target: '123',
      })
      .eq('id', studioId);
    expect(bad.error?.message).toContain('promptpay_target_valid');

    const half = await host.client
      .from('studios')
      .update({ default_promptpay_target: null })
      .eq('id', studioId);
    expect(half.error?.message).toContain('promptpay_target_valid');
  });
});
