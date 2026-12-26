import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
} from './helpers/fixtures';
import { hostCancelSession } from './helpers/cancelSession';
import { fetchPublishedListingBySlug } from '../../src/services/listingsService';
import {
  fetchListingReviews,
  fetchListingReviewsBySlug,
  getReviewEligibility,
  submitListingReview,
} from '../../src/services/reviewsService';

describe('T9 (#47): Verified-attendee Reviews & live Listing ratings', () => {
  const adminClient = createAdminClient();
  const anonClient = createAnonClient();
  const registry = new TestUserRegistry(adminClient);

  let hostUser: TestUserContext;
  let studioId = '';

  const listingIds: string[] = [];
  const createdBookingIds: string[] = [];

  beforeAll(async () => {
    hostUser = await registry.createUser({
      label: 't9-host',
      displayName: 'Ari Clay Studio Host',
    });
    const adminUser = await registry.createUser({
      label: 't9-admin',
      displayName: 'T9 Platform Admin',
      isAdmin: true,
    });
    studioId = await createStudio(hostUser, {
      approvedBy: adminUser,
      overrides: { name: 'Ari Handbuilt Clay Collective' },
    });
  });

  afterAll(async () => {
    if (listingIds.length > 0) {
      await adminClient.from('reviews').delete().in('listing_id', listingIds);
    }
    if (createdBookingIds.length > 0) {
      await adminClient.from('bookings').delete().in('id', createdBookingIds);
    }
    if (listingIds.length > 0) {
      await adminClient.from('sessions').delete().in('listing_id', listingIds);
      await adminClient.from('listings').delete().in('id', listingIds);
    }
    if (studioId) {
      await adminClient.from('studios').delete().eq('id', studioId);
    }
    await registry.cleanupAll();
  });

  // A free Listing (rating_avg 0, review_count 0) with one future and one past Session
  async function createReviewListing() {
    const listing = await createListing(hostUser.client, studioId, {
      title: 'Ari Handbuilt Matcha Bowl',
      meeting_point: 'Ari Soi 4 North',
      max_group_size: 10,
    });
    listingIds.push(listing.id);
    const futureSessionId = await createSession(
      hostUser.client,
      listing.id,
      futureIsoRange(3, 0, 2),
    );
    const pastSessionId = await createSession(
      hostUser.client,
      listing.id,
      futureIsoRange(-2, 0, 2),
    );
    return {
      listingId: listing.id,
      slug: listing.slug,
      futureSessionId,
      pastSessionId,
    };
  }

  type ReviewListing = Awaited<ReturnType<typeof createReviewListing>>;

  const newUser = (label: string, displayName: string) =>
    registry.createUser({ label: `t9-${label}`, displayName });

  async function bookFree(
    user: TestUserContext,
    sessionId: string,
    guestName: string,
    guestContact: string,
  ) {
    const { data, error } = await user.client.rpc('create_free_booking', {
      p_session_id: sessionId,
      p_adults: 1,
      p_youths: 0,
      p_guest_name: guestName,
      p_guest_contact: guestContact,
      p_guest_note: null,
    });
    if (error || !data) throw new Error(`Booking failed: ${error?.message}`);
    const id = (data as { id: string }).id;
    createdBookingIds.push(id);
    return id;
  }

  // A Guest whose real free booking was checked in by the Host
  async function createCheckedInGuest(
    listing: ReviewListing,
    name = 'Pim Checked-In',
    startedHoursAgo = 3,
  ) {
    const user = await newUser('checked-in', name);
    const sessionId = await createSession(
      hostUser.client,
      listing.listingId,
      futureIsoRange(0, 2),
    );
    const bookingId = await bookFree(user, sessionId, name, '@pim_guest');
    const { error } = await hostUser.client.rpc('host_check_in_booking', {
      p_booking_id: bookingId,
    });
    if (error) throw new Error(`Host check-in failed: ${error.message}`);
    // The 2-hour Session has ended, unless the caller asks for a later start
    await moveSession(sessionId, -startedHoursAgo);
    return { user, bookingId, sessionId };
  }

  async function moveSession(sessionId: string, startHours: number) {
    const { error } = await adminClient
      .from('sessions')
      .update(futureIsoRange(0, startHours))
      .eq('id', sessionId);
    if (error) throw new Error(`Session move failed: ${error.message}`);
  }

  // Seeds a booking in any status through the service role
  async function seedBooking(
    listing: ReviewListing,
    user: TestUserContext,
    options: {
      tag: string;
      sessionId: string;
      guestName: string;
      guestContact: string;
      paymentMethod: 'promptpay' | 'free';
      status: string;
      extra?: Record<string, unknown>;
    },
  ) {
    const { data, error } = await adminClient
      .from('bookings')
      .insert({
        ticket_code: `GS-${options.tag}${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        session_id: options.sessionId,
        listing_id: listing.listingId,
        studio_id: studioId,
        guest_user_id: user.id,
        guest_name: options.guestName,
        guest_contact: options.guestContact,
        adults: 1,
        youths: 0,
        unit_price_snapshot: 0,
        youth_price_snapshot: 0,
        subtotal: 0,
        total: 0,
        cancellation_policy_snapshot: 'free_24h',
        payment_method: options.paymentMethod,
        status: options.status,
        ...options.extra,
      })
      .select('id')
      .single();
    if (error || !data)
      throw new Error(`Seed booking failed: ${error?.message}`);
    createdBookingIds.push(data.id);
    return data.id;
  }

  // A Guest with a confirmed booking on the past Session
  async function createPastConfirmedGuest(listing: ReviewListing) {
    const user = await newUser('past', 'Nont Past Attendee');
    const bookingId = await seedBooking(listing, user, {
      tag: 'E',
      sessionId: listing.pastSessionId,
      guestName: 'Nont Past Attendee',
      guestContact: '@nont_past',
      paymentMethod: 'free',
      status: 'confirmed',
    });
    return { user, bookingId };
  }

  async function submitFiveStar(listing: ReviewListing, user: TestUserContext) {
    const res = await submitListingReview(
      user.id,
      listing.listingId,
      5,
      'Great session',
      user.client,
    );
    expect(res.error).toBeNull();
    return res.review!;
  }

  async function submitFourStar(listing: ReviewListing, user: TestUserContext) {
    const res = await submitListingReview(
      user.id,
      listing.listingId,
      4,
      'Great studio vibe in Ari, slightly cozy space but lovely glaze options.',
      user.client,
    );
    expect(res.error).toBeNull();
    return res.review!;
  }

  async function listingRating(listingId: string) {
    const { data, error } = await adminClient
      .from('listings')
      .select('rating_avg, review_count')
      .eq('id', listingId)
      .single();
    expect(error).toBeNull();
    return data;
  }

  it('rejects unauthenticated users from submitting reviews', async () => {
    const { listingId } = await createReviewListing();

    const eligRes = await getReviewEligibility(listingId, anonClient);
    expect(eligRes.error).toBeNull();
    expect(eligRes.eligibility.canSubmit).toBe(false);
    expect(eligRes.eligibility.reason).toBe('not_signed_in');

    // The service refuses a signed-out caller itself, so ask the database directly
    const { data: review, error } = await anonClient.rpc(
      'submit_listing_review',
      { p_listing_id: listingId, p_rating: 5, p_comment: 'Should not work' },
    );
    expect(review).toBeNull();
    expect(error).toBeTruthy();
  });

  const ineligibleCases: Array<{
    label: string;
    setup: (listing: ReviewListing) => Promise<TestUserContext>;
  }> = [
    {
      label: 'never booked',
      setup: () => newUser('never-booked', 'Never Booked User'),
    },
    {
      label: 'pending_verification',
      setup: async (listing) => {
        const user = await newUser('pending', 'Pending Slip Guest');
        await seedBooking(listing, user, {
          tag: 'P',
          sessionId: listing.futureSessionId,
          guestName: 'Pending Slip Guest',
          guestContact: '@pending',
          paymentMethod: 'promptpay',
          status: 'pending_verification',
        });
        return user;
      },
    },
    {
      label: 'rejected',
      setup: async (listing) => {
        const user = await newUser('rejected', 'Rejected Slip Guest');
        await seedBooking(listing, user, {
          tag: 'R',
          sessionId: listing.futureSessionId,
          guestName: 'Rejected Slip Guest',
          guestContact: '@rejected',
          paymentMethod: 'promptpay',
          status: 'rejected',
          extra: { rejection_reason: 'Slip unclear' },
        });
        return user;
      },
    },
    {
      label: 'cancelled',
      setup: async (listing) => {
        const user = await newUser('cancelled', 'Cancelled Guest');
        await seedBooking(listing, user, {
          tag: 'C',
          sessionId: listing.futureSessionId,
          guestName: 'Cancelled Guest',
          guestContact: '@cancelled',
          paymentMethod: 'free',
          status: 'cancelled',
          extra: { cancelled_at: new Date().toISOString() },
        });
        return user;
      },
    },
    {
      label: 'future confirmed not checked in',
      setup: async (listing) => {
        const user = await newUser('future', 'Future Confirmed Guest');
        await bookFree(
          user,
          listing.futureSessionId,
          'Future Confirmed Guest',
          '@future_guest',
        );
        return user;
      },
    },
  ];

  it.each(ineligibleCases)(
    'rejects a $label user and leaves the rating at 0 / 0',
    async ({ label, setup }) => {
      const listing = await createReviewListing();
      const user = await setup(listing);

      const elig = await getReviewEligibility(listing.listingId, user.client);
      expect(elig.error, `eligibility error for ${label}`).toBeNull();
      expect(elig.eligibility.canSubmit, `canSubmit for ${label}`).toBe(false);
      expect(elig.eligibility.hasReviewed, `hasReviewed for ${label}`).toBe(
        false,
      );

      const res = await submitListingReview(
        user.id,
        listing.listingId,
        5,
        `Attempt by ${label}`,
        user.client,
      );
      expect(res.review, `review should be null for ${label}`).toBeNull();
      expect(res.error, `error expected for ${label}`).toMatch(
        /verified guests|checked in|completed/i,
      );

      const listingRow = await listingRating(listing.listingId);
      expect(Number(listingRow?.rating_avg)).toBe(0);
      expect(listingRow?.review_count).toBe(0);
    },
  );

  it('blocks direct client INSERT into public.reviews via RLS (even for eligible guests and anon)', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing);

    const { error: guestInsertErr } = await checkedIn.user.client
      .from('reviews')
      .insert({
        listing_id: listing.listingId,
        booking_id: checkedIn.bookingId,
        user_id: checkedIn.user.id,
        reviewer_name: 'Bypass Attempt',
        rating: 5,
        comment: 'Direct insert bypass',
      });
    expect(guestInsertErr).toBeTruthy();

    const { error: anonInsertErr } = await anonClient.from('reviews').insert({
      listing_id: listing.listingId,
      booking_id: checkedIn.bookingId,
      user_id: checkedIn.user.id,
      reviewer_name: 'Anon Bypass',
      rating: 5,
      comment: 'Anon direct insert',
    });
    expect(anonInsertErr).toBeTruthy();
  });

  it('rejects out-of-range ratings at the RPC layer', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing);

    const { error: zeroErr } = await checkedIn.user.client.rpc(
      'submit_listing_review',
      {
        p_listing_id: listing.listingId,
        p_rating: 0,
        p_comment: 'Too low',
      },
    );
    expect(zeroErr).toBeTruthy();

    const { error: sixErr } = await checkedIn.user.client.rpc(
      'submit_listing_review',
      {
        p_listing_id: listing.listingId,
        p_rating: 6,
        p_comment: 'Too high',
      },
    );
    expect(sixErr).toBeTruthy();
  });

  it('lets a checked_in Guest submit a 5-star UTF-8 review and updates rating_avg to 5.00 and review_count to 1', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing);

    const beforeElig = await getReviewEligibility(
      listing.listingId,
      checkedIn.user.client,
    );
    expect(beforeElig.error).toBeNull();
    expect(beforeElig.eligibility.canSubmit).toBe(true);
    expect(beforeElig.eligibility.hasReviewed).toBe(false);
    expect(beforeElig.eligibility.eligibleBookingId).toBe(checkedIn.bookingId);

    const thaiEnglishComment =
      'สนุกมากครับ! The host explained every step clearly and my matcha bowl turned out gorgeous.';
    const { review, error } = await submitListingReview(
      checkedIn.user.id,
      listing.listingId,
      5,
      thaiEnglishComment,
      checkedIn.user.client,
    );

    expect(error).toBeNull();
    expect(review).not.toBeNull();
    expect(review!.rating).toBe(5);
    expect(review!.reviewerName).toBe('Pim Checked-In');
    expect(review!.comment).toBe(thaiEnglishComment);
    expect(review!.userId).toBe(checkedIn.user.id);
    expect(review!.bookingId).toBe(checkedIn.bookingId);

    const listingRow = await listingRating(listing.listingId);
    expect(Number(listingRow?.rating_avg)).toBe(5);
    expect(listingRow?.review_count).toBe(1);
  });

  it('shows a Guest who already reviewed as not eligible to review again', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing);
    const review = await submitFiveStar(listing, checkedIn.user);

    const afterElig = await getReviewEligibility(
      listing.listingId,
      checkedIn.user.client,
    );
    expect(afterElig.error).toBeNull();
    expect(afterElig.eligibility.canSubmit).toBe(false);
    expect(afterElig.eligibility.hasReviewed).toBe(true);
    expect(afterElig.eligibility.existingReviewId).toBe(review.id);
  });

  it('rejects a 2nd review by the same User for the same Listing and keeps the rating', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing);
    await submitFiveStar(listing, checkedIn.user);

    const dupRes = await submitListingReview(
      checkedIn.user.id,
      listing.listingId,
      4,
      'Trying to review twice',
      checkedIn.user.client,
    );
    expect(dupRes.review).toBeNull();
    expect(dupRes.error).toMatch(/already reviewed/i);

    const listingAfterDup = await listingRating(listing.listingId);
    expect(Number(listingAfterDup?.rating_avg)).toBe(5);
    expect(listingAfterDup?.review_count).toBe(1);
  });

  const REFUSALS = {
    not_checked_in:
      'The Host has to check you in before you can review this listing',
    session_not_ended: 'The review opens after the Session ends',
    session_cancelled:
      'The Host cancelled this Session, so it cannot be reviewed',
  };

  async function expectRefused(
    listing: ReviewListing,
    user: TestUserContext,
    reason: keyof typeof REFUSALS,
  ) {
    const { eligibility } = await getReviewEligibility(
      listing.listingId,
      user.client,
    );
    expect(eligibility).toMatchObject({ canSubmit: false, reason });
    const res = await submitListingReview(
      user.id,
      listing.listingId,
      5,
      'Should not work',
      user.client,
    );
    expect(res.review).toBeNull();
    expect(res.error).toBe(REFUSALS[reason]);
  }

  async function cancelSession(sessionId: string) {
    const { error } = await hostCancelSession(
      sessionId,
      'Rain',
      hostUser.client,
    );
    expect(error).toBeNull();
  }

  it('refuses a Confirmed Booking of an ended Session until the Host checks the Guest in', async () => {
    const listing = await createReviewListing();
    const past = await createPastConfirmedGuest(listing);
    await expectRefused(listing, past.user, 'not_checked_in');

    const { error } = await hostUser.client.rpc('host_check_in_booking', {
      p_booking_id: past.bookingId,
    });
    expect(error).toBeNull();

    const review = await submitFourStar(listing, past.user);
    expect(review.bookingId).toBe(past.bookingId);
  });

  it('refuses a Checked In Booking while the Session runs and accepts it after the end', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing, undefined, 1);
    await expectRefused(listing, checkedIn.user, 'session_not_ended');

    await moveSession(checkedIn.sessionId, -3);
    const review = await submitFiveStar(listing, checkedIn.user);
    expect(review.bookingId).toBe(checkedIn.bookingId);
  });

  it('refuses a Checked In Booking of a Cancelled Session after the original start', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing, undefined, 1);
    // The Host can cancel only a Session that has not ended
    await cancelSession(checkedIn.sessionId);
    await moveSession(checkedIn.sessionId, -3);

    await expectRefused(listing, checkedIn.user, 'session_cancelled');
  });

  it('links the Review to the ended Session, not to a newer Booking of a Cancelled one', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing);
    const cancelledId = await createSession(
      hostUser.client,
      listing.listingId,
      futureIsoRange(0, 2),
    );
    await seedBooking(listing, checkedIn.user, {
      tag: 'X',
      sessionId: cancelledId,
      guestName: 'Pim Checked-In',
      guestContact: '@pim_guest',
      paymentMethod: 'free',
      status: 'checked_in',
      extra: { checked_in_at: new Date().toISOString() },
    });
    await cancelSession(cancelledId);
    await moveSession(cancelledId, -3);

    const review = await submitFiveStar(listing, checkedIn.user);
    expect(review.bookingId).toBe(checkedIn.bookingId);
  });

  it('accepts a Guest with one Booking that meets the rule, and links the Review to it', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing);
    // Newer Bookings that do not meet the rule
    await seedBooking(listing, checkedIn.user, {
      tag: 'M',
      sessionId: listing.pastSessionId,
      guestName: 'Pim Checked-In',
      guestContact: '@pim_guest',
      paymentMethod: 'free',
      status: 'confirmed',
    });
    await seedBooking(listing, checkedIn.user, {
      tag: 'F',
      sessionId: listing.futureSessionId,
      guestName: 'Pim Checked-In',
      guestContact: '@pim_guest',
      paymentMethod: 'free',
      status: 'checked_in',
    });

    const { eligibility } = await getReviewEligibility(
      listing.listingId,
      checkedIn.user.client,
    );
    expect(eligibility).toMatchObject({
      canSubmit: true,
      eligibleBookingId: checkedIn.bookingId,
    });
    const review = await submitFiveStar(listing, checkedIn.user);
    expect(review.bookingId).toBe(checkedIn.bookingId);
  });

  it('averages the ratings of two Guests', async () => {
    const { listing } = await createTwoReviews();

    const listingRow = await listingRating(listing.listingId);
    expect(Number(listingRow?.rating_avg)).toBe(4.5);
    expect(listingRow?.review_count).toBe(2);
  });

  // Two reviews in order: 5 stars, then 4 stars, each by a Checked In Guest
  async function createTwoReviews() {
    const listing = await createReviewListing();
    const first = await createCheckedInGuest(listing);
    const firstReview = await submitFiveStar(listing, first.user);
    const second = await createCheckedInGuest(listing, 'Nont Second Guest');
    const secondReview = await submitFourStar(listing, second.user);
    return { listing, first, firstReview, secondReview };
  }

  it('lets anon read published listing reviews newest-first and the live rating via fetchPublishedListingBySlug', async () => {
    const { listing, firstReview, secondReview } = await createTwoReviews();

    const { reviews, error } = await fetchListingReviews(
      listing.listingId,
      anonClient,
    );
    expect(error).toBeNull();
    expect(reviews).toHaveLength(2);
    expect(reviews[0].id).toBe(secondReview.id);
    expect(reviews[0].rating).toBe(4);
    expect(reviews[1].id).toBe(firstReview.id);
    expect(reviews[1].rating).toBe(5);

    const bySlug = await fetchListingReviewsBySlug(listing.slug, anonClient);
    expect(bySlug.error).toBeNull();
    expect(bySlug.reviews.map((r) => r.id)).toEqual(reviews.map((r) => r.id));

    const { listing: published, error: listingErr } =
      await fetchPublishedListingBySlug(listing.slug, anonClient);
    expect(listingErr).toBeNull();
    expect(published).not.toBeNull();
    expect(published!.rating).toBe(4.5);
    expect(published!.reviewCount).toBe(2);
  });

  it('blocks the author from directly updating or deleting a review via RLS', async () => {
    const listing = await createReviewListing();
    const checkedIn = await createCheckedInGuest(listing);
    const review = await submitFiveStar(listing, checkedIn.user);

    const { data: updatedRows } = await checkedIn.user.client
      .from('reviews')
      .update({ rating: 1 })
      .eq('id', review.id)
      .select('id');
    expect(updatedRows ?? []).toHaveLength(0);

    const { data: deletedRows } = await checkedIn.user.client
      .from('reviews')
      .delete()
      .eq('id', review.id)
      .select('id');
    expect(deletedRows ?? []).toHaveLength(0);
  });

  it('recomputes the rating when an admin deletes a review', async () => {
    const { listing, secondReview } = await createTwoReviews();

    const { error: adminDelErr } = await adminClient
      .from('reviews')
      .delete()
      .eq('id', secondReview.id);
    expect(adminDelErr).toBeNull();

    const afterOneDelete = await listingRating(listing.listingId);
    expect(Number(afterOneDelete?.rating_avg)).toBe(5);
    expect(afterOneDelete?.review_count).toBe(1);
  });
});
