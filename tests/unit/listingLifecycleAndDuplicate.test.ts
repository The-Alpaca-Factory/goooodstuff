import { describe, expect, it } from 'vitest';
import { createQueryClient } from '../../src/lib/queryClient';
import { queryKeys } from '../../src/lib/queryKeys';
import { storeDuplicatedListing } from '../../src/lib/hostQueries';
import { mapDbListingToListing } from '../../shared/services/listingCardMapper';
import { getDraftPublishValidation } from '../../src/utils/hostDashboardMetrics';
import {
  createListingWithSessions,
  duplicateListing,
  toggleListingStatus,
  updateListingWithSessions,
  type HostListingInput,
} from '../../src/services/hostListingsService';
import type { Listing } from '../../shared/types';
import {
  fail,
  ok,
  recordingClient,
  type Outcome,
  type RecordedCall,
} from './fakes/recordingClient';

const STUDIO = { id: 's1', owner_id: 'u1', name: 'Ari Clay Studio' };

const FULL_DB_ROW = {
  id: 'l-new',
  studio_id: 's1',
  slug: 'clay-night-copy',
  title: 'Clay Night (Copy)',
  tagline: 'Line 1 Line 2',
  category: 'Craft',
  custom_category_label: null,
  categories: ['Craft', 'Social'],
  custom_categories: ['Wheel Throwing'],
  neighborhood: 'Ari',
  meeting_point: 'Soi Ari 4',
  meeting_note: '2nd floor',
  google_maps_url: 'https://maps.app.goo.gl/ari',
  highlights: ['All materials included', 'Thai & English'],
  host_ids: ['owner', 'host-2'],
  pricing_options: [
    { id: 'opt1', name: 'Couple Pass', price: 1600, seatsPerUnit: 2 },
  ],
  schedule_config: null,
  level: 'Beginner friendly',
  price: 900,
  youth_allowed: true,
  youth_price: 900,
  youth_note: 'Ages 8–14',
  duration_hours: 2.5,
  max_group_size: 8,
  cancellation_policy: 'non_refundable',
  images: [{ url: 'https://img.test/a.jpg', alt: 'Clay' }],
  about: {
    intro: 'Line 1\nLine 2 🎨',
    steps: [],
    included: [],
    takeHome: '1 glazed mug',
    goodToKnow: [],
  },
  payment_destination: {
    qr_url: 'https://img.test/qr.png',
    account_name: 'Ari Clay',
    promptpay_id: '0812345678',
    target_type: 'phone',
    target: '0812345678',
  },
  status: 'paused',
  rating_avg: 0,
  review_count: 0,
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
  studio: {
    id: 's1',
    name: 'Ari Clay Studio',
    bio: 'Studio bio',
    primary_neighborhood: 'Ari',
    verification_status: 'approved',
  },
  sessions: [],
};

describe('0-photo Draft mapping & multi-category write payload', () => {
  it('preserves empty images on 0-photo Drafts without injecting fallback stock photos', () => {
    const mapped = mapDbListingToListing(
      {
        ...FULL_DB_ROW,
        images: [],
        status: 'paused',
      } as never,
      new Date('2026-12-10T00:00:00Z'),
    );
    expect(mapped.images).toEqual([]);
    expect(mapped.categories).toEqual(['Craft', 'Social']);
    expect(mapped.customCategories).toEqual(['Wheel Throwing']);
    expect(mapped.googleMapsUrl).toBe('https://maps.app.goo.gl/ari');
    expect(mapped.highlights).toEqual([
      'All materials included',
      'Thai & English',
    ]);
    expect(mapped.youthPrice).toBe(900);
  });

  it('preserves empty about.intro on bare Drafts instead of synthesizing fallback intro', () => {
    const bareDraft = mapDbListingToListing(
      {
        ...FULL_DB_ROW,
        tagline: '',
        images: [
          { url: 'https://img.test/a.jpg', alt: 'Clay 1' },
          { url: 'https://img.test/b.jpg', alt: 'Clay 2' },
          { url: 'https://img.test/c.jpg', alt: 'Clay 3' },
        ],
        google_maps_url: 'https://maps.app.goo.gl/ari',
        about: {
          intro: '',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        price: 0,
        status: 'paused',
        sessions: [
          {
            id: 'sess-1',
            listing_id: 'l-new',
            starts_at: '2026-12-15T07:00:00Z',
            ends_at: '2026-12-15T09:00:00Z',
            capacity: 8,
            booked_seats: 0,
            status: 'open',
            cancel_reason: null,
          },
        ],
      } as never,
      new Date('2026-12-10T00:00:00Z'),
      { preserveEmptyImages: true },
    );
    expect(bareDraft.about.intro).toBe('');
    expect(
      getDraftPublishValidation(
        bareDraft,
        undefined,
        new Date('2026-12-10T00:00:00Z'),
      ),
    ).toEqual({
      step: 1,
      message: 'Add a description for guests.',
    });

    const publishedMissingIntro = mapDbListingToListing(
      {
        ...FULL_DB_ROW,
        tagline: '',
        about: { intro: '', steps: [], included: [], goodToKnow: [] },
        status: 'published',
      } as never,
      new Date('2026-12-10T00:00:00Z'),
    );
    expect(publishedMissingIntro.about.intro).toBe(
      'Join Ari Clay Studio in Ari, Bangkok.',
    );
  });

  it('persists google_maps_url, highlights, categories, custom_categories, and synced primary category', async () => {
    const { client, calls } = recordingClient((call: RecordedCall): Outcome => {
      if (call.target === 'rpc:get_host_payment_details') return ok([]);
      if (call.target === 'from:studios') return ok(STUDIO);
      if (call.target === 'from:listings' && call.ops[0]?.[0] === 'insert') {
        return ok({ id: 'l-new' });
      }
      return ok(FULL_DB_ROW);
    });

    const input: HostListingInput = {
      ownerId: 'u1',
      title: 'Clay Night',
      categories: ['Food', 'Craft'],
      customCategories: ['Matcha', 'Ceramics'],
      neighborhood: 'Ari',
      meetingPoint: 'Soi Ari 4',
      googleMapsUrl: 'https://maps.app.goo.gl/ari',
      highlights: ['All materials included', 'Drinks & snacks'],
      price: 850,
      youthAllowed: true,
      youthNote: 'Ages 8+',
      durationHours: 2,
      maxGroupSize: 6,
      scheduleConfig: {
        mode: 'weekly',
        daysOfWeek: [6, 0],
        times: ['10:00', '14:00'],
        windowPreset: '4w',
        capacity: 6,
      },
      cancellationPolicy: 'free_24h',
      images: [],
      about: {
        intro: 'Line 1\nLine 2 🎨',
        steps: [],
        included: [],
        goodToKnow: [],
      },
      status: 'paused',
    };

    const res = await createListingWithSessions(input, { client });
    expect(res.error).toBeNull();
    const insertedRow = calls[1].ops[0][1][0] as Record<string, unknown>;
    expect(insertedRow).toMatchObject({
      category: 'Food',
      custom_category_label: null,
      categories: ['Food', 'Craft'],
      custom_categories: ['Matcha', 'Ceramics'],
      google_maps_url: 'https://maps.app.goo.gl/ari',
      highlights: ['All materials included', 'Drinks & snacks'],
      images: [],
      youth_price: 850,
      youth_note: 'Ages 8+',
      schedule_config: {
        mode: 'weekly',
        daysOfWeek: [6, 0],
        times: ['10:00', '14:00'],
        windowPreset: '4w',
        capacity: 6,
      },
      status: 'paused',
    });
    expect((insertedRow.about as { intro: string }).intro).toBe(
      'Line 1\nLine 2 🎨',
    );
  });
});

describe('One-way Draft -> Published lifecycle', () => {
  it('blocks reverting a published listing to paused via toggleListingStatus', async () => {
    const { client, calls } = recordingClient((call: RecordedCall): Outcome => {
      if (call.target === 'from:listings' && call.ops[0]?.[0] === 'select') {
        return ok({ id: 'l1', status: 'published' });
      }
      return ok({ id: 'l1' });
    });

    const res = await toggleListingStatus('l1', 'paused', { client });
    expect(res.listing).toBeNull();
    expect(res.error).toMatch(/cannot be reverted to Draft/i);
    expect(calls).toHaveLength(1);
  });

  it('blocks reverting a published listing to paused via updateListingWithSessions', async () => {
    const { client, calls } = recordingClient((call: RecordedCall): Outcome => {
      if (call.target === 'from:listings' && call.ops[0]?.[0] === 'select') {
        return ok({ id: 'l1', status: 'published' });
      }
      return ok([]);
    });

    const res = await updateListingWithSessions(
      'l1',
      {
        ownerId: 'u1',
        title: 'Clay',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Ari',
        price: 0,
        durationHours: 2,
        maxGroupSize: 6,
        cancellationPolicy: 'free_24h',
        images: [],
        about: { intro: '', steps: [], included: [], goodToKnow: [] },
        status: 'paused',
      },
      { client },
    );
    expect(res.listing).toBeNull();
    expect(res.error).toMatch(/cannot be reverted to Draft/i);
    expect(calls).toHaveLength(1);
  });

  it('allows updating a listing that is still a paused draft', async () => {
    const { client } = recordingClient((call: RecordedCall): Outcome => {
      const first = call.ops[0]?.[0];
      if (call.target === 'from:listings' && first === 'select') {
        const selectCols = String(call.ops[0]?.[1]?.[0] ?? '');
        if (selectCols === 'id, status') {
          return ok({ id: 'l-new', status: 'paused' });
        }
        return ok(FULL_DB_ROW);
      }
      if (call.target === 'from:sessions' && first === 'select') return ok([]);
      if (call.target === 'from:listings' && first === 'update') {
        return ok({ id: 'l-new' });
      }
      return ok(null);
    });

    const res = await updateListingWithSessions(
      'l-new',
      {
        ownerId: 'u1',
        title: 'Draft Edit',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Ari',
        price: 0,
        durationHours: 2,
        maxGroupSize: 6,
        cancellationPolicy: 'free_24h',
        images: [],
        about: { intro: '', steps: [], included: [], goodToKnow: [] },
        status: 'paused',
      },
      { client },
    );
    expect(res.error).toBeNull();
    expect(res.listing?.status).toBe('paused');
  });
});

describe('duplicateListing', () => {
  const SOURCE_ROW = {
    id: 'l-src',
    studio_id: 's1',
    title: 'Clay Night',
    tagline: 'Line 1 Line 2',
    category: 'Craft',
    custom_category_label: null,
    categories: ['Craft', 'Social'],
    custom_categories: ['Wheel Throwing'],
    neighborhood: 'Ari',
    meeting_point: 'Soi Ari 4',
    meeting_note: '2nd floor',
    google_maps_url: 'https://maps.app.goo.gl/ari',
    highlights: ['All materials included', 'Thai & English'],
    host_ids: ['owner', 'host-2'],
    pricing_options: [
      { id: 'opt1', name: 'Couple Pass', price: 1600, seatsPerUnit: 2 },
    ],
    level: 'Beginner friendly',
    price: 900,
    youth_allowed: true,
    youth_price: 900,
    youth_note: 'Ages 8–14',
    duration_hours: 2.5,
    max_group_size: 8,
    cancellation_policy: 'non_refundable',
    images: [{ url: 'https://img.test/a.jpg', alt: 'Clay' }],
    about: {
      intro: 'Line 1\nLine 2 🎨',
      steps: [],
      included: [],
      takeHome: '1 glazed mug',
      goodToKnow: [],
    },
    promptpay_qr_url: 'https://img.test/qr.png',
    promptpay_account_name: 'Ari Clay',
    promptpay_id: '0812345678',
    promptpay_target_type: 'phone',
    promptpay_target: '0812345678',
  };

  it('clones listing fields into a new Draft with 0 sessions and invalidates host queries', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(queryKeys.hostListings('u1'), {
      studio: STUDIO,
      listings: [],
    });
    const invalidateSpy = {
      calls: [] as unknown[],
    };
    const origInvalidate = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = ((filters: unknown) => {
      invalidateSpy.calls.push(filters);
      return origInvalidate(filters as never);
    }) as typeof queryClient.invalidateQueries;

    const { client, calls } = recordingClient((call: RecordedCall): Outcome => {
      const first = call.ops[0]?.[0];
      if (call.target === 'rpc:get_host_payment_details') {
        return ok([
          { listing_id: 'l-src', destination: {}, own: SOURCE_ROW },
          { listing_id: 'l-new', destination: {}, own: SOURCE_ROW },
        ]);
      }
      if (call.target === 'from:studios') return ok(STUDIO);
      if (call.target === 'from:listings' && first === 'select') {
        const eqs = call.ops
          .filter(([op]) => op === 'eq')
          .map(([, args]) => args);
        if (eqs.some(([col]) => col === 'studio_id')) {
          return ok(SOURCE_ROW);
        }
        return ok(FULL_DB_ROW);
      }
      if (call.target === 'from:listings' && first === 'insert') {
        return ok({ id: 'l-new' });
      }
      return ok(null);
    });

    const res = await duplicateListing('l-src', {
      client,
      queryClient,
    });
    expect(res.error).toBeNull();
    expect(res.listing?.slug).toBe('clay-night-copy');
    expect(res.listing?.status).toBe('paused');
    expect(res.listing?.sessions).toEqual([]);
    expect(res.listing?.hostIds).toEqual(['owner', 'host-2']);

    const insertCall = calls.find(
      (c) => c.target === 'from:listings' && c.ops[0]?.[0] === 'insert',
    );
    expect(insertCall?.ops[0][1][0]).toMatchObject({
      studio_id: 's1',
      slug: 'clay-night-copy',
      title: 'Clay Night (Copy)',
      status: 'paused',
      schedule_config: null,
      categories: ['Craft', 'Social'],
      custom_categories: ['Wheel Throwing'],
      google_maps_url: 'https://maps.app.goo.gl/ari',
      highlights: ['All materials included', 'Thai & English'],
      host_ids: ['owner', 'host-2'],
      promptpay_qr_url: 'https://img.test/qr.png',
      promptpay_target_type: 'phone',
      promptpay_target: '0812345678',
    });
    expect(calls.some((c) => c.target === 'from:sessions')).toBe(false);
    expect(invalidateSpy.calls).toContainEqual({
      queryKey: queryKeys.hostListings('u1'),
    });
    expect(invalidateSpy.calls).toContainEqual({
      queryKey: queryKeys.hostListingScope('u1'),
    });
  });

  it('handles missing ID, missing listing, and DB failures', async () => {
    const empty = await duplicateListing('  ');
    expect(empty).toEqual({ listing: null, error: 'Listing ID is required.' });

    const notFound = recordingClient((call: RecordedCall): Outcome => {
      if (call.target === 'from:studios') return ok(STUDIO);
      return ok(null);
    });
    expect(
      await duplicateListing('l-missing', { client: notFound.client }),
    ).toEqual({
      listing: null,
      error: 'Listing not found or you do not have permission to duplicate it.',
    });

    const failed = recordingClient((call: RecordedCall): Outcome => {
      if (call.target === 'from:studios') return ok(STUDIO);
      return fail('db timeout');
    });
    expect(await duplicateListing('l-src', { client: failed.client })).toEqual({
      listing: null,
      error: 'db timeout',
    });
  });

  it('storeDuplicatedListing prepends the copy to hostListings cache', async () => {
    const queryClient = createQueryClient();
    queryClient.setQueryData(queryKeys.hostListings('u1'), {
      studio: STUDIO,
      listings: [{ id: 'l-src', slug: 'clay-night', title: 'Clay Night' }],
    });
    const copy = {
      id: 'l-new',
      slug: 'clay-night-copy',
      title: 'Clay Night (Copy)',
    } as Listing;
    await storeDuplicatedListing(queryClient, 'u1', copy);
    const data = queryClient.getQueryData<{ listings: Listing[] }>(
      queryKeys.hostListings('u1'),
    );
    expect(data?.listings.map((l) => l.id)).toEqual(['l-new', 'l-src']);
  });
});
