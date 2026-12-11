import { getSessionUser } from '../lib/sessionUser';
import { supabase } from '../lib/supabase';
import type { ListingReview } from '../types';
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
  dateLabel: string;
}

export type ReviewEligibilityReason =
  | 'eligible'
  | 'already_reviewed'
  | 'not_signed_in'
  | 'not_eligible'
  | 'unconfigured';

export interface ReviewEligibility {
  canSubmit: boolean;
  hasReviewed: boolean;
  existingReviewId: string | null;
  eligibleBookingId: string | null;
  reason: ReviewEligibilityReason;
}

interface DbEligibilityBookingRow {
  id: string;
  status: string;
  checked_in_at: string | null;
  created_at: string;
  session?: { ends_at: string } | { ends_at: string }[] | null;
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

export function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Bangkok',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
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
    dateLabel: formatReviewDate(row.created_at),
  };
}

export function toListingReview(item: ListingReviewItem): ListingReview {
  return {
    id: item.id,
    author: item.reviewerName,
    initials: item.initials,
    rating: item.rating,
    date: item.dateLabel,
    text: item.comment,
  };
}

const REVIEW_COLUMNS =
  'id, listing_id, booking_id, user_id, reviewer_name, rating, comment, created_at';

export function buildReviewsBySlugParams(slug: string): URLSearchParams {
  const params = new URLSearchParams();
  params.set(
    'select',
    `${REVIEW_COLUMNS},listings!inner(slug)`.replace(/\s+/g, ''),
  );
  params.set('listings.slug', `eq.${slug.trim()}`);
  params.set('order', 'created_at.desc,id.asc');
  return params;
}

// Inner join on listings lets a deep link load reviews without waiting for the listing id.
export async function fetchListingReviewsBySlug(
  slug: string,
  client: DbClient | null = supabase,
): Promise<{ reviews: ListingReviewItem[]; error: string | null }> {
  const cleanSlug = slug.trim();
  if (!client || !cleanSlug) {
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

  const rows = (data ?? []) as unknown as DbReviewRow[];
  return { reviews: rows.map(mapDbReviewRow), error: null };
}

export async function fetchListingReviews(
  listingId: string,
  client: DbClient | null = supabase,
): Promise<{ reviews: ListingReviewItem[]; error: string | null }> {
  const cleanListingId = listingId.trim();
  if (!client || !cleanListingId) {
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

  const rows = (data ?? []) as unknown as DbReviewRow[];
  return {
    reviews: rows.map(mapDbReviewRow),
    error: null,
  };
}

export async function getReviewEligibility(
  listingId: string,
  client: DbClient | null = supabase,
): Promise<{ eligibility: ReviewEligibility; error: string | null }> {
  const cleanListingId = listingId.trim();
  if (!client || !cleanListingId) {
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
        'id, status, checked_in_at, created_at, session:sessions ( ends_at )',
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
  const bookingRows = (bookingsRes.data ??
    []) as unknown as DbEligibilityBookingRow[];

  const checkedInBooking = bookingRows.find((b) => b.status === 'checked_in');
  if (checkedInBooking) {
    return {
      eligibility: {
        canSubmit: true,
        hasReviewed: false,
        existingReviewId: null,
        eligibleBookingId: checkedInBooking.id,
        reason: 'eligible',
      },
      error: null,
    };
  }

  const pastConfirmedBooking = bookingRows.find((b) => {
    if (b.status !== 'confirmed') return false;
    const sessionObj = Array.isArray(b.session) ? b.session[0] : b.session;
    if (!sessionObj?.ends_at) return false;
    const endsAtMs = new Date(sessionObj.ends_at).getTime();
    return !Number.isNaN(endsAtMs) && endsAtMs <= nowMs;
  });

  if (pastConfirmedBooking) {
    return {
      eligibility: {
        canSubmit: true,
        hasReviewed: false,
        existingReviewId: null,
        eligibleBookingId: pastConfirmedBooking.id,
        reason: 'eligible',
      },
      error: null,
    };
  }

  return {
    eligibility: {
      canSubmit: false,
      hasReviewed: false,
      existingReviewId: null,
      eligibleBookingId: null,
      reason: 'not_eligible',
    },
    error: null,
  };
}

export async function submitListingReview(
  listingId: string,
  rating: number,
  comment = '',
  client: DbClient | null = supabase,
): Promise<{ review: ListingReviewItem | null; error: string | null }> {
  const cleanListingId = listingId.trim();
  if (!client) {
    return { review: null, error: 'Supabase is not configured.' };
  }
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

  const { data, error } = await client.rpc('submit_listing_review', {
    p_listing_id: cleanListingId,
    p_rating: roundedRating,
    p_comment: comment.trim(),
  });

  if (error) {
    return { review: null, error: error.message };
  }

  const row = (Array.isArray(data) ? data[0] : data) as DbReviewRow | null;
  if (!row) {
    return { review: null, error: 'Review could not be created.' };
  }

  return {
    review: mapDbReviewRow(row),
    error: null,
  };
}
