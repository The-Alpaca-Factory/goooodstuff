import { afterAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import {
  createListing,
  createSession,
  createStudio,
  futureIsoRange,
  futureSessionRange,
  uniqueSuffix,
} from './helpers/fixtures';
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
import { createFreeBooking } from '../../src/services/bookingsService';

// Valid 1x1 transparent PNG
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const TINY_PNG_DATA_URL = `data:image/png;base64,${TINY_PNG_BASE64}`;
const TINY_PNG_BYTES = Buffer.from(TINY_PNG_BASE64, 'base64');

describe('T4 (#42): Host Studio Listing & Session lifecycle with Static PromptPay QR storage', () => {
  const adminClient = createAdminClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = uniqueSuffix();

  const uploadedCoverPaths: string[] = [];
  const uploadedQrPaths: string[] = [];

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
        .from('promptpay-qrs-private')
        .remove(uploadedQrPaths);
      if (error) {
        console.warn(`Cleanup warning for promptpay-qrs: ${error.message}`);
      }
    }
    await registry.cleanupAll();
  });

  function newAdmin() {
    return registry.createUser({
      label: 't4-admin',
      displayName: 'Platform Admin',
      isAdmin: true,
    });
  }

  function newOtherHost() {
    return registry.createUser({
      label: 't4-other-host',
      displayName: 'Other Host',
    });
  }

  async function uploadAssets(host: TestUserContext) {
    const cover = await uploadListingAsset(
      host.id,
      'listing-covers',
      new Blob([TINY_PNG_BYTES], { type: 'image/png' }),
      'studio-cover.png',
      { client: host.client },
    );
    const qr = await uploadListingAsset(
      host.id,
      'promptpay-qrs-private',
      TINY_PNG_DATA_URL,
      'promptpay-qr.png',
      { client: host.client },
    );
    if (cover.error || !cover.url || !cover.path) {
      throw new Error(`Setup cover upload failed: ${cover.error}`);
    }
    if (qr.error || !qr.url || !qr.path) {
      throw new Error(`Setup QR upload failed: ${qr.error}`);
    }
    uploadedCoverPaths.push(cover.path);
    uploadedQrPaths.push(qr.path);
    return { coverUrl: cover.url, qrUrl: qr.url };
  }

  // A Host whose Studio is still unverified.
  async function setupPending() {
    const pendingHost = await registry.createUser({
      label: 't4-pending-host',
      displayName: 'Pending Host',
    });
    const pendingStudioId = await createStudio(pendingHost, {
      overrides: {
        name: 'Pending Ceramic Lab',
        bio: 'Awaiting Host Verification.',
      },
    });
    const assets = await uploadAssets(pendingHost);
    return { pendingHost, pendingStudioId, ...assets };
  }

  // A Host whose Studio an Admin has approved.
  async function setupApproved() {
    const approvedHost = await registry.createUser({
      label: 't4-approved-host',
      displayName: 'Approved Host',
    });
    const adminUser = await newAdmin();
    const approvedStudioId = await createStudio(approvedHost, {
      approvedBy: adminUser,
      overrides: {
        name: 'สตูดิโออารีย์ · Ari Craft Collective',
        bio: 'Verified Bangkok host studio.',
        teaching_categories: ['Craft', 'Other'],
        custom_categories: ['ปั้นเซรามิกมือ'],
      },
    });
    const assets = await uploadAssets(approvedHost);
    return { approvedHost, approvedStudioId, ...assets };
  }

  describe('uploads', () => {
    it('allows an authenticated Host to upload a cover photo & Static PromptPay QR to their own folder', async () => {
      const approvedHost = await registry.createUser({
        label: 't4-approved-host',
        displayName: 'Approved Host',
      });
      const coverBlob = new Blob([TINY_PNG_BYTES], { type: 'image/png' });
      const coverRes = await uploadListingAsset(
        approvedHost.id,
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

      // Upload PromptPay QR from canvas data URL (verifies data: -> Blob conversion)
      const qrRes = await uploadListingAsset(
        approvedHost.id,
        'promptpay-qrs-private',
        TINY_PNG_DATA_URL,
        'promptpay-qr.png',
        { client: approvedHost.client },
      );
      expect(qrRes.error).toBeNull();
      expect(qrRes.url).toBeTruthy();
      expect(qrRes.path).toBeTruthy();
      expect(qrRes.path?.startsWith(`${approvedHost.id}/`)).toBe(true);
      if (qrRes.path) uploadedQrPaths.push(qrRes.path);
    });

    it('blocks cross-user folder uploads in both buckets', async () => {
      const approvedHost = await registry.createUser({
        label: 't4-approved-host',
        displayName: 'Approved Host',
      });
      const otherHost = await newOtherHost();
      const coverBlob = new Blob([TINY_PNG_BYTES], { type: 'image/png' });

      // Cross-user folder upload MUST be blocked by Storage RLS in both buckets
      const { error: crossCoverErr } = await approvedHost.client.storage
        .from('listing-covers')
        .upload(`${otherHost.id}/hijack-${runSuffix}.png`, coverBlob, {
          contentType: 'image/png',
        });
      expect(crossCoverErr).not.toBeNull();

      const { error: crossQrErr } = await approvedHost.client.storage
        .from('promptpay-qrs-private')
        .upload(`${otherHost.id}/hijack-qr-${runSuffix}.png`, coverBlob, {
          contentType: 'image/png',
        });
      expect(crossQrErr).not.toBeNull();
    });

    it('rejects a non-image MIME type', async () => {
      const approvedHost = await registry.createUser({
        label: 't4-approved-host',
        displayName: 'Approved Host',
      });

      // Non-image MIME type MUST be rejected by bucket MIME validation
      const txtBlob = new Blob(['not an image'], { type: 'text/plain' });
      const { error: invalidMimeErr } = await approvedHost.client.storage
        .from('listing-covers')
        .upload(`${approvedHost.id}/bad-${runSuffix}.txt`, txtBlob, {
          contentType: 'text/plain',
        });
      expect(invalidMimeErr).not.toBeNull();
    });
  });

  describe('unverified Host', () => {
    it('cannot publish a paid listing directly', async () => {
      const { pendingHost, coverUrl, qrUrl } = await setupPending();
      const sessionTime = futureSessionRange(3, 7, 2);

      const publishAttempt = await createListingWithSessions(
        {
          ownerId: pendingHost.id,
          slug: `t4-${runSuffix}-pending-pub`,
          title: 'Unverified Paid Publish Attempt',
          category: 'Craft',
          neighborhood: 'Ari',
          meetingPoint: 'Soi Ari 4',
          price: 850,
          durationHours: 2,
          maxGroupSize: 6,
          cancellationPolicy: 'free_24h',
          images: [{ url: coverUrl, alt: 'Cover' }],
          about: {
            intro: 'Draft intro',
            steps: [],
            included: [],
            goodToKnow: [],
          },
          promptPayQr: { qrImageUrl: qrUrl },
          status: 'published',
          sessions: [{ ...sessionTime, capacity: 6 }],
        },
        { client: pendingHost.client },
      );
      expect(publishAttempt.listing).toBeNull();
      expect(publishAttempt.error).toMatch(/Host Verification/i);
    });

    it('can publish a free (฿0) listing without Host Verification or QR', async () => {
      const { pendingHost, coverUrl } = await setupPending();
      const sessionTime = futureSessionRange(3, 7, 2);

      const freeUnverifiedRes = await createListingWithSessions(
        {
          ownerId: pendingHost.id,
          slug: `t4-${runSuffix}-unverified-free`,
          title: 'Unverified Studio Free Open Jam',
          category: 'Craft',
          neighborhood: 'Ari',
          meetingPoint: 'Soi Ari 4',
          price: 0,
          durationHours: 2,
          maxGroupSize: 8,
          cancellationPolicy: 'free_24h',
          images: [{ url: coverUrl, alt: 'Cover' }],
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
    });

    it('can create a paid paused draft with a session, and sees it in their own studio listings', async () => {
      const { pendingHost, pendingStudioId, coverUrl } = await setupPending();
      const sessionTime = futureSessionRange(3, 7, 2);

      const draftRes = await createListingWithSessions(
        {
          ownerId: pendingHost.id,
          slug: `t4-${runSuffix}-pending-draft`,
          title: 'Pending Studio Draft Pottery',
          category: 'Craft',
          neighborhood: 'Ari',
          meetingPoint: 'Soi Ari 4',
          price: 850,
          durationHours: 2,
          maxGroupSize: 8,
          cancellationPolicy: 'free_24h',
          images: [{ url: coverUrl, alt: 'Cover' }],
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
      const pendingDraftListingId = draftRes.listing?.id ?? '';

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
    });

    it('cannot toggle a paid draft to published', async () => {
      const { pendingHost, pendingStudioId } = await setupPending();
      const draft = await createListing(pendingHost.client, pendingStudioId, {
        status: 'paused',
        price: 850,
      });

      const toggleRes = await toggleListingStatus(draft.id, 'published', {
        client: pendingHost.client,
      });
      expect(toggleRes.listing).toBeNull();
      expect(toggleRes.error).toMatch(/Host Verification/i);
    });
  });

  describe('approved Host', () => {
    it('can create & publish a free (฿0) listing without a PromptPay QR, keeping Thai UTF-8 text', async () => {
      const { approvedHost, coverUrl } = await setupApproved();
      const sessionTime1 = futureSessionRange(4, 3, 2);

      const freeRes = await createListingWithSessions(
        {
          ownerId: approvedHost.id,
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
          images: [{ url: coverUrl, alt: 'Ari walk cover' }],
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
    });

    it('keeps a Full Session Full after Save Changes and still refuses a Booking', async () => {
      const { approvedHost, coverUrl } = await setupApproved();
      const { startsAt, endsAt } = futureSessionRange(5, 3, 2);
      const input = {
        slug: `t4-${runSuffix}-full-stays-full`,
        title: 'Full Session Jam',
        category: 'Craft' as const,
        neighborhood: 'Ari',
        meetingPoint: 'BTS Ari Exit 3',
        price: 0,
        durationHours: 2,
        maxGroupSize: 8,
        cancellationPolicy: 'free_24h' as const,
        images: [{ url: coverUrl, alt: 'Cover' }],
        about: { intro: 'Jam.', steps: [], included: [], goodToKnow: [] },
        status: 'published' as const,
      };
      const created = await createListingWithSessions(
        {
          ownerId: approvedHost.id,
          ...input,
          sessions: [{ startsAt, endsAt, capacity: 8 }],
        },
        { client: approvedHost.client },
      );
      expect(created.error).toBeNull();
      const listingId = created.listing?.id ?? '';
      const sessionId = created.listing?.sessions?.[0]?.id ?? '';

      const { error: markError } = await approvedHost.client.rpc(
        'host_set_session_full',
        { p_session_id: sessionId, p_marked_full: true },
      );
      expect(markError).toBeNull();

      // The Listing form resends the Session as Open
      const saved = await updateListingWithSessions(
        listingId,
        {
          ownerId: approvedHost.id,
          ...input,
          title: 'Full Session Jam (edited)',
          sessions: [{ startsAt, endsAt, capacity: 8 }],
        },
        { client: approvedHost.client },
      );
      expect(saved.error).toBeNull();
      expect(saved.listing?.sessions).toMatchObject([
        { id: sessionId, status: 'full' },
      ]);

      const guest = await registry.createUser({
        label: 't4-full-guest',
        displayName: 'Guest',
      });
      const refused = await createFreeBooking(
        {
          sessionId,
          adults: 1,
          youths: 0,
          guestName: 'Full Session Guest',
          guestContact: '081-555-0100',
        },
        guest.client,
        null,
      );
      expect(refused.booking).toBeNull();
      expect(refused.error).toMatch(/sold out or no longer open/);
    });

    it('cannot publish a paid (฿950) listing without a QR', async () => {
      const { approvedHost, coverUrl } = await setupApproved();
      const sessionTime1 = futureSessionRange(4, 3, 2);

      const paidNoQrPublish = await createListingWithSessions(
        {
          ownerId: approvedHost.id,
          slug: `t4-${runSuffix}-paid-no-qr`,
          title: 'Paid Tufting Without QR',
          category: 'Craft',
          neighborhood: 'Thonglor',
          meetingPoint: 'Thonglor Soi 10',
          price: 950,
          durationHours: 2,
          maxGroupSize: 8,
          cancellationPolicy: 'non_refundable',
          images: [{ url: coverUrl, alt: 'Cover' }],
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
    });

    it('can save a paid (฿950) listing as a paused draft without a QR', async () => {
      const { approvedHost, coverUrl } = await setupApproved();
      const sessionTime1 = futureSessionRange(4, 3, 2);

      const paidDraftRes = await createListingWithSessions(
        {
          ownerId: approvedHost.id,
          slug: `t4-${runSuffix}-paid-draft`,
          title: 'Paid Draft Without QR',
          category: 'Craft',
          neighborhood: 'Thonglor',
          meetingPoint: 'Thonglor Soi 10',
          price: 950,
          durationHours: 2,
          maxGroupSize: 6,
          cancellationPolicy: 'non_refundable',
          images: [{ url: coverUrl, alt: 'Cover' }],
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
    });

    it('cannot publish a paid draft without a QR', async () => {
      const { approvedHost, approvedStudioId } = await setupApproved();
      const paused = await createListing(
        approvedHost.client,
        approvedStudioId,
        {
          status: 'paused',
          price: 950,
          cancellation_policy: 'non_refundable',
          promptpay_qr_url: null,
        },
      );

      const publishDraftWithoutQr = await toggleListingStatus(
        paused.id,
        'published',
        { client: approvedHost.client },
      );
      expect(publishDraftWithoutQr.listing).toBeNull();
      expect(publishDraftWithoutQr.error).toMatch(/Static PromptPay QR/i);
    });

    it("can publish a paid (฿950) listing with a Storage QR and 'non_refundable' policy", async () => {
      const { approvedHost, coverUrl, qrUrl } = await setupApproved();
      const sessionTime1 = futureSessionRange(4, 3, 2);
      const sessionTime2 = futureSessionRange(5, 7, 2);

      const paidPubRes = await createListingWithSessions(
        {
          ownerId: approvedHost.id,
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
          images: [{ url: coverUrl, alt: 'Stoneware cover' }],
          about: {
            intro: 'Hands-on wheel throwing.',
            steps: [
              {
                title: 'Centering',
                description: 'Learn to center stoneware.',
              },
            ],
            included: ['Clay & firing'],
            goodToKnow: ['Wear comfy sleeves'],
          },
          promptPayQr: {
            qrImageUrl: qrUrl,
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
      expect(paidPubRes.listing?.promptPayQr?.qrImageUrl).toBe(qrUrl);
      expect(paidPubRes.listing?.sessions?.length).toBe(2);
    });

    describe('cross-host isolation', () => {
      it("keeps another Host from reading the approved Host's paused listing", async () => {
        const { approvedHost, approvedStudioId } = await setupApproved();
        const otherHost = await newOtherHost();
        const paused = await createListing(
          approvedHost.client,
          approvedStudioId,
          {
            status: 'paused',
            price: 950,
            cancellation_policy: 'non_refundable',
          },
        );

        const { data: crossPaused } = await otherHost.client
          .from('listings')
          .select('id')
          .eq('id', paused.id);
        expect(crossPaused).toEqual([]);
      });

      it("keeps another Host from editing the approved Host's published listing", async () => {
        const { approvedHost, approvedStudioId, qrUrl } = await setupApproved();
        const otherHost = await newOtherHost();
        const published = await createListing(
          approvedHost.client,
          approvedStudioId,
          {
            price: 950,
            cancellation_policy: 'non_refundable',
            promptpay_qr_url: qrUrl,
          },
        );

        const crossToggle = await toggleListingStatus(published.id, 'paused', {
          client: otherHost.client,
        });
        expect(crossToggle.listing).toBeNull();
        expect(crossToggle.error).toBeTruthy();
      });
    });

    it('can fetch their own listing by slug', async () => {
      const { approvedHost, approvedStudioId, qrUrl } = await setupApproved();
      const published = await createListing(
        approvedHost.client,
        approvedStudioId,
        {
          price: 950,
          cancellation_policy: 'non_refundable',
          promptpay_qr_url: qrUrl,
        },
      );

      const fetchedBySlug = await fetchMyListingBySlug(published.slug, {
        client: approvedHost.client,
      });
      expect(fetchedBySlug.error).toBeNull();
      expect(fetchedBySlug.listing?.id).toBe(published.id);
    });
  });

  describe('booked Sessions', () => {
    const BASE_LISTING = {
      title: 'Bangkok Stoneware Wheel Lab',
      category: 'Craft',
      neighborhood: 'Ari',
      meetingPoint: 'Soi Ari 4 North',
      price: 950,
      youthAllowed: true,
      durationHours: 2,
      cancellationPolicy: 'non_refundable',
      status: 'published',
    } as const;

    // A published paid listing with 2 sessions, 3 seats booked on the first one.
    async function setupBooked() {
      const world = await setupApproved();
      const { approvedHost, approvedStudioId, coverUrl, qrUrl } = world;
      const listing = await createListing(
        approvedHost.client,
        approvedStudioId,
        {
          price: 950,
          youth_allowed: true,
          cancellation_policy: 'non_refundable',
          meeting_point: 'Soi Ari 4 North',
          max_group_size: 8,
          promptpay_qr_url: qrUrl,
        },
      );
      const firstSessionId = await createSession(
        approvedHost.client,
        listing.id,
        { ...futureIsoRange(4, 3, 2), capacity: 8 },
      );
      await createSession(approvedHost.client, listing.id, {
        ...futureIsoRange(5, 7, 2),
        capacity: 8,
      });

      // Simulate 3 booked seats on the session via adminClient
      const { error: seedBookedErr } = await adminClient
        .from('sessions')
        .update({ booked_seats: 3 })
        .eq('id', firstSessionId);
      expect(seedBookedErr).toBeNull();

      const { data: currentSessions } = await approvedHost.client
        .from('sessions')
        .select('*')
        .eq('listing_id', listing.id)
        .order('starts_at', { ascending: true });
      expect(currentSessions?.length).toBe(2);

      return {
        approvedHost,
        approvedStudioId,
        coverUrl,
        qrUrl,
        listingId: listing.id,
        bookedSessionId: firstSessionId,
        firstSess: currentSessions![0],
        secondSess: currentSessions![1],
      };
    }

    function listingUpdate(
      coverUrl: string,
      qrUrl: string,
      overrides: {
        title?: string;
        maxGroupSize: number;
        intro: string;
        sessions: {
          id: string;
          startsAt: string;
          endsAt: string;
          capacity: number;
        }[];
        loadedSessions?: { id: string; startsAt: string }[];
      },
    ) {
      return {
        ...BASE_LISTING,
        title: overrides.title ?? BASE_LISTING.title,
        maxGroupSize: overrides.maxGroupSize,
        images: [{ url: coverUrl, alt: 'Stoneware cover' }],
        about: {
          intro: overrides.intro,
          steps: [],
          included: [],
          goodToKnow: [],
        },
        promptPayQr: { qrImageUrl: qrUrl },
        sessions: overrides.sessions,
        loadedSessions: overrides.loadedSessions,
      };
    }

    it("rejects a Host's direct UPDATE of capacity below booked_seats (no row changes; CHECK constraint still rejects)", async () => {
      const { approvedHost, bookedSessionId } = await setupBooked();

      // A Host's direct UPDATE changes no row (#221), and the CHECK constraint still rejects capacity < booked_seats
      const { data: directRows, error: directHostErr } =
        await approvedHost.client
          .from('sessions')
          .update({ capacity: 2 })
          .eq('id', bookedSessionId)
          .select('id');
      expect(directHostErr).toBeNull();
      expect(directRows).toEqual([]);

      const { error: directCheckErr } = await adminClient
        .from('sessions')
        .update({ capacity: 2 })
        .eq('id', bookedSessionId);
      expect(directCheckErr).not.toBeNull();
    });

    it('rejects the locked RPC updateSessionCapacity below booked_seats', async () => {
      const { approvedHost, bookedSessionId } = await setupBooked();

      const rpcTooLow = await updateSessionCapacity(bookedSessionId, 2, {
        client: approvedHost.client,
      });
      expect(rpcTooLow.session).toBeNull();
      expect(rpcTooLow.error).toMatch(/booked/i);
    });

    it('rejects updateListingWithSessions lowering capacity below booked_seats', async () => {
      const {
        approvedHost,
        listingId,
        coverUrl,
        qrUrl,
        firstSess,
        secondSess,
      } = await setupBooked();

      const lowerCapRes = await updateListingWithSessions(
        listingId,
        {
          ownerId: approvedHost.id,
          ...listingUpdate(coverUrl, qrUrl, {
            maxGroupSize: 2,
            intro: 'Hands-on wheel throwing.',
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
          }),
        },
        { client: approvedHost.client },
      );
      expect(lowerCapRes.listing).toBeNull();
      expect(lowerCapRes.error).toMatch(/already booked/i);
    });

    it('rejects deleting a booked session via updateListingWithSessions', async () => {
      const {
        approvedHost,
        listingId,
        coverUrl,
        qrUrl,
        firstSess,
        secondSess,
      } = await setupBooked();

      const removeBookedRes = await updateListingWithSessions(
        listingId,
        {
          ownerId: approvedHost.id,
          ...listingUpdate(coverUrl, qrUrl, {
            maxGroupSize: 6,
            intro: 'Hands-on wheel throwing.',
            loadedSessions: [firstSess, secondSess].map((row) => ({
              id: row.id,
              startsAt: row.starts_at,
            })),
            sessions: [
              {
                id: secondSess.id,
                startsAt: secondSess.starts_at,
                endsAt: secondSess.ends_at,
                capacity: 6,
              },
            ],
          }),
        },
        { client: approvedHost.client },
      );
      expect(removeBookedRes.listing).toBeNull();
      expect(removeBookedRes.error).toMatch(/Cannot remove/i);
    });

    it('rejects a direct DELETE of a booked session by the Host', async () => {
      const { approvedHost, bookedSessionId } = await setupBooked();

      // Postgres trigger MUST reject it
      const { error: directDeleteErr } = await approvedHost.client
        .from('sessions')
        .delete()
        .eq('id', bookedSessionId);
      expect(directDeleteErr).not.toBeNull();
    });

    it('accepts raising capacity to 5 (>= 3 booked_seats) and deleting the unbooked second session', async () => {
      const {
        approvedHost,
        listingId,
        coverUrl,
        qrUrl,
        firstSess,
        secondSess,
      } = await setupBooked();

      const validUpdateRes = await updateListingWithSessions(
        listingId,
        {
          ownerId: approvedHost.id,
          ...listingUpdate(coverUrl, qrUrl, {
            title: 'Bangkok Stoneware Wheel Lab (Updated)',
            maxGroupSize: 5,
            intro: 'Updated intro.',
            loadedSessions: [firstSess, secondSess].map((row) => ({
              id: row.id,
              startsAt: row.starts_at,
            })),
            sessions: [
              {
                id: firstSess.id,
                startsAt: firstSess.starts_at,
                endsAt: firstSess.ends_at,
                capacity: 5,
              },
            ],
          }),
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
    });

    it('lets the Host cleanly delete an unbooked paused draft listing', async () => {
      const { approvedHost, approvedStudioId } = await setupApproved();
      const paused = await createListing(
        approvedHost.client,
        approvedStudioId,
        {
          status: 'paused',
          price: 950,
          cancellation_policy: 'non_refundable',
          promptpay_qr_url: null,
        },
      );

      const delDraftRes = await deleteListing(paused.id, {
        client: approvedHost.client,
      });
      expect(delDraftRes.error).toBeNull();
    });
  });
});
