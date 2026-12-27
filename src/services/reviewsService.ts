import { getSessionUser } from '../lib/sessionUser';
import { getOwnerError, NOT_OWNER_ERROR } from './serviceHelpers';
import { supabase } from '../lib/supabase';
import { REVIEW_COLUMNS } from './listingQuery';
import type { ListingReview } from '../../shared/types';
import { rowFrom, rowsFrom } from './typedSupabase';

export { buildReviewsBySlugParams } from './listingQuery';
import type { DbClient } from '../lib/supabase';

export interface DbReviewRow {
  id: string;
  listing_id: string;
  booking_id: string;
  user_id: string;
  reviewer_name: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface ListingReviewItem {
  id: string;
  listingId: string;
  bookingId: string;
  userId: string;
  reviewerName: string;
  initials: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export type ReviewEligibilityReason =
  | 'eligible'
  | 'already_reviewed'
  | 'not_signed_in'
  | 'not_checked_in'
  | 'session_not_ended'
  | 'session_cancelled'
  | 'not_eligible'
  | 'unconfigured';

export interface ReviewEligibility {
  canSubmit: boolean;
  hasReviewed: boolean;
  existingReviewId: string | null;
  eligibleBookingId: string | null;
  reason: ReviewEligibilityReason;
}

interface DbEligibilitySession {
  ends_at: string;
  status: string;
}

interface DbEligibilityBookingRow {
  id: string;
  status: string;
  checked_in_at: string | null;
  created_at: string;
  session?: DbEligibilitySession | DbEligibilitySession[] | null;
}

export function getReviewerInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'G';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = Array.from(parts[0])[0] ?? '';
    const last = Array.from(parts[parts.length - 1])[0] ?? '';
    return `${first}${last}`.toUpperCase() || 'G';
  }
  const chars = Array.from(parts[0]);
  return chars.slice(0, 2).join('').toUpperCase() || 'G';
}

export function mapDbReviewRow(row: DbReviewRow): ListingReviewItem {
  const reviewerName = row.reviewer_name?.trim() || 'Guest';
  const rating = Math.min(5, Math.max(1, Math.round(Number(row.rating) || 1)));
  return {
    id: row.id,
    listingId: row.listing_id,
    bookingId: row.booking_id,
    userId: row.user_id,
    reviewerName,
    initials: getReviewerInitials(reviewerName),
    rating,
    comment: row.comment ?? '',
    createdAt: row.created_at,
  };
}

export function toListingReview(item: ListingReviewItem): ListingReview {
  return {
    id: item.id,
    author: item.reviewerName,
    initials: item.initials,
    rating: item.rating,
    createdAt: item.createdAt,
    text: item.comment,
  };
}

// Inner join on listings lets a deep link load reviews without waiting for the listing id.
export async function fetchListingReviewsBySlug(
  slug: string,
  client: DbClient = supabase,
): Promise<{ reviews: ListingReviewItem[]; error: string | null }> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) {
    return { reviews: [], error: null };
  }

  const { data, error } = await client
    .from('reviews')
    .select(`${REVIEW_COLUMNS}, listings!inner(slug)`)
    .eq('listings.slug', cleanSlug)
    .order('created_at', { ascending: false })
    .order('id');

  if (error) {
    return { reviews: [], error: error.message };
  }

  const rows = rowsFrom<DbReviewRow>(data);
  return { reviews: rows.map(mapDbReviewRow), error: null };
}

export async function fetchListingReviews(
  listingId: string,
  client: DbClient = supabase,
): Promise<{ reviews: ListingReviewItem[]; error: string | null }> {
  const cleanListingId = listingId.trim();
  if (!cleanListingId) {
    return { reviews: [], error: null };
  }

  const { data, error } = await client
    .from('reviews')
    .select(
      'id, listing_id, booking_id, user_id, reviewer_name, rating, comment, created_at',
    )
    .eq('listing_id', cleanListingId)
    .order('created_at', { ascending: false })
    .order('id');

  if (error) {
    return { reviews: [], error: error.message };
  }

  const rows = rowsFrom<DbReviewRow>(data);
  return {
    reviews: rows.map(mapDbReviewRow),
    error: null,
  };
}

export async function getReviewEligibility(
  listingId: string,
  client: DbClient = supabase,
): Promise<{ eligibility: ReviewEligibility; error: string | null }> {
  const cleanListingId = listingId.trim();
  if (!cleanListingId) {
    return {
      eligibility: {
        canSubmit: false,
        hasReviewed: false,
        existingReviewId: null,
        eligibleBookingId: null,
        reason: 'unconfigured',
      },
      error: null,
    };
  }

  const { data: userData, error: userError } = await getSessionUser(client);
  if (userError || !userData.user) {
    return {
      eligibility: {
        canSubmit: false,
        hasReviewed: false,
        existingReviewId: null,
        eligibleBookingId: null,
        reason: 'not_signed_in',
      },
      error: null,
    };
  }

  const userId = userData.user.id;

  const [existingReviewRes, bookingsRes] = await Promise.all([
    client
      .from('reviews')
      .select('id')
      .eq('listing_id', cleanListingId)
      .eq('user_id', userId)
      .maybeSingle<{ id: string }>(),
    client
      .from('bookings')
      .select(
        'id, status, checked_in_at, created_at, session:sessions ( ends_at, status )',
      )
      .eq('listing_id', cleanListingId)
      .eq('guest_user_id', userId)
      .in('status', ['checked_in', 'confirmed'])
      .order('created_at', { ascending: false }),
  ]);

  if (existingReviewRes.error) {
    return {
      eligibility: {
        canSubmit: false,
        hasReviewed: false,
        existingReviewId: null,
        eligibleBookingId: null,
        reason: 'not_eligible',
      },
      error: existingReviewRes.error.message,
    };
  }

  if (existingReviewRes.data) {
    return {
      eligibility: {
        canSubmit: false,
        hasReviewed: true,
        existingReviewId: existingReviewRes.data.id,
        eligibleBookingId: null,
        reason: 'already_reviewed',
      },
      error: null,
    };
  }

  if (bookingsRes.error) {
    return {
      eligibility: {
        canSubmit: false,
        hasReviewed: false,
        existingReviewId: null,
        eligibleBookingId: null,
        reason: 'not_eligible',
      },
      error: bookingsRes.error.message,
    };
  }

  const nowMs = Date.now();
  const bookingRows = rowsFrom<DbEligibilityBookingRow>(bookingsRes.data);

  // The same rule and order as submit_listing_review
  const bookings = bookingRows.flatMap((b) => {
    const session = Array.isArray(b.session) ? b.session[0] : b.session;
    return session ? [{ id: b.id, status: b.status, session }] : [];
  });
  const liveBookings = bookings.filter((b) => b.session.status !== 'cancelled');
  const hasEnded = (b: (typeof bookings)[number]) =>
    Date.parse(b.session.ends_at) <= nowMs;
  const attended = liveBookings.filter((b) => b.status === 'checked_in');
  const eligibleBooking = attended.find(hasEnded);
  if (eligibleBooking) {
    return {
      eligibility: {
        canSubmit: true,
        hasReviewed: false,
        existingReviewId: null,
        eligibleBookingId: eligibleBooking.id,
        reason: 'eligible',
      },
      error: null,
    };
  }

  let reason: ReviewEligibilityReason = 'not_eligible';
  if (attended.length > 0) {
    reason = 'session_not_ended';
  } else if (
    liveBookings.some((b) => b.status === 'confirmed' && hasEnded(b))
  ) {
    reason = 'not_checked_in';
  } else if (bookings.some((b) => b.status === 'checked_in')) {
    reason = 'session_cancelled';
  }

  return {
    eligibility: {
      canSubmit: false,
      hasReviewed: false,
      existingReviewId: null,
      eligibleBookingId: null,
      reason,
    },
    error: null,
  };
}

export async function submitListingReview(
  ownerId: string,
  listingId: string,
  rating: number,
  comment = '',
  client: DbClient = supabase,
): Promise<{ review: ListingReviewItem | null; error: string | null }> {
  const cleanListingId = listingId.trim();
  if (!cleanListingId) {
    return { review: null, error: 'Listing ID is required.' };
  }

  const roundedRating = Math.round(rating);
  if (
    !Number.isFinite(roundedRating) ||
    roundedRating < 1 ||
    roundedRating > 5
  ) {
    return {
      review: null,
      error: 'Please choose a rating between 1 and 5 stars.',
    };
  }

  const ownerError = await getOwnerError(
    client,
    ownerId,
    'Authentication required to submit a review',
    NOT_OWNER_ERROR,
  );
  if (ownerError) {
    return { review: null, error: ownerError };
  }

  const { data, error } = await client.rpc('submit_listing_review', {
    p_listing_id: cleanListingId,
    p_rating: roundedRating,
    p_comment: comment.trim(),
  });

  if (error) {
    return { review: null, error: error.message };
  }

  const row = rowFrom<DbReviewRow | null>(Array.isArray(data) ? data[0] : data);
  if (!row) {
    return { review: null, error: 'Review could not be created.' };
  }

  return {
    review: mapDbReviewRow(row),
    error: null,
  };
}
