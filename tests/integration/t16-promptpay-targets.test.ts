import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createStudio, listingRow } from './helpers/fixtures';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

describe('T16 (#331): PromptPay target columns', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  let host: TestUserContext;
  let studioId = '';

  const listing = (extra: Record<string, unknown> = {}) =>
    listingRow(studioId, {
      title: 'T16 Class',
      price: 500,
      max_group_size: 4,
      promptpay_qr_url: 'https://example.com/qr.png',
      status: 'paused',
      ...extra,
    });

  beforeAll(async () => {
    host = await registry.createUser({ label: 't16-host', displayName: 'T16' });
    studioId = await createStudio(host);
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('still saves a Listing from the live frontend, which writes only promptpay_id', async () => {
    const { data: inserted, error } = await host.client
      .from('listings')
      .insert(listing({ promptpay_id: '0812345678' }))
      .select('id')
      .single();
    expect(error).toBeNull();
    const { data } = await admin
      .from('listings')
      .select('promptpay_id, promptpay_target_type, promptpay_target')
      .eq('id', inserted!.id)
      .single();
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

  it.each([
    ['target without a type', { promptpay_target_type: 'phone' }],
    ['type without a target', { promptpay_target: '0812345678' }],
  ])('requires the type and the target together: %s', async (_name, half) => {
    const { error } = await host.client.from('listings').insert(listing(half));
    expect(error?.message).toContain('promptpay_target_valid');
  });

  describe('Studio defaults', () => {
    let defaultsHost: TestUserContext;
    let defaultsStudioId = '';

    beforeEach(async () => {
      defaultsHost = await registry.createUser({ label: 't16-defaults-host' });
      defaultsStudioId = await createStudio(defaultsHost);
    });

    it('accepts a valid default target', async () => {
      const ok = await defaultsHost.client
        .from('studios')
        .update({
          default_promptpay_target_type: 'ewallet',
          default_promptpay_target: '004990000000123',
        })
        .eq('id', defaultsStudioId);
      expect(ok.error).toBeNull();
    });

    it('rejects a default target that does not match its type', async () => {
      const bad = await defaultsHost.client
        .from('studios')
        .update({
          default_promptpay_target_type: 'phone',
          default_promptpay_target: '123',
        })
        .eq('id', defaultsStudioId);
      expect(bad.error?.message).toContain('promptpay_target_valid');
    });

    it('rejects clearing only the default target', async () => {
      const ok = await defaultsHost.client
        .from('studios')
        .update({
          default_promptpay_target_type: 'ewallet',
          default_promptpay_target: '004990000000123',
        })
        .eq('id', defaultsStudioId);
      expect(ok.error).toBeNull();

      const half = await defaultsHost.client
        .from('studios')
        .update({ default_promptpay_target: null })
        .eq('id', defaultsStudioId);
      expect(half.error?.message).toContain('promptpay_target_valid');
    });
  });
});
