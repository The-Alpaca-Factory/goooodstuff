import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListingWithSessions,
  deleteListing,
  fetchMyListingBySlug,
  fetchMyStudioListings,
  toggleListingStatus,
  updateListingWithSessions,
  updateSessionCapacity,
  uploadListingAsset,
} from '../../src/services/hostListingsService';

// Valid 1x1 transparent PNG
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;
const TINY_PNG_BYTES = Buffer.from(TINY_PNG_BASE64, 'base64');

function futureSessionRange(daysAhead: number, hourUtc = 7, durationHours = 2) {
  const start = new Date(
    Date.now() + daysAhead * 24 * 60 * 60 * 1000 + hourUtc * 60 * 60 * 1000,
  );
  start.setUTCMinutes(0, 0, 0);
  const end = new Date(start.getTime() + durationHours * 60 * 60 * 1000);
  return {
    startsAt: start.toISOString(),
    endsAt: end.toISOString(),
  };
}

describe('T4 (#42): Host Studio Listing & Session lifecycle with Static PromptPay QR storage', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = crypto.randomBytes(4).toString('hex');

  const uploadedCoverPaths: string[] = [];
  const uploadedQrPaths: string[] = [];

  let pendingHost: TestUserContext;
  let approvedHost: TestUserContext;
  let otherHost: TestUserContext;
  let adminUser: TestUserContext;

  let pendingStudioId = '';
  let approvedStudioId = '';

  let uploadedCoverUrl = '';
  let uploadedQrUrl = '';
  let pendingDraftListingId = '';
  let paidPublishedListingId = '';
  let paidPublishedSessionId = '';
  let paidPausedListingId = '';

  beforeAll(async () => {
    pendingHost = await registry.createUser({
      label: 't4-pending-host',
      displayName: 'Pending Host',
    });
    approvedHost = await registry.createUser({
      label: 't4-approved-host',
      displayName: 'Approved Host',
    });
    otherHost = await registry.createUser({
      label: 't4-other-host',
      displayName: 'Other Host',
    });
    adminUser = await registry.createUser({
      label: 't4-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });

    const { data: pendingStudio, error: pendingErr } = await pendingHost.client
      .from('studios')
      .insert({
        owner_id: pendingHost.id,
        name: 'Pending Ceramic Lab',
        bio: 'Awaiting Host Verification.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();
    if (pendingErr || !pendingStudio) {
      throw new Error(`Failed creating pending studio: ${pendingErr?.message}`);
    }
    pendingStudioId = pendingStudio.id;

    const { data: approvedStudio, error: approvedErr } =
      await approvedHost.client
        .from('studios')
        .insert({
          owner_id: approvedHost.id,
          name: 'สตูดิโออารีย์ · Ari Craft Collective',
          bio: 'Verified Bangkok host studio.',
          primary_neighborhood: 'Ari',
          teaching_categories: ['Craft', 'Other'],
          custom_categories: ['ปั้นเซรามิกมือ'],
        })
        .select('id')
        .single();
    if (approvedErr || !approvedStudio) {
      throw new Error(
        `Failed creating approved studio: ${approvedErr?.message}`,
      );
    }
    approvedStudioId = approvedStudio.id;

    const { error: approveErr } = await adminUser.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', approvedStudioId);
    if (approveErr) {
      throw new Error(`Failed approving studio: ${approveErr.message}`);
    }
  });

  afterAll(async () => {
    if (uploadedCoverPaths.length > 0) {
      const { error } = await adminClient.storage
        .from('listing-covers')
        .remove(uploadedCoverPaths);
      if (error) {
        console.warn(`Cleanup warning for listing-covers: ${error.message}`);
      }
    }
    if (uploadedQrPaths.length > 0) {
      const { error } = await adminClient.storage
        .from('promptpay-qrs')
        .remove(uploadedQrPaths);
      if (error) {
        console.warn(`Cleanup warning for promptpay-qrs: ${error.message}`);
      }
    }
    await registry.cleanupAll();
  });

  it('allows authenticated Host to upload cover photo & Static PromptPay QR to own folder, and blocks cross-user folder uploads & invalid MIME types', async () => {
    const coverBlob = new Blob([TINY_PNG_BYTES], { type: 'image/png' });
    const coverRes = await uploadListingAsset(
      'listing-covers',
      coverBlob,
      'studio-cover.png',
      { client: approvedHost.client },
    );
    expect(coverRes.error).toBeNull();
    expect(coverRes.url).toBeTruthy();
    expect(coverRes.path).toBeTruthy();
    expect(coverRes.path?.startsWith(`${approvedHost.id}/`)).toBe(true);
    if (coverRes.path) uploadedCoverPaths.push(coverRes.path);
    uploadedCoverUrl = coverRes.url ?? '';

    // Upload PromptPay QR from canvas data URL (verifies data: -> Blob conversion)
    const qrRes = await uploadListingAsset(
      'promptpay-qrs',
      TINY_PNG_DATA_URL,
      'promptpay-qr.png',
      { client: approvedHost.client },
    );
    expect(qrRes.error).toBeNull();
    expect(qrRes.url).toBeTruthy();
    expect(qrRes.path).toBeTruthy();
    expect(qrRes.path?.startsWith(`${approvedHost.id}/`)).toBe(true);
    if (qrRes.path) uploadedQrPaths.push(qrRes.path);
    uploadedQrUrl = qrRes.url ?? '';

    // Cross-user folder upload MUST be blocked by Storage RLS in both buckets
    const { error: crossCoverErr } = await approvedHost.client.storage
      .from('listing-covers')
      .upload(`${otherHost.id}/hijack-${runSuffix}.png`, coverBlob, {
        contentType: 'image/png',
      });
    expect(crossCoverErr).not.toBeNull();

    const { error: crossQrErr } = await approvedHost.client.storage
      .from('promptpay-qrs')
      .upload(`${otherHost.id}/hijack-qr-${runSuffix}.png`, coverBlob, {
        contentType: 'image/png',
      });
    expect(crossQrErr).not.toBeNull();

    // Non-image MIME type MUST be rejected by bucket MIME validation
    const txtBlob = new Blob(['not an image'], { type: 'text/plain' });
    const { error: invalidMimeErr } = await approvedHost.client.storage
      .from('listing-covers')
      .upload(`${approvedHost.id}/bad-${runSuffix}.txt`, txtBlob, {
        contentType: 'text/plain',
      });
    expect(invalidMimeErr).not.toBeNull();
  });

  it('allows unverified Host to publish free (฿0) listing and create paid paused draft + sessions, while blocking paid publishing', async () => {
    const sessionTime = futureSessionRange(3, 7, 2);

    // Unverified Host CANNOT publish a paid listing directly
    const publishAttempt = await createListingWithSessions(
      {
        slug: `t4-${runSuffix}-pending-pub`,
        title: 'Unverified Paid Publish Attempt',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4',
        price: 850,
        durationHours: 2,
        maxGroupSize: 6,
        cancellationPolicy: 'free_24h',
        images: [{ url: uploadedCoverUrl, alt: 'Cover' }],
        about: {
          intro: 'Draft intro',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: { qrImageUrl: uploadedQrUrl },
        status: 'published',
        sessions: [{ ...sessionTime, capacity: 6 }],
      },
      { client: pendingHost.client },
    );
    expect(publishAttempt.listing).toBeNull();
    expect(publishAttempt.error).toMatch(/Host Verification/i);

    // Unverified Host CAN publish a free (฿0) listing without Host Verification or QR
    const freeUnverifiedRes = await createListingWithSessions(
      {
        slug: `t4-${runSuffix}-unverified-free`,
        title: 'Unverified Studio Free Open Jam',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4',
        price: 0,
        durationHours: 2,
        maxGroupSize: 8,
        cancellationPolicy: 'free_24h',
        images: [{ url: uploadedCoverUrl, alt: 'Cover' }],
        about: {
          intro: 'Free community craft jam.',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: null,
        status: 'published',
        sessions: [{ ...sessionTime, capacity: 8 }],
      },
      { client: pendingHost.client },
    );
    expect(freeUnverifiedRes.error).toBeNull();
    expect(freeUnverifiedRes.listing).not.toBeNull();
    expect(freeUnverifiedRes.listing?.status).toBe('published');
    expect(freeUnverifiedRes.listing?.price).toBe(0);

    // Unverified Host CAN create a paid paused draft + session
    const draftRes = await createListingWithSessions(
      {
        slug: `t4-${runSuffix}-pending-draft`,
        title: 'Pending Studio Draft Pottery',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4',
        price: 850,
        durationHours: 2,
        maxGroupSize: 8,
        cancellationPolicy: 'free_24h',
        images: [{ url: uploadedCoverUrl, alt: 'Cover' }],
        about: {
          intro: 'Draft intro',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        status: 'paused',
        sessions: [{ ...sessionTime, capacity: 8 }],
      },
      { client: pendingHost.client },
    );
    expect(draftRes.error).toBeNull();
    expect(draftRes.listing).not.toBeNull();
    expect(draftRes.listing?.status).toBe('paused');
    expect(draftRes.listing?.sessions?.length).toBe(1);
    pendingDraftListingId = draftRes.listing?.id ?? '';

    // Fetching own studio listings returns unverified studio + drafts
    const myStudioRes = await fetchMyStudioListings({
      client: pendingHost.client,
    });
    expect(myStudioRes.error).toBeNull();
    expect(myStudioRes.studio?.id).toBe(pendingStudioId);
    expect(myStudioRes.studio?.verification_status).toBe('unverified');
    expect(
      myStudioRes.listings.some((l) => l.id === pendingDraftListingId),
    ).toBe(true);

    // Unverified Host CANNOT toggle paid draft to published
    const toggleRes = await toggleListingStatus(
      pendingDraftListingId,
      'published',
      { client: pendingHost.client },
    );
    expect(toggleRes.listing).toBeNull();
    expect(toggleRes.error).toMatch(/Host Verification/i);
  });

  it('allows approved Host to publish free (฿0) listing without QR, blocks paid listing without QR, and publishes paid listing with Storage QR & non_refundable policy', async () => {
    const sessionTime1 = futureSessionRange(4, 3, 2);
    const sessionTime2 = futureSessionRange(5, 7, 2);

    // 1. Approved Host CAN create & publish a free (฿0) listing WITHOUT a PromptPay QR
    //    (also verifies Thai UTF-8 custom category & neighborhood!)
    const freeRes = await createListingWithSessions(
      {
        slug: `t4-${runSuffix}-free-thai`,
        title: 'เดินถ่ายรูปและปั้นดิน · Free Ari Sketch Walk',
        category: 'Other',
        customCategoryLabel: 'ปั้นเซรามิกมือ',
        neighborhood: 'อารีย์ (Ari)',
        meetingPoint: 'BTS Ari Exit 3',
        price: 0,
        youthAllowed: true,
        durationHours: 2,
        maxGroupSize: 10,
        cancellationPolicy: 'free_24h',
        images: [{ url: uploadedCoverUrl, alt: 'Ari walk cover' }],
        about: {
          intro: 'Community free session in Bangkok.',
          steps: [],
          included: ['Sketch paper'],
          goodToKnow: [],
        },
        promptPayQr: null,
        status: 'published',
        sessions: [{ ...sessionTime1, capacity: 10 }],
      },
      { client: approvedHost.client },
    );
    expect(freeRes.error).toBeNull();
    expect(freeRes.listing).not.toBeNull();
    expect(freeRes.listing?.price).toBe(0);
    expect(freeRes.listing?.status).toBe('published');
    expect(freeRes.listing?.customCategoryLabel).toBe('ปั้นเซรามิกมือ');
    expect(freeRes.listing?.neighborhood).toBe('อารีย์ (Ari)');
    expect(freeRes.listing?.cancellationPolicyCode).toBe('free_24h');
    expect(freeRes.listing?.promptPayQr).toBeUndefined();

    // 2. Approved Host CANNOT publish a paid (฿950) listing WITHOUT a QR
    const paidNoQrPublish = await createListingWithSessions(
      {
        slug: `t4-${runSuffix}-paid-no-qr`,
        title: 'Paid Tufting Without QR',
        category: 'Craft',
        neighborhood: 'Thonglor',
        meetingPoint: 'Thonglor Soi 10',
        price: 950,
        durationHours: 2,
        maxGroupSize: 8,
        cancellationPolicy: 'non_refundable',
        images: [{ url: uploadedCoverUrl, alt: 'Cover' }],
        about: {
          intro: 'Tufting intro',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: null,
        status: 'published',
        sessions: [{ ...sessionTime1, capacity: 8 }],
      },
      { client: approvedHost.client },
    );
    expect(paidNoQrPublish.listing).toBeNull();
    expect(paidNoQrPublish.error).toMatch(/Static PromptPay QR/i);

    // 3. Approved Host CAN save a paid (฿950) listing as paused draft without a QR
    const paidDraftRes = await createListingWithSessions(
      {
        slug: `t4-${runSuffix}-paid-draft`,
        title: 'Paid Draft Without QR',
        category: 'Craft',
        neighborhood: 'Thonglor',
        meetingPoint: 'Thonglor Soi 10',
        price: 950,
        durationHours: 2,
        maxGroupSize: 6,
        cancellationPolicy: 'non_refundable',
        images: [{ url: uploadedCoverUrl, alt: 'Cover' }],
        about: {
          intro: 'Draft intro',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: null,
        status: 'paused',
        sessions: [{ ...sessionTime1, capacity: 6 }],
      },
      { client: approvedHost.client },
    );
    expect(paidDraftRes.error).toBeNull();
    expect(paidDraftRes.listing?.status).toBe('paused');
    paidPausedListingId = paidDraftRes.listing?.id ?? '';

    // Trying to publish the paid draft without QR is blocked
    const publishDraftWithoutQr = await toggleListingStatus(
      paidPausedListingId,
      'published',
      { client: approvedHost.client },
    );
    expect(publishDraftWithoutQr.listing).toBeNull();
    expect(publishDraftWithoutQr.error).toMatch(/Static PromptPay QR/i);

    // 4. Approved Host CAN publish a paid (฿950) listing WITH Storage PromptPay QR and 'non_refundable' policy
    const paidPubRes = await createListingWithSessions(
      {
        slug: `t4-${runSuffix}-paid-with-qr`,
        title: 'Bangkok Stoneware Wheel Lab',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4 North',
        price: 950,
        youthAllowed: true,
        durationHours: 2,
        maxGroupSize: 8,
        cancellationPolicy: 'non_refundable',
        images: [{ url: uploadedCoverUrl, alt: 'Stoneware cover' }],
        about: {
          intro: 'Hands-on wheel throwing.',
          steps: [
            { title: 'Centering', description: 'Learn to center stoneware.' },
          ],
          included: ['Clay & firing'],
          goodToKnow: ['Wear comfy sleeves'],
        },
        promptPayQr: {
          qrImageUrl: uploadedQrUrl,
          accountName: 'Ari Craft Collective',
          promptPayId: '081-234-5678',
        },
        status: 'published',
        sessions: [
          { ...sessionTime1, capacity: 8 },
          { ...sessionTime2, capacity: 8 },
        ],
      },
      { client: approvedHost.client },
    );
    expect(paidPubRes.error).toBeNull();
    expect(paidPubRes.listing).not.toBeNull();
    expect(paidPubRes.listing?.status).toBe('published');
    expect(paidPubRes.listing?.price).toBe(950);
    expect(paidPubRes.listing?.cancellationPolicyCode).toBe('non_refundable');
    expect(paidPubRes.listing?.promptPayQr?.qrImageUrl).toBe(uploadedQrUrl);
    expect(paidPubRes.listing?.sessions?.length).toBe(2);

    paidPublishedListingId = paidPubRes.listing?.id ?? '';
    paidPublishedSessionId = paidPubRes.listing?.sessions?.[0]?.id ?? '';

    // Cross-host isolation: otherHost cannot read approvedHost's paused listing or edit their published listing
    const { data: crossPaused } = await otherHost.client
      .from('listings')
      .select('id')
      .eq('id', paidPausedListingId);
    expect(crossPaused).toEqual([]);

    const crossToggle = await toggleListingStatus(
      paidPublishedListingId,
      'paused',
      { client: otherHost.client },
    );
    expect(crossToggle.listing).toBeNull();
    expect(crossToggle.error).toBeTruthy();

    // Cleanly fetch own listing by slug
    const fetchedBySlug = await fetchMyListingBySlug(
      `t4-${runSuffix}-paid-with-qr`,
      { client: approvedHost.client },
    );
    expect(fetchedBySlug.error).toBeNull();
    expect(fetchedBySlug.listing?.id).toBe(paidPublishedListingId);
  });

  it('rejects lowering Session capacity below booked_seats and prevents deleting booked Sessions', async () => {
    expect(paidPublishedSessionId).toBeTruthy();

    // Simulate 3 booked seats on the session via adminClient
    const { error: seedBookedErr } = await adminClient
      .from('sessions')
      .update({ booked_seats: 3 })
      .eq('id', paidPublishedSessionId);
    expect(seedBookedErr).toBeNull();

    // 1. A Host's direct UPDATE changes no row (#221), and the CHECK constraint still rejects capacity < booked_seats
    const { data: directRows, error: directHostErr } = await approvedHost.client
      .from('sessions')
      .update({ capacity: 2 })
      .eq('id', paidPublishedSessionId)
      .select('id');
    expect(directHostErr).toBeNull();
    expect(directRows).toEqual([]);

    const { error: directCheckErr } = await adminClient
      .from('sessions')
      .update({ capacity: 2 })
      .eq('id', paidPublishedSessionId);
    expect(directCheckErr).not.toBeNull();

    // 2. Locked RPC updateSessionCapacity(capacity = 2) MUST be rejected cleanly
    const rpcTooLow = await updateSessionCapacity(paidPublishedSessionId, 2, {
      client: approvedHost.client,
    });
    expect(rpcTooLow.session).toBeNull();
    expect(rpcTooLow.error).toMatch(/booked/i);

    // 3. updateListingWithSessions trying to lower capacity below 3 MUST be rejected cleanly
    const { data: currentSessions } = await approvedHost.client
      .from('sessions')
      .select('*')
      .eq('listing_id', paidPublishedListingId)
      .order('starts_at', { ascending: true });
    expect(currentSessions?.length).toBe(2);

    const firstSess = currentSessions![0];
    const secondSess = currentSessions![1];

    const lowerCapRes = await updateListingWithSessions(
      paidPublishedListingId,
      {
        title: 'Bangkok Stoneware Wheel Lab',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4 North',
        price: 950,
        youthAllowed: true,
        durationHours: 2,
        maxGroupSize: 2,
        cancellationPolicy: 'non_refundable',
        images: [{ url: uploadedCoverUrl, alt: 'Stoneware cover' }],
        about: {
          intro: 'Hands-on wheel throwing.',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: { qrImageUrl: uploadedQrUrl },
        status: 'published',
        sessions: [
          {
            id: firstSess.id,
            startsAt: firstSess.starts_at,
            endsAt: firstSess.ends_at,
            capacity: 2,
          },
          {
            id: secondSess.id,
            startsAt: secondSess.starts_at,
            endsAt: secondSess.ends_at,
            capacity: 2,
          },
        ],
      },
      { client: approvedHost.client },
    );
    expect(lowerCapRes.listing).toBeNull();
    expect(lowerCapRes.error).toMatch(/already booked/i);

    // 4. Trying to delete the booked session via updateListingWithSessions MUST be rejected cleanly
    const removeBookedRes = await updateListingWithSessions(
      paidPublishedListingId,
      {
        title: 'Bangkok Stoneware Wheel Lab',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4 North',
        price: 950,
        youthAllowed: true,
        durationHours: 2,
        maxGroupSize: 6,
        cancellationPolicy: 'non_refundable',
        images: [{ url: uploadedCoverUrl, alt: 'Stoneware cover' }],
        about: {
          intro: 'Hands-on wheel throwing.',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: { qrImageUrl: uploadedQrUrl },
        status: 'published',
        sessions: [
          {
            id: secondSess.id,
            startsAt: secondSess.starts_at,
            endsAt: secondSess.ends_at,
            capacity: 6,
          },
        ],
      },
      { client: approvedHost.client },
    );
    expect(removeBookedRes.listing).toBeNull();
    expect(removeBookedRes.error).toMatch(/Cannot remove/i);

    // 5. Direct DELETE on a booked session by Host MUST be rejected by Postgres trigger
    const { error: directDeleteErr } = await approvedHost.client
      .from('sessions')
      .delete()
      .eq('id', paidPublishedSessionId);
    expect(directDeleteErr).not.toBeNull();

    // 6. Updating capacity to 5 (>= 3 booked_seats) + deleting the unbooked second session SUCCEEDS
    const validUpdateRes = await updateListingWithSessions(
      paidPublishedListingId,
      {
        title: 'Bangkok Stoneware Wheel Lab (Updated)',
        category: 'Craft',
        neighborhood: 'Ari',
        meetingPoint: 'Soi Ari 4 North',
        price: 950,
        youthAllowed: true,
        durationHours: 2,
        maxGroupSize: 5,
        cancellationPolicy: 'non_refundable',
        images: [{ url: uploadedCoverUrl, alt: 'Stoneware cover' }],
        about: {
          intro: 'Updated intro.',
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: { qrImageUrl: uploadedQrUrl },
        status: 'published',
        sessions: [
          {
            id: firstSess.id,
            startsAt: firstSess.starts_at,
            endsAt: firstSess.ends_at,
            capacity: 5,
          },
        ],
      },
      { client: approvedHost.client },
    );
    expect(validUpdateRes.error).toBeNull();
    expect(validUpdateRes.listing?.title).toBe(
      'Bangkok Stoneware Wheel Lab (Updated)',
    );
    expect(validUpdateRes.listing?.sessions?.length).toBe(1);
    expect(validUpdateRes.listing?.sessions?.[0]?.capacity).toBe(5);
    expect(validUpdateRes.listing?.sessions?.[0]?.bookedSeats).toBe(3);

    // 7. Host can cleanly delete an unbooked paused draft listing
    const delDraftRes = await deleteListing(paidPausedListingId, {
      client: approvedHost.client,
    });
    expect(delDraftRes.error).toBeNull();
  });
});
