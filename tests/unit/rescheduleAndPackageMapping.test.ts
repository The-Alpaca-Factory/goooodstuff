import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { formatCancellationPolicyLabel } from '../../shared/data/listings';
import {
  fetchBookingHostContact,
  mapDbBookingToLiveBooking,
  type DbBookingRow,
} from '../../src/services/bookingsService';
import { getGuestCancellationEligibility } from '../../src/services/cancellationService';
import {
  mapDbListingToListing,
  type DbListingRow,
} from '../../src/services/listingsService';
import { createListingWithSessions } from '../../src/services/hostListingsService';
import { ok, recordingClient } from './fakes/recordingClient';

function makeDbListingRow(overrides: Partial<DbListingRow> = {}): DbListingRow {
  return {
    id: 'listing-1',
    studio_id: 'studio-1',
    slug: 'ari-tufting',
    title: 'Ari Tufting',
    tagline: 'Tuft your own rug.',
    category: 'Craft',
    custom_category_label: null,
    neighborhood: 'Ari',
    meeting_point: 'BTS Ari Exit 3',
    meeting_note: '',
    google_maps_url: 'https://maps.app.goo.gl/example',
    highlights: ['All yarn included', ''],
    pricing_options: [
      { id: 'solo', name: 'Solo', price: 900, seatsPerUnit: 1 },
      { id: 'buddy', name: 'Buddy Pack', price: 1600, seatsPerUnit: 2 },
    ],
    schedule_config: { mode: 'recurring', daysOfWeek: [6], times: ['14:00'] },
    level: 'All levels',
    price: 900,
    youth_allowed: false,
    youth_price: 0,
    youth_note: null,
    duration_hours: 3,
    max_group_size: 6,
    cancellation_policy: 'reschedule_48h',
    images: [],
    about: {},
    payment_destination: {
      qr_url: 'https://cdn.example.com/studio-qr.png',
      account_name: 'Ari Studio Co.',
      promptpay_id: '089-999-8888',
      target_type: null,
      target: null,
    },
    status: 'published',
    rating_avg: 0,
    review_count: 0,
    created_at: '2026-12-10T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
    studio: {
      id: 'studio-1',
      name: 'Ari Studio',
      bio: 'Local craft studio',
      primary_neighborhood: 'Ari',
      verification_status: 'approved',
    },
    sessions: [],
    ...overrides,
  };
}

describe('issue 193 domain & service mappers', () => {
  it('maps reschedule_48h labels, Studio default PromptPay QR, and IG-native Listing fields', () => {
    const mapped = mapDbListingToListing(makeDbListingRow());
    expect(mapped.cancellationPolicyCode).toBe('reschedule_48h');
    expect(mapped.cancellationPolicy).toBe(
      formatCancellationPolicyLabel('reschedule_48h'),
    );
    expect(mapped.googleMapsUrl).toBe('https://maps.app.goo.gl/example');
    expect(mapped.highlights).toEqual(['All yarn included']);
    expect(mapped.pricingOptions).toHaveLength(2);
    expect(mapped.scheduleConfig).toEqual({
      mode: 'recurring',
      daysOfWeek: [6],
      times: ['14:00'],
    });
    expect(mapped.promptPayQr).toEqual({
      qrImageUrl: 'https://cdn.example.com/studio-qr.png',
      accountName: 'Ari Studio Co.',
      promptPayId: '089-999-8888',
    });
  });

  it('maps the resolved PromptPay destination, target included', () => {
    const mapped = mapDbListingToListing(
      makeDbListingRow({
        payment_destination: {
          qr_url: 'https://cdn.example.com/listing-qr.png',
          account_name: 'Override Name',
          promptpay_id: '089-999-8888',
          target_type: 'phone',
          target: '0800000000',
        },
      }),
    );
    expect(mapped.promptPayQr).toEqual({
      qrImageUrl: 'https://cdn.example.com/listing-qr.png',
      accountName: 'Override Name',
      promptPayId: '089-999-8888',
      promptPayTarget: { type: 'phone', target: '0800000000' },
    });
  });

  it('treats reschedule_48h as non-self-cancellable in guest cancellation eligibility', () => {
    expect(
      getGuestCancellationEligibility({
        dbStatus: 'confirmed',
        cancellationPolicySnapshot: 'reschedule_48h',
        startsAt: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      }),
    ).toEqual({
      canCancel: false,
      reasonLabel: 'Reschedule only (48h+ notice to host)',
    });
  });

  it('maps selected_options onto LiveBooking and fetches host contact via RPC', async () => {
    const row: DbBookingRow = {
      id: 'b-1',
      ticket_code: 'GS-ABCDE',
      session_id: 's-1',
      listing_id: 'l-1',
      studio_id: 'studio-1',
      guest_user_id: 'u-1',
      guest_name: 'Mint',
      guest_contact: '089-123-4567',
      guest_note: null,
      adults: 2,
      youths: 0,
      seat_count: 2,
      unit_price_snapshot: 900,
      youth_price_snapshot: 0,
      subtotal: 1600,
      total: 1600,
      selected_options: [
        {
          id: 'buddy',
          name: 'Buddy Pack',
          unitPrice: 1600,
          seatsPerUnit: 2,
          quantity: 1,
        },
      ],
      cancellation_policy_snapshot: 'reschedule_48h',
      payment_method: 'promptpay',
      transfer_slip_path: 'u-1/slip.png',
      rejection_reason: null,
      is_walk_in: false,
      status: 'confirmed',
      checked_in_at: null,
      cancelled_at: null,
      refunded_at: null,
      created_at: '2026-12-10T00:00:00Z',
      updated_at: '2026-12-10T00:00:00Z',
    };

    const live = mapDbBookingToLiveBooking(row);
    expect(live.selectedOptions).toEqual(row.selected_options);
    expect(live.cancellationPolicySnapshot).toBe('reschedule_48h');

    const rpc = vi
      .fn()
      .mockResolvedValue({ data: '  LINE: @arihandcraft  ', error: null });
    const client = { rpc } as unknown as SupabaseClient;

    const contactRes = await fetchBookingHostContact('b-1', client);
    expect(rpc).toHaveBeenCalledWith('get_booking_host_contact', {
      p_booking_id: 'b-1',
    });
    expect(contactRes).toEqual({
      hostContact: 'LINE: @arihandcraft',
      error: null,
    });
  });

  it('persists pricing_options and syncs price to min(option.price) on createListingWithSessions', async () => {
    const { client, calls } = recordingClient((call) => {
      const first = call.ops[0]?.[0];
      if (call.target === 'from:studios') {
        return ok({ id: 'studio-1', owner_id: 'u-1', name: 'Ari Studio' });
      }
      if (call.target === 'from:listings' && first === 'insert') {
        return ok({ id: 'listing-1' });
      }
      if (call.target === 'from:listings' && first === 'select') {
        return ok(makeDbListingRow({ cancellation_policy: 'non_refundable' }));
      }
      return undefined;
    });

    const res = await createListingWithSessions(
      {
        ownerId: 'u1',
        title: 'Ari Tufting',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'BTS Ari Exit 3',
        price: 9999,
        pricingOptions: [
          { id: 'buddy', name: 'Buddy Pack', price: 1600, seatsPerUnit: 2 },
          { id: 'solo', name: 'Solo', price: 900, seatsPerUnit: 1 },
        ],
        durationHours: 3,
        maxGroupSize: 6,
        cancellationPolicy: 'non_refundable',
        images: [{ url: 'https://img.test/a.jpg', alt: 'A' }],
        about: { intro: 'Hi', steps: [], included: [], goodToKnow: [] },
        status: 'paused',
      },
      { client },
    );

    expect(res.error).toBeNull();
    const insertCall = calls.find(
      (c) => c.target === 'from:listings' && c.ops[0]?.[0] === 'insert',
    );
    const insertRows = insertCall?.ops[0]?.[1] as
      | Array<Record<string, unknown>>
      | undefined;
    const insertedPayload = insertRows?.[0];
    expect(insertedPayload).toBeDefined();
    expect(insertedPayload!.price).toBe(900);
    expect(insertedPayload!.cancellation_policy).toBe('non_refundable');
    expect(insertedPayload!.pricing_options).toEqual([
      { id: 'buddy', name: 'Buddy Pack', price: 1600, seatsPerUnit: 2 },
      { id: 'solo', name: 'Solo', price: 900, seatsPerUnit: 1 },
    ]);
  });
});
