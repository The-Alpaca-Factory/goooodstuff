import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStudio, listingRow } from './helpers/fixtures';
import { paymentDestinationCases } from '../shared/paymentDestinationCases';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';

describe('T17 (#359): listing_payment_destination parity', () => {
  const admin = createAdminClient();
  const registry = new TestUserRegistry(admin);
  let host: TestUserContext;
  let studioId = '';

  beforeAll(async () => {
    host = await registry.createUser({ label: 't17-host', displayName: 'T17' });
    studioId = await createStudio(host);
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it.each(paymentDestinationCases)('$name', async (c) => {
    const studioUpdate = await admin
      .from('studios')
      .update({
        default_promptpay_qr_url: c.studio.qr_url,
        default_promptpay_account_name: c.studio.account_name,
        default_promptpay_id: c.studio.id,
        default_promptpay_target_type: c.studio.target_type,
        default_promptpay_target: c.studio.target,
      })
      .eq('id', studioId);
    expect(studioUpdate.error).toBeNull();

    const inserted = await admin
      .from('listings')
      .insert(
        listingRow(studioId, {
          title: 'T17 Class',
          price: 500,
          max_group_size: 4,
          status: 'paused',
          promptpay_qr_url: c.listing.qr_url,
          promptpay_account_name: c.listing.account_name,
          promptpay_id: c.listing.id,
          promptpay_target_type: c.listing.target_type,
          promptpay_target: c.listing.target,
        }),
      )
      .select('id')
      .single();
    expect(inserted.error).toBeNull();

    const asAdmin = await admin
      .from('listings')
      .select('payment_destination:listing_payment_destination')
      .eq('id', inserted.data?.id ?? '')
      .single();
    expect(asAdmin.error).toBeNull();
    expect(asAdmin.data?.payment_destination).toEqual(c.expected);

    const asHost = await host.client
      .from('listings')
      .select('payment_destination:listing_payment_destination')
      .eq('id', inserted.data?.id ?? '')
      .single();
    expect(asHost.error).toBeNull();
    expect(asHost.data?.payment_destination).toEqual(c.expected);
  });
});
