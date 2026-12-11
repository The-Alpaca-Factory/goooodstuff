import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createAdminClient,
  createAnonClient,
  TestUserRegistry,
  type TestUserContext,
} from './helpers/supabaseTestClients';
import { fetchPublishedListingBySlug } from '../../src/services/listingsService';
import {
  fetchListingReviews,
  fetchListingReviewsBySlug,
  getReviewEligibility,
  submitListingReview,
} from '../../src/services/reviewsService';

function isoRangeOffset(
  daysOffset: number,
  durationHours = 2,
): { starts_at: string; ends_at: string } {
  const start = new Date(Date.now() + daysOffset * 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + durationHours * 60 * 60 * 1000);
  return {
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
  };
}

describe('T9 (#47): Verified-attendee Reviews & live Listing ratings', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);
  const runSuffix = crypto.randomBytes(4).toString('hex');

  let hostUser: TestUserContext;
  let adminUser: TestUserContext;
  let neverBookedUser: TestUserContext;
  let pendingGuest: TestUserContext;
  let rejectedGuest: TestUserContext;
  let cancelledGuest: TestUserContext;
  let futureConfirmedGuest: TestUserContext;
  let checkedInGuest: TestUserContext;
  let pastConfirmedGuest: TestUserContext;

  let studioId = '';
  let listingId = '';
  const listingSlug = `t9-${runSuffix}-ari-ceramics`;
  let futureSessionId = '';
  let pastSessionId = '';

  let checkedInBookingId = '';
  let pastConfirmedBookingId = '';
  let checkedInReviewId = '';
  let pastConfirmedReviewId = '';

  const createdBookingIds: string[] = [];

  beforeAll(async () => {
    [
      hostUser,
      adminUser,
      neverBookedUser,
      pendingGuest,
      rejectedGuest,
      cancelledGuest,
      futureConfirmedGuest,
      checkedInGuest,
      pastConfirmedGuest,
    ] = await Promise.all([
      registry.createUser({
        label: 't9-host',
        displayName: 'Ari Clay Studio Host',
      }),
      registry.createUser({
        label: 't9-admin',
        displayName: 'T9 Platform Admin',
        isAdmin: true,
      }),
      registry.createUser({
        label: 't9-never-booked',
        displayName: 'Never Booked User',
      }),
      registry.createUser({
        label: 't9-pending',
        displayName: 'Pending Slip Guest',
      }),
      registry.createUser({
        label: 't9-rejected',
        displayName: 'Rejected Slip Guest',
      }),
      registry.createUser({
        label: 't9-cancelled',
        displayName: 'Cancelled Guest',
      }),
      registry.createUser({
        label: 't9-future',
        displayName: 'Future Confirmed Guest',
      }),
      registry.createUser({
        label: 't9-checked-in',
        displayName: 'Pim Checked-In',
      }),
      registry.createUser({
        label: 't9-past',
        displayName: 'Nont Past Attendee',
      }),
    ]);

    // 1. Create & approve Host Studio
    const { data: studio, error: studioErr } = await hostUser.client
      .from('studios')
      .insert({
        owner_id: hostUser.id,
        name: 'Ari Handbuilt Clay Collective',
        bio: 'Small-group stoneware & glaze sessions in Ari.',
        primary_neighborhood: 'Ari',
        teaching_categories: ['Craft'],
      })
      .select('id')
      .single();

    if (studioErr || !studio) {
      throw new Error(`Setup studio failed: ${studioErr?.message}`);
    }
    studioId = studio.id;

    const { error: approveErr } = await adminUser.client
      .from('studios')
      .update({ verification_status: 'approved' })
      .eq('id', studioId);

    if (approveErr) {
      throw new Error(`Approve studio failed: ${approveErr.message}`);
    }

    // 2. Publish a free Listing (starts with rating_avg = 0, review_count = 0)
    const { data: listing, error: listingErr } = await hostUser.client
      .from('listings')
      .insert({
        studio_id: studioId,
        slug: listingSlug,
        title: 'Ari Handbuilt Matcha Bowl',
        tagline: 'Shape and carve your own ceramic matcha bowl in 2 hours.',
        category: 'Craft',
        neighborhood: 'Ari',
        meeting_point: 'Ari Soi 4 North',
        price: 0,
        duration_hours: 2,
        max_group_size: 10,
        cancellation_policy: 'free_24h',
        status: 'published',
      })
      .select('id')
      .single();

    if (listingErr || !listing) {
      throw new Error(`Setup listing failed: ${listingErr?.message}`);
    }
    listingId = listing.id;

    // 3. Create one future Session and one past Session
    const futureRange = isoRangeOffset(3, 2);
    const pastRange = isoRangeOffset(-2, 2);

    const { data: sessions, error: sessionsErr } = await hostUser.client
      .from('sessions')
      .insert([
        {
          listing_id: listingId,
          starts_at: futureRange.starts_at,
          ends_at: futureRange.ends_at,
          capacity: 10,
          status: 'open',
        },
        {
          listing_id: listingId,
          starts_at: pastRange.starts_at,
          ends_at: pastRange.ends_at,
          capacity: 10,
          status: 'open',
        },
      ])
      .select('id, starts_at');

    if (sessionsErr || !sessions || sessions.length !== 2) {
      throw new Error(`Setup sessions failed: ${sessionsErr?.message}`);
    }

    const futureRow = sessions.find(
      (s) => new Date(s.starts_at).getTime() > Date.now(),
    );
    const pastRow = sessions.find(
      (s) => new Date(s.starts_at).getTime() <= Date.now(),
    );
    if (!futureRow || !pastRow) {
      throw new Error('Could not resolve future and past sessions');
    }
    futureSessionId = futureRow.id;
    pastSessionId = pastRow.id;

    // 4. Real checkout for futureConfirmedGuest and checkedInGuest on futureSession
    const { data: futureBooking, error: futureBookErr } =
      await futureConfirmedGuest.client.rpc('create_free_booking', {
        p_session_id: futureSessionId,
        p_adults: 1,
        p_youths: 0,
        p_guest_name: 'Future Confirmed Guest',
        p_guest_contact: '@future_guest',
        p_guest_note: null,
      });

    if (futureBookErr || !futureBooking) {
      throw new Error(`Future booking failed: ${futureBookErr?.message}`);
    }
    createdBookingIds.push((futureBooking as { id: string }).id);

    const { data: checkedInBooking, error: checkedInBookErr } =
      await checkedInGuest.client.rpc('create_free_booking', {
        p_session_id: futureSessionId,
        p_adults: 1,
        p_youths: 0,
        p_guest_name: 'Pim Checked-In',
        p_guest_contact: '@pim_guest',
        p_guest_note: null,
      });

    if (checkedInBookErr || !checkedInBooking) {
      throw new Error(
        `Checked-in booking failed: ${checkedInBookErr?.message}`,
      );
    }
    checkedInBookingId = (checkedInBooking as { id: string }).id;
    createdBookingIds.push(checkedInBookingId);

    // Host checks in checkedInGuest via real host_check_in_booking RPC
    const { error: checkInErr } = await hostUser.client.rpc(
      'host_check_in_booking',
      { p_booking_id: checkedInBookingId },
    );
    if (checkInErr) {
      throw new Error(`Host check-in failed: ${checkInErr.message}`);
    }

    // 5. Seed ineligible status bookings (pending_verification, rejected, cancelled)
    //    and past confirmed booking via adminClient
    const makeCode = (tag: string) =>
      `GS-${tag}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const { data: seededBookings, error: seedErr } = await adminClient
      .from('bookings')
      .insert([
        {
          ticket_code: makeCode('P'),
          session_id: futureSessionId,
          listing_id: listingId,
          studio_id: studioId,
          guest_user_id: pendingGuest.id,
          guest_name: 'Pending Slip Guest',
          guest_contact: '@pending',
          adults: 1,
          youths: 0,
          unit_price_snapshot: 0,
          youth_price_snapshot: 0,
          subtotal: 0,
          total: 0,
          cancellation_policy_snapshot: 'free_24h',
          payment_method: 'promptpay',
          status: 'pending_verification',
        },
        {
          ticket_code: makeCode('R'),
          session_id: futureSessionId,
          listing_id: listingId,
          studio_id: studioId,
          guest_user_id: rejectedGuest.id,
          guest_name: 'Rejected Slip Guest',
          guest_contact: '@rejected',
          adults: 1,
          youths: 0,
          unit_price_snapshot: 0,
          youth_price_snapshot: 0,
          subtotal: 0,
          total: 0,
          cancellation_policy_snapshot: 'free_24h',
          payment_method: 'promptpay',
          rejection_reason: 'Slip unclear',
          status: 'rejected',
        },
        {
          ticket_code: makeCode('C'),
          session_id: futureSessionId,
          listing_id: listingId,
          studio_id: studioId,
          guest_user_id: cancelledGuest.id,
          guest_name: 'Cancelled Guest',
          guest_contact: '@cancelled',
          adults: 1,
          youths: 0,
          unit_price_snapshot: 0,
          youth_price_snapshot: 0,
          subtotal: 0,
          total: 0,
          cancellation_policy_snapshot: 'free_24h',
          payment_method: 'free',
          status: 'cancelled',
          cancelled_at: new Date().toISOString(),
        },
        {
          ticket_code: makeCode('E'),
          session_id: pastSessionId,
          listing_id: listingId,
          studio_id: studioId,
          guest_user_id: pastConfirmedGuest.id,
          guest_name: 'Nont Past Attendee',
          guest_contact: '@nont_past',
          adults: 1,
          youths: 0,
          unit_price_snapshot: 0,
          youth_price_snapshot: 0,
          subtotal: 0,
          total: 0,
          cancellation_policy_snapshot: 'free_24h',
          payment_method: 'free',
          status: 'confirmed',
        },
      ])
      .select('id, guest_user_id');

    if (seedErr || !seededBookings) {
      throw new Error(`Seed bookings failed: ${seedErr?.message}`);
    }
    for (const row of seededBookings) {
      createdBookingIds.push(row.id);
      if (row.guest_user_id === pastConfirmedGuest.id) {
        pastConfirmedBookingId = row.id;
      }
    }
  });

  afterAll(async () => {
    if (listingId) {
      await adminClient.from('reviews').delete().eq('listing_id', listingId);
    }
    if (createdBookingIds.length > 0) {
      await adminClient.from('bookings').delete().in('id', createdBookingIds);
    }
    if (listingId) {
      await adminClient.from('sessions').delete().eq('listing_id', listingId);
      await adminClient.from('listings').delete().eq('id', listingId);
    }
    if (studioId) {
      await adminClient.from('studios').delete().eq('id', studioId);
    }
    await registry.cleanupAll();
  });

  it('rejects unauthenticated users from submitting reviews', async () => {
    const eligRes = await getReviewEligibility(listingId, anonClient);
    expect(eligRes.error).toBeNull();
    expect(eligRes.eligibility.canSubmit).toBe(false);
    expect(eligRes.eligibility.reason).toBe('not_signed_in');

    const { review, error } = await submitListingReview(
      listingId,
      5,
      'Should not work',
      anonClient,
    );
    expect(review).toBeNull();
    expect(error).toBeTruthy();
  });

  it('rejects non-booked, pending_verification, rejected, cancelled, and future un-checked-in users', async () => {
    const ineligibleUsers: Array<{ label: string; user: TestUserContext }> = [
      { label: 'never booked', user: neverBookedUser },
      { label: 'pending_verification', user: pendingGuest },
      { label: 'rejected', user: rejectedGuest },
      { label: 'cancelled', user: cancelledGuest },
      { label: 'future confirmed not checked in', user: futureConfirmedGuest },
    ];

    for (const { label, user } of ineligibleUsers) {
      const elig = await getReviewEligibility(listingId, user.client);
      expect(elig.error, `eligibility error for ${label}`).toBeNull();
      expect(elig.eligibility.canSubmit, `canSubmit for ${label}`).toBe(false);
      expect(elig.eligibility.hasReviewed, `hasReviewed for ${label}`).toBe(
        false,
      );

      const res = await submitListingReview(
        listingId,
        5,
        `Attempt by ${label}`,
        user.client,
      );
      expect(res.review, `review should be null for ${label}`).toBeNull();
      expect(res.error, `error expected for ${label}`).toMatch(
        /verified guests|checked in|completed/i,
      );
    }

    // Listing rating should still be 0 / 0
    const { data: listingRow } = await adminClient
      .from('listings')
      .select('rating_avg, review_count')
      .eq('id', listingId)
      .single();
    expect(Number(listingRow?.rating_avg)).toBe(0);
    expect(listingRow?.review_count).toBe(0);
  });

  it('blocks direct client INSERT into public.reviews via RLS (even for eligible guests and anon)', async () => {
    const { error: guestInsertErr } = await checkedInGuest.client
      .from('reviews')
      .insert({
        listing_id: listingId,
        booking_id: checkedInBookingId,
        user_id: checkedInGuest.id,
        reviewer_name: 'Bypass Attempt',
        rating: 5,
        comment: 'Direct insert bypass',
      });
    expect(guestInsertErr).toBeTruthy();

    const { error: anonInsertErr } = await anonClient.from('reviews').insert({
      listing_id: listingId,
      booking_id: checkedInBookingId,
      user_id: checkedInGuest.id,
      reviewer_name: 'Anon Bypass',
      rating: 5,
      comment: 'Anon direct insert',
    });
    expect(anonInsertErr).toBeTruthy();
  });

  it('rejects out-of-range ratings at the RPC layer', async () => {
    const { error: zeroErr } = await checkedInGuest.client.rpc(
      'submit_listing_review',
      {
        p_listing_id: listingId,
        p_rating: 0,
        p_comment: 'Too low',
      },
    );
    expect(zeroErr).toBeTruthy();

    const { error: sixErr } = await checkedInGuest.client.rpc(
      'submit_listing_review',
      {
        p_listing_id: listingId,
        p_rating: 6,
        p_comment: 'Too high',
      },
    );
    expect(sixErr).toBeTruthy();
  });

  it('allows a checked_in Guest to submit a 5-star UTF-8 review, updates rating_avg to 5.00 & review_count = 1, and blocks duplicate reviews', async () => {
    const beforeElig = await getReviewEligibility(
      listingId,
      checkedInGuest.client,
    );
    expect(beforeElig.error).toBeNull();
    expect(beforeElig.eligibility.canSubmit).toBe(true);
    expect(beforeElig.eligibility.hasReviewed).toBe(false);
    expect(beforeElig.eligibility.eligibleBookingId).toBe(checkedInBookingId);

    const thaiEnglishComment =
      'สนุกมากครับ! The host explained every step clearly and my matcha bowl turned out gorgeous.';
    const { review, error } = await submitListingReview(
      listingId,
      5,
      thaiEnglishComment,
      checkedInGuest.client,
    );

    expect(error).toBeNull();
    expect(review).not.toBeNull();
    expect(review!.rating).toBe(5);
    expect(review!.reviewerName).toBe('Pim Checked-In');
    expect(review!.comment).toBe(thaiEnglishComment);
    expect(review!.userId).toBe(checkedInGuest.id);
    expect(review!.bookingId).toBe(checkedInBookingId);
    checkedInReviewId = review!.id;

    // Live rating_avg and review_count must update atomically via trigger
    const { data: listingRow, error: listingErr } = await adminClient
      .from('listings')
      .select('rating_avg, review_count')
      .eq('id', listingId)
      .single();

    expect(listingErr).toBeNull();
    expect(Number(listingRow?.rating_avg)).toBe(5);
    expect(listingRow?.review_count).toBe(1);

    // Eligibility now shows already reviewed
    const afterElig = await getReviewEligibility(
      listingId,
      checkedInGuest.client,
    );
    expect(afterElig.error).toBeNull();
    expect(afterElig.eligibility.canSubmit).toBe(false);
    expect(afterElig.eligibility.hasReviewed).toBe(true);
    expect(afterElig.eligibility.existingReviewId).toBe(checkedInReviewId);

    // 2nd review by the same User for the same Listing MUST be rejected
    const dupRes = await submitListingReview(
      listingId,
      4,
      'Trying to review twice',
      checkedInGuest.client,
    );
    expect(dupRes.review).toBeNull();
    expect(dupRes.error).toMatch(/already reviewed/i);

    const { data: listingAfterDup } = await adminClient
      .from('listings')
      .select('rating_avg, review_count')
      .eq('id', listingId)
      .single();
    expect(Number(listingAfterDup?.rating_avg)).toBe(5);
    expect(listingAfterDup?.review_count).toBe(1);
  });

  it('allows a 2nd Guest with a past confirmed Session (ends_at <= now()) to submit a 4-star review and updates rating_avg to 4.50 & review_count = 2', async () => {
    const elig = await getReviewEligibility(
      listingId,
      pastConfirmedGuest.client,
    );
    expect(elig.error).toBeNull();
    expect(elig.eligibility.canSubmit).toBe(true);
    expect(elig.eligibility.hasReviewed).toBe(false);
    expect(elig.eligibility.eligibleBookingId).toBe(pastConfirmedBookingId);

    const { review, error } = await submitListingReview(
      listingId,
      4,
      'Great studio vibe in Ari, slightly cozy space but lovely glaze options.',
      pastConfirmedGuest.client,
    );

    expect(error).toBeNull();
    expect(review).not.toBeNull();
    expect(review!.rating).toBe(4);
    expect(review!.reviewerName).toBe('Nont Past Attendee');
    expect(review!.bookingId).toBe(pastConfirmedBookingId);
    pastConfirmedReviewId = review!.id;

    // Trigger recalculates exact average (5 + 4) / 2 = 4.50 and count = 2
    const { data: listingRow, error: listingErr } = await adminClient
      .from('listings')
      .select('rating_avg, review_count')
      .eq('id', listingId)
      .single();

    expect(listingErr).toBeNull();
    expect(Number(listingRow?.rating_avg)).toBe(4.5);
    expect(listingRow?.review_count).toBe(2);
  });

  it('allows anon to read published listing reviews newest-first and live rating via fetchPublishedListingBySlug', async () => {
    const { reviews, error } = await fetchListingReviews(listingId, anonClient);
    expect(error).toBeNull();
    expect(reviews).toHaveLength(2);
    expect(reviews[0].id).toBe(pastConfirmedReviewId);
    expect(reviews[0].rating).toBe(4);
    expect(reviews[1].id).toBe(checkedInReviewId);
    expect(reviews[1].rating).toBe(5);

    const bySlug = await fetchListingReviewsBySlug(listingSlug, anonClient);
    expect(bySlug.error).toBeNull();
    expect(bySlug.reviews.map((r) => r.id)).toEqual(reviews.map((r) => r.id));

    const { listing, error: listingErr } = await fetchPublishedListingBySlug(
      listingSlug,
      anonClient,
    );
    expect(listingErr).toBeNull();
    expect(listing).not.toBeNull();
    expect(listing!.rating).toBe(4.5);
    expect(listing!.reviewCount).toBe(2);
  });

  it('blocks direct client UPDATE and DELETE on public.reviews via RLS, and recomputes rating on admin delete', async () => {
    // Author cannot directly mutate or delete their review bypassing RLS
    const { data: updatedRows } = await checkedInGuest.client
      .from('reviews')
      .update({ rating: 1 })
      .eq('id', checkedInReviewId)
      .select('id');
    expect(updatedRows ?? []).toHaveLength(0);

    const { data: deletedRows } = await checkedInGuest.client
      .from('reviews')
      .delete()
      .eq('id', checkedInReviewId)
      .select('id');
    expect(deletedRows ?? []).toHaveLength(0);

    // Admin delete triggers recompute_listing_rating() cleanly
    const { error: adminDelErr } = await adminClient
      .from('reviews')
      .delete()
      .eq('id', pastConfirmedReviewId);
    expect(adminDelErr).toBeNull();

    const { data: afterOneDelete } = await adminClient
      .from('listings')
      .select('rating_avg, review_count')
      .eq('id', listingId)
      .single();
    expect(Number(afterOneDelete?.rating_avg)).toBe(5);
    expect(afterOneDelete?.review_count).toBe(1);
  });
});
