import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  futureIsoRange,
  listingRow,
  sessionRow,
  uniqueSuffix,
} from './helpers/fixtures';
import {
  fetchPublishedListingBySlug,
  fetchPublishedListings,
} from '../../src/services/listingsService';

const PAID_LISTING = {
  title: 'Rug Tufting Workshop · ทอพรมอารีย์',
  tagline: 'Design and tuft a mini rug in Bangkok',
  category: 'Other',
  custom_category_label: 'Tufting · ทอพรม',
  meeting_point: 'Soi Ari 4, Bangkok',
  price: 1450,
  youth_allowed: true,
  youth_price: 750,
  duration_hours: 2.5,
  max_group_size: 6,
  cancellation_policy: 'non_refundable',
  promptpay_qr_url: 'https://storage.example.com/promptpay/ari-makers.png',
  promptpay_account_name: 'Ari Makers Lab',
  promptpay_id: '081-234-5678',
  rating_avg: 4.95,
  review_count: 18,
};

describe('T2 (#40): Public Listings, Sessions, Publishing Gate & RLS Visibility', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);

  let pendingHost: TestUserContext;
  let approvedHost: TestUserContext;
  let rejectedHost: TestUserContext;
  let guestUser: TestUserContext;
  let adminUser: TestUserContext;

  let pendingStudioId = '';
  let approvedStudioId = '';
  let rejectedStudioId = '';

  // Hosts and Studios are never mutated; each test creates its own Listings and Sessions.
  beforeAll(async () => {
    pendingHost = await registry.createUser({
      label: 't2-pending-host',
      displayName: 'Pending Host',
    });
    approvedHost = await registry.createUser({
      label: 't2-approved-host',
      displayName: 'Approved Host',
    });
    rejectedHost = await registry.createUser({
      label: 't2-rejected-host',
      displayName: 'Rejected Host',
    });
    guestUser = await registry.createUser({
      label: 't2-guest',
      displayName: 'Bangkok Guest',
    });
    adminUser = await registry.createUser({
      label: 't2-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });

    pendingStudioId = await createStudio(pendingHost, {
      overrides: { name: 'Pending Ari Studio', bio: 'Awaiting verification.' },
    });
    approvedStudioId = await createStudio(approvedHost, {
      approvedBy: adminUser,
      overrides: {
        name: 'สตูดิโออารีย์ · Ari Makers Lab',
        bio: 'Verified Bangkok studio running small-group craft & sketching sessions.',
        teaching_categories: ['Craft', 'Other'],
        custom_categories: ['Tufting'],
      },
    });
    rejectedStudioId = await createStudio(rejectedHost, {
      overrides: {
        name: 'Rejected Studio',
        bio: 'Needs more info.',
        primary_neighborhood: 'Thonglor',
        teaching_categories: ['Social'],
      },
    });
    const { error } = await adminUser.client
      .from('studios')
      .update({
        verification_status: 'rejected',
        rejection_note: 'Incomplete neighborhood details',
      })
      .eq('id', rejectedStudioId);
    if (error) throw new Error(`Reject studio failed: ${error.message}`);
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  describe('publishing gate', () => {
    it('blocks an unverified Studio from publishing a paid Listing directly', async () => {
      const { error } = await pendingHost.client
        .from('listings')
        .insert(
          listingRow(pendingStudioId, { price: 850, status: 'published' }),
        );
      expect(error).not.toBeNull();
    });

    it('lets an unverified Studio publish a free (price = 0) Listing', async () => {
      const { data, error } = await pendingHost.client
        .from('listings')
        .insert(listingRow(pendingStudioId, { price: 0, status: 'published' }))
        .select('id, status, price')
        .single();
      expect(error).toBeNull();
      expect(data).toMatchObject({ status: 'published', price: 0 });
    });

    it('lets an unverified Studio save a paid paused draft', async () => {
      const { data, error } = await pendingHost.client
        .from('listings')
        .insert(
          listingRow(pendingStudioId, {
            price: 850,
            promptpay_qr_url: null,
            status: 'paused',
          }),
        )
        .select('id, status')
        .single();
      expect(error).toBeNull();
      expect(data?.status).toBe('paused');
    });

    it('blocks an unverified Studio from promoting a paid paused draft to published', async () => {
      const draft = await createListing(pendingHost.client, pendingStudioId, {
        price: 850,
        promptpay_qr_url: null,
        status: 'paused',
      });
      const { error } = await pendingHost.client
        .from('listings')
        .update({
          status: 'published',
          promptpay_qr_url: 'https://example.com/qr.png',
        })
        .eq('id', draft.id);
      expect(error).not.toBeNull();
    });

    it('blocks a rejected Studio from publishing a paid Listing', async () => {
      const { error } = await rejectedHost.client
        .from('listings')
        .insert(
          listingRow(rejectedStudioId, { price: 500, status: 'published' }),
        );
      expect(error).not.toBeNull();
    });

    it('lets a rejected Studio publish a free Listing', async () => {
      const { data, error } = await rejectedHost.client
        .from('listings')
        .insert(listingRow(rejectedStudioId, { price: 0, status: 'published' }))
        .select('id, status, price')
        .single();
      expect(error).toBeNull();
      expect(data).toMatchObject({ status: 'published', price: 0 });
    });

    it('lets a rejected Studio save a paused draft', async () => {
      const { data, error } = await rejectedHost.client
        .from('listings')
        .insert(
          listingRow(rejectedStudioId, {
            price: 500,
            promptpay_qr_url: null,
            status: 'paused',
          }),
        )
        .select('id, status')
        .single();
      expect(error).toBeNull();
      expect(data?.status).toBe('paused');
    });
  });

  describe('Static PromptPay QR gate', () => {
    it('blocks an approved Studio from publishing a paid Listing without a QR', async () => {
      const { error } = await approvedHost.client.from('listings').insert(
        listingRow(approvedStudioId, {
          price: 950,
          promptpay_qr_url: null,
          status: 'published',
        }),
      );
      expect(error).not.toBeNull();
    });

    it('rejects a whitespace-only promptpay_qr_url', async () => {
      const { error } = await approvedHost.client.from('listings').insert(
        listingRow(approvedStudioId, {
          price: 950,
          promptpay_qr_url: '   ',
          status: 'published',
        }),
      );
      expect(error).not.toBeNull();
    });

    it('lets an approved Studio save a paid Listing as paused without a QR', async () => {
      const { data, error } = await approvedHost.client
        .from('listings')
        .insert(
          listingRow(approvedStudioId, {
            price: 1100,
            promptpay_qr_url: null,
            status: 'paused',
          }),
        )
        .select('id, status')
        .single();
      expect(error).toBeNull();
      expect(data?.status).toBe('paused');
    });

    it('lets an approved Studio publish a free Listing without a QR', async () => {
      const slug = `t2-${uniqueSuffix()}-free`;
      const { data, error } = await approvedHost.client
        .from('listings')
        .insert(
          listingRow(approvedStudioId, {
            slug,
            title: 'Free Urban Sketching Walk',
            category: 'Culture',
            price: 0,
            promptpay_qr_url: null,
            status: 'published',
          }),
        )
        .select('id, slug, price, status')
        .single();
      expect(error).toBeNull();
      expect(data).toMatchObject({
        slug,
        price: 0,
        status: 'published',
      });
    });

    it('lets an approved Studio publish a paid Listing with a QR (Thai UTF-8 and Other category)', async () => {
      const slug = `t2-${uniqueSuffix()}-paid`;
      const { data, error } = await approvedHost.client
        .from('listings')
        .insert(
          listingRow(approvedStudioId, {
            ...PAID_LISTING,
            slug,
            status: 'published',
          }),
        )
        .select('id, slug, price, status, cancellation_policy')
        .single();
      expect(error).toBeNull();
      expect(data).toMatchObject({
        slug,
        price: 1450,
        status: 'published',
        cancellation_policy: 'non_refundable',
      });
    });
  });

  describe('session constraints', () => {
    const validRange = () => futureIsoRange(2, 5, 2.5);
    let paidListingId = '';

    beforeEach(async () => {
      paidListingId = (
        await createListing(approvedHost.client, approvedStudioId, PAID_LISTING)
      ).id;
    });

    it('rejects booked_seats > capacity on insert', async () => {
      const { error } = await approvedHost.client.from('sessions').insert(
        sessionRow(paidListingId, {
          ...validRange(),
          capacity: 4,
          booked_seats: 5,
        }),
      );
      expect(error).not.toBeNull();
    });

    it('rejects ends_at <= starts_at on insert', async () => {
      const range = validRange();
      const { error } = await approvedHost.client.from('sessions').insert(
        sessionRow(paidListingId, {
          starts_at: range.ends_at,
          ends_at: range.starts_at,
          capacity: 6,
          booked_seats: 0,
        }),
      );
      expect(error).not.toBeNull();
    });

    it('accepts a valid open Session', async () => {
      const { error } = await approvedHost.client
        .from('sessions')
        .insert(
          sessionRow(paidListingId, {
            ...validRange(),
            capacity: 6,
            booked_seats: 2,
          }),
        )
        .select('id, capacity, booked_seats, status')
        .single();
      expect(error).toBeNull();
    });

    it('rejects updating booked_seats above capacity', async () => {
      const openSessionId = await createSession(
        approvedHost.client,
        paidListingId,
        { ...validRange(), capacity: 6, booked_seats: 2 },
      );
      const { error } = await adminClient
        .from('sessions')
        .update({ booked_seats: 7 })
        .eq('id', openSessionId);
      expect(error).not.toBeNull();
    });

    it('accepts a full Session on a published Listing', async () => {
      const { error } = await approvedHost.client
        .from('sessions')
        .insert(
          sessionRow(paidListingId, {
            ...futureIsoRange(3, 6, 2.5),
            capacity: 4,
            booked_seats: 4,
            status: 'full',
          }),
        )
        .select('id')
        .single();
      expect(error).toBeNull();
    });

    it('accepts a cancelled Session on a published Listing', async () => {
      const { error } = await approvedHost.client
        .from('sessions')
        .insert(
          sessionRow(paidListingId, {
            ...futureIsoRange(4, 6, 2.5),
            capacity: 6,
            booked_seats: 0,
            status: 'cancelled',
            cancel_reason: 'Host illness',
          }),
        )
        .select('id')
        .single();
      expect(error).toBeNull();
    });

    it('accepts an open Session on a paused Listing', async () => {
      const paused = await createListing(
        approvedHost.client,
        approvedStudioId,
        {
          price: 1100,
          promptpay_qr_url: null,
          status: 'paused',
        },
      );
      const { error } = await approvedHost.client
        .from('sessions')
        .insert(
          sessionRow(paused.id, {
            ...futureIsoRange(2, 8, 2),
            capacity: 8,
            booked_seats: 0,
          }),
        )
        .select('id')
        .single();
      expect(error).toBeNull();
    });
  });

  describe('visibility and service mapping', () => {
    interface World {
      unverifiedFree: { id: string; slug: string };
      pendingDraft: { id: string; slug: string };
      approvedPaused: { id: string; slug: string };
      approvedFree: { id: string; slug: string };
      approvedPaid: { id: string; slug: string };
      rejectedFree: { id: string; slug: string };
      rejectedDraft: { id: string; slug: string };
      openSessionId: string;
      fullSessionId: string;
      cancelledSessionId: string;
      pausedListingSessionId: string;
    }
    let w: World;

    beforeEach(async () => {
      const draft = { promptpay_qr_url: null, status: 'paused' };
      const [
        unverifiedFree,
        pendingDraft,
        approvedPaused,
        approvedFree,
        approvedPaid,
        rejectedFree,
        rejectedDraft,
      ] = [
        await createListing(pendingHost.client, pendingStudioId, {
          title: 'Unverified Studio Free Pottery Social',
        }),
        await createListing(pendingHost.client, pendingStudioId, {
          ...draft,
          price: 850,
        }),
        await createListing(approvedHost.client, approvedStudioId, {
          ...draft,
          price: 1100,
        }),
        await createListing(approvedHost.client, approvedStudioId, {
          title: 'Free Urban Sketching Walk',
          category: 'Culture',
        }),
        await createListing(
          approvedHost.client,
          approvedStudioId,
          PAID_LISTING,
        ),
        await createListing(rejectedHost.client, rejectedStudioId, {
          title: 'Rejected Studio Free Community Walk',
        }),
        await createListing(rejectedHost.client, rejectedStudioId, {
          ...draft,
          price: 500,
        }),
      ];
      w = {
        unverifiedFree,
        pendingDraft,
        approvedPaused,
        approvedFree,
        approvedPaid,
        rejectedFree,
        rejectedDraft,
        openSessionId: await createSession(
          approvedHost.client,
          approvedPaid.id,
          {
            ...futureIsoRange(2, 5, 2.5),
            capacity: 6,
            booked_seats: 2,
          },
        ),
        fullSessionId: await createSession(
          approvedHost.client,
          approvedPaid.id,
          {
            ...futureIsoRange(3, 6, 2.5),
            capacity: 4,
            booked_seats: 4,
            status: 'full',
          },
        ),
        cancelledSessionId: await createSession(
          approvedHost.client,
          approvedPaid.id,
          {
            ...futureIsoRange(4, 6, 2.5),
            capacity: 6,
            booked_seats: 0,
            status: 'cancelled',
            cancel_reason: 'Host illness',
          },
        ),
        pausedListingSessionId: await createSession(
          approvedHost.client,
          approvedPaused.id,
          { ...futureIsoRange(2, 8, 2), capacity: 8, booked_seats: 0 },
        ),
      };
    });

    const allListingIds = () =>
      [
        w.unverifiedFree,
        w.pendingDraft,
        w.approvedPaused,
        w.approvedFree,
        w.approvedPaid,
        w.rejectedFree,
        w.rejectedDraft,
      ].map((l) => l.id);
    const expectedPublicListingIds = () =>
      [
        w.unverifiedFree.id,
        w.rejectedFree.id,
        w.approvedFree.id,
        w.approvedPaid.id,
      ].sort();

    it('shows anon published free listings of any Studio and published paid listings of approved Studios', async () => {
      const { data, error } = await anonClient
        .from('listings')
        .select('id, slug, status')
        .in('id', allListingIds());
      expect(error).toBeNull();
      expect((data ?? []).map((row) => row.id).sort()).toEqual(
        expectedPublicListingIds(),
      );
    });

    it('shows an authenticated Guest the same public boundary as anon', async () => {
      const { data, error } = await guestUser.client
        .from('listings')
        .select('id')
        .in('id', allListingIds());
      expect(error).toBeNull();
      expect((data ?? []).map((row) => row.id).sort()).toEqual(
        expectedPublicListingIds(),
      );
    });

    it('shows anon open and full Sessions, never cancelled or paused-listing Sessions', async () => {
      const { data, error } = await anonClient
        .from('sessions')
        .select('id, status, capacity, booked_seats')
        .in('id', [
          w.openSessionId,
          w.fullSessionId,
          w.cancelledSessionId,
          w.pausedListingSessionId,
        ]);
      expect(error).toBeNull();
      expect((data ?? []).map((s) => s.id).sort()).toEqual(
        [w.openSessionId, w.fullSessionId].sort(),
      );
    });

    it('lets the Studio owner read their own paused Listing', async () => {
      const { data } = await approvedHost.client
        .from('listings')
        .select('id, status')
        .eq('id', w.approvedPaused.id)
        .single();
      expect(data?.status).toBe('paused');
    });

    it('lets the Studio owner read their own cancelled Session', async () => {
      const { data } = await approvedHost.client
        .from('sessions')
        .select('id, status')
        .eq('id', w.cancelledSessionId)
        .single();
      expect(data?.status).toBe('cancelled');
    });

    it('lets an Admin read all 7 listings, including paused, unverified and rejected', async () => {
      const { data, error } = await adminUser.client
        .from('listings')
        .select('id')
        .in('id', allListingIds());
      expect(error).toBeNull();
      expect((data ?? []).length).toBe(7);
    });

    it('leaves paused drafts out of the published listings read through listingsService', async () => {
      const { listings, error } = await fetchPublishedListings(anonClient);
      expect(error).toBeNull();
      expect(listings.find((l) => l.slug === w.approvedPaused.slug)).toBe(
        undefined,
      );
      expect(listings.find((l) => l.slug === w.pendingDraft.slug)).toBe(
        undefined,
      );
    });

    it('maps free listings of unverified and rejected Studios through listingsService', async () => {
      const { listings, error } = await fetchPublishedListings(anonClient);
      expect(error).toBeNull();
      expect(
        listings.find((l) => l.slug === w.approvedFree.slug),
      ).toBeDefined();
      const unverifiedFree = listings.find(
        (l) => l.slug === w.unverifiedFree.slug,
      );
      expect(unverifiedFree).toBeDefined();
      expect(unverifiedFree?.hostName).toBe('Pending Ari Studio');
      expect(
        listings.find((l) => l.slug === w.rejectedFree.slug),
      ).toBeDefined();
    });

    it('maps the paid Listing and its Sessions through listingsService', async () => {
      const { listings, error } = await fetchPublishedListings(anonClient);
      expect(error).toBeNull();
      const paid = listings.find((l) => l.slug === w.approvedPaid.slug);
      expect(paid).toBeDefined();
      expect(paid?.title).toBe('Rug Tufting Workshop · ทอพรมอารีย์');
      expect(paid?.category).toBe('Other');
      expect(paid?.customCategoryLabel).toBe('Tufting · ทอพรม');
      expect(paid?.hostName).toBe('สตูดิโออารีย์ · Ari Makers Lab');
      expect(paid?.cardOnly).toBe(true);
      expect(paid?.cancellationPolicyCode).toBeUndefined();
      expect(paid?.sessions?.length).toBe(2); // open + full; cancelled excluded
      expect(paid?.remainingSeats).toBe(4); // 6 - 2 on next open session
    });

    it('fetches a published paid Listing by slug', async () => {
      const { listing, error } = await fetchPublishedListingBySlug(
        w.approvedPaid.slug,
        anonClient,
      );
      expect(error).toBeNull();
      expect(listing?.id).toBe(w.approvedPaid.id);
      expect(listing?.cardOnly).toBeUndefined();
      expect(listing?.cancellationPolicyCode).toBe('non_refundable');
    });

    it('fetches a published free Listing of an unverified Studio by slug', async () => {
      const { listing, error } = await fetchPublishedListingBySlug(
        w.unverifiedFree.slug,
        anonClient,
      );
      expect(error).toBeNull();
      expect(listing?.id).toBe(w.unverifiedFree.id);
    });

    it('returns null when fetching a paused Listing by slug', async () => {
      const { listing, error } = await fetchPublishedListingBySlug(
        w.approvedPaused.slug,
        anonClient,
      );
      expect(error).toBeNull();
      expect(listing).toBeNull();
    });
  });
});
