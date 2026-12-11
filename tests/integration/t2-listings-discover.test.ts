import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  fetchPublishedListingBySlug,
  fetchPublishedListings,
} from '../../src/services/listingsService';

function futureIsoRange(
  daysAhead: number,
  startHourUtc = 7,
  durationHours = 2,
) {
  const start = new Date(
    Date.now() +
      daysAhead * 24 * 60 * 60 * 1000 +
      startHourUtc * 60 * 60 * 1000,
  );
  const end = new Date(start.getTime() + durationHours * 60 * 60 * 1000);
  return {
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
  };
}

describe('T2 (#40): Public Listings, Sessions, Publishing Gate & RLS Visibility', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = crypto.randomBytes(4).toString('hex');

  let pendingHost: TestUserContext;
  let approvedHost: TestUserContext;
  let rejectedHost: TestUserContext;
  let guestUser: TestUserContext;
  let adminUser: TestUserContext;

  let pendingStudioId = '';
  let approvedStudioId = '';
  let rejectedStudioId = '';

  let pendingDraftListingId = '';
  let unverifiedFreeListingId = '';
  let approvedPausedListingId = '';
  let approvedFreeListingId = '';
  let approvedPaidListingId = '';
  let rejectedFreeListingId = '';
  let rejectedDraftListingId = '';

  let openSessionId = '';
  let fullSessionId = '';
  let cancelledSessionId = '';
  let pausedListingSessionId = '';

  const slugPrefix = `t2-${runSuffix}`;
  const freeSlug = `${slugPrefix}-free-sketch`;
  const unverifiedFreeSlug = `${slugPrefix}-unverified-free`;
  const rejectedFreeSlug = `${slugPrefix}-rejected-free`;
  const paidSlug = `${slugPrefix}-paid-tufting`;
  const pausedSlug = `${slugPrefix}-approved-paused`;
  const pendingDraftSlug = `${slugPrefix}-pending-draft`;
  const rejectedDraftSlug = `${slugPrefix}-rejected-draft`;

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

    // Create 3 studios via their respective hosts (all start as 'unverified')
    const { data: pendingStudio, error: pendingErr } = await pendingHost.client
      .from('studios')
      .insert({
        owner_id: pendingHost.id,
        name: 'Pending Ari Studio',
        bio: 'Awaiting verification.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();
    if (pendingErr || !pendingStudio) {
      throw new Error(`Setup pending studio failed: ${pendingErr?.message}`);
    }
    pendingStudioId = pendingStudio.id;

    const { data: approvedStudio, error: approvedErr } =
      await approvedHost.client
        .from('studios')
        .insert({
          owner_id: approvedHost.id,
          name: 'สตูดิโออารีย์ · Ari Makers Lab',
          bio: 'Verified Bangkok studio running small-group craft & sketching sessions.',
          primary_neighborhood: 'Ari',
          teaching_categories: ['Craft', 'Other'],
          custom_categories: ['Tufting'],
        })
        .select('id')
        .single();
    if (approvedErr || !approvedStudio) {
      throw new Error(`Setup approved studio failed: ${approvedErr?.message}`);
    }
    approvedStudioId = approvedStudio.id;

    const { data: rejectedStudio, error: rejectedErr } =
      await rejectedHost.client
        .from('studios')
        .insert({
          owner_id: rejectedHost.id,
          name: 'Rejected Studio',
          bio: 'Needs more info.',
          primary_neighborhood: 'Thonglor',
          teaching_categories: ['Social'],
        })
        .select('id')
        .single();
    if (rejectedErr || !rejectedStudio) {
      throw new Error(`Setup rejected studio failed: ${rejectedErr?.message}`);
    }
    rejectedStudioId = rejectedStudio.id;

    // Admin approves approvedStudio and rejects rejectedStudio
    const { error: approveOpErr } = await adminUser.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', approvedStudioId);
    if (approveOpErr) {
      throw new Error(`Approve studio failed: ${approveOpErr.message}`);
    }

    const { error: rejectOpErr } = await adminUser.client
      .from('studios')
      .update({
        verification_status: 'rejected',
        rejection_note: 'Incomplete neighborhood details',
      })
      .eq('id', rejectedStudioId);
    if (rejectOpErr) {
      throw new Error(`Reject studio failed: ${rejectOpErr.message}`);
    }
  });

  afterAll(async () => {
    await registry.cleanupAll();
  });

  it('blocks unverified/rejected studios from publishing paid listings, while allowing published free (price = 0) listings and paused drafts', async () => {
    // Unverified studio CANNOT insert a paid listing directly as published
    const { error: pendingPublishErr } = await pendingHost.client
      .from('listings')
      .insert({
        studio_id: pendingStudioId,
        slug: `${slugPrefix}-pending-pub`,
        title: 'Unverified Paid Pottery Class',
        category: 'Craft',
        neighborhood: 'Ari',
        price: 850,
        promptpay_qr_url: 'https://example.com/qr.png',
        status: 'published',
      });
    expect(pendingPublishErr).not.toBeNull();

    // Unverified studio CAN publish a free (price = 0) listing without Host Verification
    const { data: unverifiedFree, error: unverifiedFreeErr } =
      await pendingHost.client
        .from('listings')
        .insert({
          studio_id: pendingStudioId,
          slug: unverifiedFreeSlug,
          title: 'Unverified Studio Free Pottery Social',
          category: 'Craft',
          neighborhood: 'Ari',
          price: 0,
          status: 'published',
        })
        .select('id, status, price')
        .single();
    expect(unverifiedFreeErr).toBeNull();
    expect(unverifiedFree).toMatchObject({ status: 'published', price: 0 });
    unverifiedFreeListingId = unverifiedFree!.id;

    // Unverified studio CAN save a paid paused draft
    const { data: pendingDraft, error: draftErr } = await pendingHost.client
      .from('listings')
      .insert({
        studio_id: pendingStudioId,
        slug: pendingDraftSlug,
        title: 'Pending Studio Draft Listing',
        category: 'Craft',
        neighborhood: 'Ari',
        price: 850,
        status: 'paused',
      })
      .select('id, status')
      .single();
    expect(draftErr).toBeNull();
    expect(pendingDraft?.status).toBe('paused');
    pendingDraftListingId = pendingDraft!.id;

    // Unverified studio CANNOT promote paid paused draft to published
    const { error: promoteErr } = await pendingHost.client
      .from('listings')
      .update({
        status: 'published',
        promptpay_qr_url: 'https://example.com/qr.png',
      })
      .eq('id', pendingDraftListingId);
    expect(promoteErr).not.toBeNull();

    // Rejected studio CANNOT publish a paid listing, CAN publish a free listing, and CAN save a paused draft
    const { error: rejectedPubErr } = await rejectedHost.client
      .from('listings')
      .insert({
        studio_id: rejectedStudioId,
        slug: `${slugPrefix}-rejected-pub`,
        title: 'Rejected Studio Paid Attempt',
        category: 'Social',
        neighborhood: 'Thonglor',
        price: 500,
        promptpay_qr_url: 'https://example.com/qr.png',
        status: 'published',
      });
    expect(rejectedPubErr).not.toBeNull();

    const { data: rejectedFree, error: rejectedFreeErr } =
      await rejectedHost.client
        .from('listings')
        .insert({
          studio_id: rejectedStudioId,
          slug: rejectedFreeSlug,
          title: 'Rejected Studio Free Community Walk',
          category: 'Social',
          neighborhood: 'Thonglor',
          price: 0,
          status: 'published',
        })
        .select('id, status, price')
        .single();
    expect(rejectedFreeErr).toBeNull();
    expect(rejectedFree).toMatchObject({ status: 'published', price: 0 });
    rejectedFreeListingId = rejectedFree!.id;

    const { data: rejectedDraft, error: rejectedDraftErr } =
      await rejectedHost.client
        .from('listings')
        .insert({
          studio_id: rejectedStudioId,
          slug: rejectedDraftSlug,
          title: 'Rejected Studio Paused Draft',
          category: 'Social',
          neighborhood: 'Thonglor',
          price: 500,
          status: 'paused',
        })
        .select('id, status')
        .single();
    expect(rejectedDraftErr).toBeNull();
    expect(rejectedDraft?.status).toBe('paused');
    rejectedDraftListingId = rejectedDraft!.id;
  });

  it('enforces Static PromptPay QR gate on paid listings while allowing free listings to publish without QR', async () => {
    // Approved studio CANNOT publish a paid listing (price > 0) without promptpay_qr_url
    const { error: paidNoQrErr } = await approvedHost.client
      .from('listings')
      .insert({
        studio_id: approvedStudioId,
        slug: `${slugPrefix}-paid-no-qr`,
        title: 'Paid Without QR',
        category: 'Craft',
        neighborhood: 'Ari',
        price: 950,
        promptpay_qr_url: null,
        status: 'published',
      });
    expect(paidNoQrErr).not.toBeNull();

    // Whitespace-only promptpay_qr_url is also rejected
    const { error: paidBlankQrErr } = await approvedHost.client
      .from('listings')
      .insert({
        studio_id: approvedStudioId,
        slug: `${slugPrefix}-paid-blank-qr`,
        title: 'Paid Blank QR',
        category: 'Craft',
        neighborhood: 'Ari',
        price: 950,
        promptpay_qr_url: '   ',
        status: 'published',
      });
    expect(paidBlankQrErr).not.toBeNull();

    // Approved studio CAN save a paid listing as paused without QR
    const { data: pausedListing, error: pausedErr } = await approvedHost.client
      .from('listings')
      .insert({
        studio_id: approvedStudioId,
        slug: pausedSlug,
        title: 'Approved Studio Paused Draft',
        category: 'Craft',
        neighborhood: 'Ari',
        price: 1100,
        status: 'paused',
      })
      .select('id, status')
      .single();
    expect(pausedErr).toBeNull();
    expect(pausedListing?.status).toBe('paused');
    approvedPausedListingId = pausedListing!.id;

    // Approved studio CAN publish a FREE listing (price = 0) without promptpay_qr_url
    const { data: freeListing, error: freeErr } = await approvedHost.client
      .from('listings')
      .insert({
        studio_id: approvedStudioId,
        slug: freeSlug,
        title: 'Free Urban Sketching Walk',
        tagline: 'Bring a sketchbook to Ari',
        category: 'Culture',
        neighborhood: 'Ari',
        meeting_point: 'Ari BTS Exit 3',
        price: 0,
        promptpay_qr_url: null,
        cancellation_policy: 'free_24h',
        status: 'published',
      })
      .select('id, slug, price, status')
      .single();
    expect(freeErr).toBeNull();
    expect(freeListing).toMatchObject({
      slug: freeSlug,
      price: 0,
      status: 'published',
    });
    approvedFreeListingId = freeListing!.id;

    // Approved studio CAN publish a PAID listing WITH promptpay_qr_url (including Thai UTF-8 & Other custom category)
    const { data: paidListing, error: paidErr } = await approvedHost.client
      .from('listings')
      .insert({
        studio_id: approvedStudioId,
        slug: paidSlug,
        title: 'Rug Tufting Workshop · ทอพรมอารีย์',
        tagline: 'Design and tuft a mini rug in Bangkok',
        category: 'Other',
        custom_category_label: 'Tufting · ทอพรม',
        neighborhood: 'Ari',
        meeting_point: 'Soi Ari 4, Bangkok',
        price: 1450,
        youth_allowed: true,
        youth_price: 750,
        duration_hours: 2.5,
        max_group_size: 6,
        cancellation_policy: 'non_refundable',
        promptpay_qr_url:
          'https://storage.example.com/promptpay/ari-makers.png',
        promptpay_account_name: 'Ari Makers Lab',
        promptpay_id: '081-234-5678',
        rating_avg: 4.95,
        review_count: 18,
        status: 'published',
      })
      .select('id, slug, price, status, cancellation_policy')
      .single();
    expect(paidErr).toBeNull();
    expect(paidListing).toMatchObject({
      slug: paidSlug,
      price: 1450,
      status: 'published',
      cancellation_policy: 'non_refundable',
    });
    approvedPaidListingId = paidListing!.id;
  });

  it('enforces session booked_seats <= capacity and ends_at > starts_at DB constraints', async () => {
    const validRange = futureIsoRange(2, 5, 2.5);

    // booked_seats > capacity rejected on insert
    const { error: overbookedInsertErr } = await approvedHost.client
      .from('sessions')
      .insert({
        listing_id: approvedPaidListingId,
        starts_at: validRange.starts_at,
        ends_at: validRange.ends_at,
        capacity: 4,
        booked_seats: 5,
        status: 'open',
      });
    expect(overbookedInsertErr).not.toBeNull();

    // ends_at <= starts_at rejected on insert
    const { error: invertedTimeErr } = await approvedHost.client
      .from('sessions')
      .insert({
        listing_id: approvedPaidListingId,
        starts_at: validRange.ends_at,
        ends_at: validRange.starts_at,
        capacity: 6,
        booked_seats: 0,
        status: 'open',
      });
    expect(invertedTimeErr).not.toBeNull();

    // Valid open session (6 capacity, 2 booked -> 4 remaining)
    const { data: openSess, error: openErr } = await approvedHost.client
      .from('sessions')
      .insert({
        listing_id: approvedPaidListingId,
        starts_at: validRange.starts_at,
        ends_at: validRange.ends_at,
        capacity: 6,
        booked_seats: 2,
        status: 'open',
      })
      .select('id, capacity, booked_seats, status')
      .single();
    expect(openErr).toBeNull();
    openSessionId = openSess!.id;

    // Updating booked_seats above capacity is rejected; hosts cannot update sessions directly (#221)
    const { error: overbookUpdateErr } = await adminClient
      .from('sessions')
      .update({ booked_seats: 7 })
      .eq('id', openSessionId);
    expect(overbookUpdateErr).not.toBeNull();

    // Create a full session and a cancelled session on the same published listing
    const fullRange = futureIsoRange(3, 6, 2.5);
    const { data: fullSess, error: fullErr } = await approvedHost.client
      .from('sessions')
      .insert({
        listing_id: approvedPaidListingId,
        starts_at: fullRange.starts_at,
        ends_at: fullRange.ends_at,
        capacity: 4,
        booked_seats: 4,
        status: 'full',
      })
      .select('id')
      .single();
    expect(fullErr).toBeNull();
    fullSessionId = fullSess!.id;

    const cancelledRange = futureIsoRange(4, 6, 2.5);
    const { data: cancelSess, error: cancelErr } = await approvedHost.client
      .from('sessions')
      .insert({
        listing_id: approvedPaidListingId,
        starts_at: cancelledRange.starts_at,
        ends_at: cancelledRange.ends_at,
        capacity: 6,
        booked_seats: 0,
        status: 'cancelled',
        cancel_reason: 'Host illness',
      })
      .select('id')
      .single();
    expect(cancelErr).toBeNull();
    cancelledSessionId = cancelSess!.id;

    // Also attach an open session to the approved studio's PAUSED listing (must remain hidden from anon/guest)
    const pausedRange = futureIsoRange(2, 8, 2);
    const { data: pausedSess, error: pausedSessErr } = await approvedHost.client
      .from('sessions')
      .insert({
        listing_id: approvedPausedListingId,
        starts_at: pausedRange.starts_at,
        ends_at: pausedRange.ends_at,
        capacity: 8,
        booked_seats: 0,
        status: 'open',
      })
      .select('id')
      .single();
    expect(pausedSessErr).toBeNull();
    pausedListingSessionId = pausedSess!.id;
  });

  it('restricts anon and Guest reads to published free listings or published listings of approved studios and their non-cancelled sessions', async () => {
    const allTestListingIds = [
      unverifiedFreeListingId,
      pendingDraftListingId,
      approvedPausedListingId,
      approvedFreeListingId,
      approvedPaidListingId,
      rejectedFreeListingId,
      rejectedDraftListingId,
    ];
    const expectedPublicListingIds = [
      unverifiedFreeListingId,
      rejectedFreeListingId,
      approvedFreeListingId,
      approvedPaidListingId,
    ].sort();

    // Anon sees published free listings (any studio status) and published paid listings (approved studios)
    const { data: anonListings, error: anonErr } = await anonClient
      .from('listings')
      .select('id, slug, status')
      .in('id', allTestListingIds);
    expect(anonErr).toBeNull();
    const anonIds = (anonListings ?? []).map((row) => row.id).sort();
    expect(anonIds).toEqual(expectedPublicListingIds);

    // Other authenticated Guest sees the exact same public boundary
    const { data: guestListings, error: guestErr } = await guestUser.client
      .from('listings')
      .select('id')
      .in('id', allTestListingIds);
    expect(guestErr).toBeNull();
    const guestIds = (guestListings ?? []).map((row) => row.id).sort();
    expect(guestIds).toEqual(expectedPublicListingIds);

    // Anon sees open + full sessions of published listing, NEVER cancelled or paused-listing sessions
    const allTestSessionIds = [
      openSessionId,
      fullSessionId,
      cancelledSessionId,
      pausedListingSessionId,
    ];
    const { data: anonSessions, error: anonSessErr } = await anonClient
      .from('sessions')
      .select('id, status, capacity, booked_seats')
      .in('id', allTestSessionIds);
    expect(anonSessErr).toBeNull();
    const anonSessionIds = (anonSessions ?? []).map((s) => s.id).sort();
    expect(anonSessionIds).toEqual([openSessionId, fullSessionId].sort());

    // Studio owner CAN still read their own paused listing and cancelled session
    const { data: ownerPaused } = await approvedHost.client
      .from('listings')
      .select('id, status')
      .eq('id', approvedPausedListingId)
      .single();
    expect(ownerPaused?.status).toBe('paused');

    const { data: ownerCancelled } = await approvedHost.client
      .from('sessions')
      .select('id, status')
      .eq('id', cancelledSessionId)
      .single();
    expect(ownerCancelled?.status).toBe('cancelled');

    // Admin CAN read all 7 listings (including paused, unverified, rejected)
    const { data: adminListings, error: adminErr } = await adminUser.client
      .from('listings')
      .select('id')
      .in('id', allTestListingIds);
    expect(adminErr).toBeNull();
    expect((adminListings ?? []).length).toBe(7);
  });

  it('maps live Postgres published listings and sessions accurately through listingsService using anon client', async () => {
    const { listings, error } = await fetchPublishedListings(anonClient);
    expect(error).toBeNull();

    const paid = listings.find((l) => l.slug === paidSlug);
    const free = listings.find((l) => l.slug === freeSlug);
    const unverifiedFree = listings.find((l) => l.slug === unverifiedFreeSlug);
    const rejectedFree = listings.find((l) => l.slug === rejectedFreeSlug);
    const paused = listings.find((l) => l.slug === pausedSlug);
    const pending = listings.find((l) => l.slug === pendingDraftSlug);

    expect(paused).toBeUndefined();
    expect(pending).toBeUndefined();
    expect(free).toBeDefined();
    expect(unverifiedFree).toBeDefined();
    expect(unverifiedFree?.hostName).toBe('Pending Ari Studio');
    expect(rejectedFree).toBeDefined();
    expect(paid).toBeDefined();

    expect(paid?.title).toBe('Rug Tufting Workshop · ทอพรมอารีย์');
    expect(paid?.category).toBe('Other');
    expect(paid?.customCategoryLabel).toBe('Tufting · ทอพรม');
    expect(paid?.hostName).toBe('สตูดิโออารีย์ · Ari Makers Lab');
    expect(paid?.cardOnly).toBe(true);
    expect(paid?.cancellationPolicyCode).toBeUndefined();
    expect(paid?.sessions?.length).toBe(2); // open + full; cancelled excluded
    expect(paid?.remainingSeats).toBe(4); // 6 - 2 on next open session

    // Direct slug fetch works for published (including unverified studio free listing) and returns null for paused
    const { listing: bySlug, error: bySlugErr } =
      await fetchPublishedListingBySlug(paidSlug, anonClient);
    expect(bySlugErr).toBeNull();
    expect(bySlug?.id).toBe(approvedPaidListingId);
    expect(bySlug?.cardOnly).toBeUndefined();
    expect(bySlug?.cancellationPolicyCode).toBe('non_refundable');

    const { listing: freeBySlug, error: freeBySlugErr } =
      await fetchPublishedListingBySlug(unverifiedFreeSlug, anonClient);
    expect(freeBySlugErr).toBeNull();
    expect(freeBySlug?.id).toBe(unverifiedFreeListingId);

    const { listing: hiddenBySlug, error: hiddenErr } =
      await fetchPublishedListingBySlug(pausedSlug, anonClient);
    expect(hiddenErr).toBeNull();
    expect(hiddenBySlug).toBeNull();
  });
});
