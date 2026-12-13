import { describe, expect, it } from 'vitest';
import {
  mapDbListingToListing,
  type DbListingRow,
} from '../../src/services/listingsService';
import {
  paymentDestinationCases,
  type PaymentDestination,
} from '../shared/paymentDestinationCases';

function rowFor(
  c: (typeof paymentDestinationCases)[number],
  resolved: PaymentDestination,
): DbListingRow {
  return {
    id: 'l1',
    studio_id: 's1',
    slug: 'x',
    title: 'X',
    tagline: 't',
    category: 'Craft',
    custom_category_label: null,
    neighborhood: 'Ari',
    meeting_point: 'Ari',
    meeting_note: '',
    level: 'All levels',
    price: 900,
    youth_allowed: false,
    youth_price: 0,
    youth_note: null,
    duration_hours: 2,
    max_group_size: 6,
    cancellation_policy: 'free_24h',
    images: [],
    about: {},
    promptpay_qr_url: c.listing.qr_url,
    promptpay_account_name: c.listing.account_name,
    promptpay_id: c.listing.id,
    promptpay_target_type: c.listing.target_type,
    promptpay_target: c.listing.target,
    status: 'published',
    rating_avg: 0,
    review_count: 0,
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
    studio: {
      id: 's1',
      name: 'S',
      bio: 'b',
      primary_neighborhood: 'Ari',
      verification_status: 'approved',
      default_promptpay_qr_url: c.studio.qr_url,
      default_promptpay_account_name: c.studio.account_name,
      default_promptpay_id: c.studio.id,
      default_promptpay_target_type: c.studio.target_type,
      default_promptpay_target: c.studio.target,
    },
    sessions: [],
    ...(resolved ? {} : {}),
  } as DbListingRow;
}

function expectedConfig(e: PaymentDestination) {
  if (!e.qr_url) return undefined;
  return {
    qrImageUrl: e.qr_url,
    ...(e.account_name ? { accountName: e.account_name } : {}),
    ...(e.promptpay_id ? { promptPayId: e.promptpay_id } : {}),
    ...(e.target_type && e.target
      ? { promptPayTarget: { type: e.target_type, target: e.target } }
      : {}),
  };
}

describe('Listing card mapper: effective PromptPay destination (#359)', () => {
  it.each(paymentDestinationCases)('$name', (c) => {
    const mapped = mapDbListingToListing(rowFor(c, c.expected));
    expect(mapped.promptPayQr).toEqual(expectedConfig(c.expected));
  });
});
