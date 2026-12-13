import { useCallback, useEffect, useState } from 'react';
import { track } from '../services/analytics';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { isSupabaseConfigured } from '../lib/supabase';
import { fetchPublishedListingBySlug } from '../services/listingsService';
import {
  fetchListingCached,
  fetchReviewsCached,
  invalidateListingCache,
} from '../services/listingPrefetch';
import {
  fetchListingReviews,
  getReviewEligibility,
  submitListingReview,
  toListingReview,
} from '../services/reviewsService';
import { useAppStore } from '../store/appStore';
import { useAuthSession } from '../store/auth';
import { PhotoCarousel } from '../components/listing/PhotoCarousel';
import { AboutListingSheet } from '../components/listing/AboutListingSheet';
import { ReviewsList } from '../components/listing/ReviewsList';
import { ListingBookBar } from '../components/listing/ListingBookBar';
import { ListingDetailSkeleton } from '../components/listing/ListingDetailSkeleton';
import { ListingLinkRows } from '../components/listing/ListingLinkRows';
import { ListingNotFound } from '../components/listing/ListingNotFound';
import { ListingPolicyAndHost } from '../components/listing/ListingPolicyAndHost';
import { ListingSummary } from '../components/listing/ListingSummary';
import { UpcomingSessions } from '../components/listing/UpcomingSessions';
import { CategoryIcon } from '../components/CategoryIcon';
import { getListingCategoryLabel } from '../utils/category';
import {
  averageRatingOverride,
  resolveDisplayedRating,
  type RatingOverride,
} from '../utils/listingRating';
import type { ListingReview, Listing } from '../types';
import { requiresUserSignIn } from '../utils/authStatus';
import { getListingOrigin, getListingPath } from '../utils/navigation';

type DetailTab = 'detail' | 'review';

export default function ListingDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    getListing,
    listingsLoading,
    refreshPublicListings,
    isSaved,
    toggleSave,
    profile,
    showToast,
  } = useAppStore();
  const { authLoading, user } = useAuthSession();
  const origin = getListingOrigin(location.state);
  const requiresSignIn = requiresUserSignIn({
    isSupabaseConfigured,
    authLoading,
    hasSupabaseUser: Boolean(user),
    isLocalAuthenticated: Boolean(profile.isAuthenticated),
  });

  const [activeTab, setActiveTab] = useState<DetailTab>(() => {
    const params = new URLSearchParams(location.search);
    return params.get('tab') === 'review' ? 'review' : 'detail';
  });
  const [aboutOpen, setAboutOpen] = useState(false);
  const [directListing, setDirectListing] = useState<Listing | null>(null);
  const [directLoading, setDirectLoading] = useState(false);
  const [liveReviews, setLiveReviews] = useState<ListingReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [canSubmitReview, setCanSubmitReview] = useState(false);
  const [hasReviewed, setHasReviewed] = useState(false);
  const [ratingOverride, setRatingOverride] = useState<RatingOverride | null>(
    null,
  );

  const [directSettled, setDirectSettled] = useState(false);

  const cachedListing = getListing(slug);
  const hasFullCache = Boolean(cachedListing && !cachedListing.cardOnly);
  const needsDirect = isSupabaseConfigured && Boolean(slug) && !hasFullCache;
  // A card-only listing lacks detail fields, so never render it here.
  const listing = (hasFullCache ? cachedListing : undefined) ?? directListing;
  const listingId = listing?.id;
  const listingSlug = listing?.slug;

  useEffect(() => {
    if (listingSlug) track('listing_opened', { listing_slug: listingSlug });
  }, [listingSlug]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('tab') === 'review') {
      setActiveTab('review');
    }
  }, [location.search]);

  useEffect(() => {
    if (!needsDirect || !slug) {
      setDirectListing(null);
      setDirectLoading(false);
      return;
    }

    let cancelled = false;
    setDirectListing(null);
    setDirectLoading(true);
    setDirectSettled(false);

    void fetchListingCached(slug).then(({ listing: fetchedListing }) => {
      if (cancelled) return;
      setDirectListing(fetchedListing);
      setDirectLoading(false);
      setDirectSettled(true);
    });

    return () => {
      cancelled = true;
    };
  }, [slug, needsDirect]);

  useEffect(() => {
    if (!isSupabaseConfigured || !slug) {
      setLiveReviews([]);
      setReviewsLoading(false);
      return;
    }

    let cancelled = false;
    setReviewsLoading(true);

    void fetchReviewsCached(slug).then(({ reviews }) => {
      if (cancelled) return;
      setLiveReviews(reviews.map(toListingReview));
      setReviewsLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!isSupabaseConfigured || !listingId || !user?.id) {
      setCanSubmitReview(false);
      setHasReviewed(false);
      return;
    }

    let cancelled = false;

    void getReviewEligibility(listingId).then(({ eligibility }) => {
      if (cancelled) return;
      setCanSubmitReview(eligibility.canSubmit);
      setHasReviewed(eligibility.hasReviewed);
    });

    return () => {
      cancelled = true;
    };
  }, [listingId, user?.id]);

  const handleSubmitReview = useCallback(
    async (
      rating: number,
      comment: string,
    ): Promise<{ error: string | null }> => {
      if (!isSupabaseConfigured || !listingId || !listingSlug) {
        return { error: 'Reviews are not available right now.' };
      }

      const { review, error } = await submitListingReview(
        listingId,
        rating,
        comment,
      );

      if (error || !review) {
        const msg = error ?? 'Could not submit your review. Please try again.';
        showToast(msg);
        return { error: msg };
      }

      setCanSubmitReview(false);
      setHasReviewed(true);

      invalidateListingCache(listingSlug);
      const [reviewsRes, listingRes] = await Promise.all([
        fetchListingReviews(listingId),
        fetchPublishedListingBySlug(listingSlug),
      ]);

      if (!reviewsRes.error) {
        setLiveReviews(reviewsRes.reviews.map(toListingReview));
      } else {
        setLiveReviews((prev) => [toListingReview(review), ...prev]);
      }

      if (listingRes.listing) {
        setRatingOverride({
          listingId,
          rating: listingRes.listing.rating,
          reviewCount: listingRes.listing.reviewCount,
        });
        if (!hasFullCache) {
          setDirectListing(listingRes.listing);
        }
      } else if (!reviewsRes.error && reviewsRes.reviews.length > 0) {
        setRatingOverride(averageRatingOverride(listingId, reviewsRes.reviews));
      }

      void refreshPublicListings();
      showToast('Thank you for your review!');
      return { error: null };
    },
    [listingId, listingSlug, hasFullCache, refreshPublicListings, showToast],
  );

  if (
    !listing &&
    (listingsLoading || directLoading || (needsDirect && !directSettled))
  ) {
    return <ListingDetailSkeleton />;
  }

  if (!listing) {
    return <ListingNotFound />;
  }

  const saved = isSaved(listing.slug);
  const upcomingSessions = listing.sessions ?? [];
  const bookPath = getListingPath(listing.slug, 'book');
  const { rating: displayedRating, reviewCount: displayedReviewCount } =
    resolveDisplayedRating(listing, ratingOverride);
  const displayedReviews = isSupabaseConfigured ? liveReviews : listing.reviews;

  const handleBack = () => {
    navigate(origin, { replace: true });
  };

  const handleToggleSave = () => {
    const willSave = !saved;
    toggleSave(listing.slug);
    showToast(willSave ? 'Saved to your favorites' : 'Removed from saved');
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      showToast('Link copied to clipboard');
    } catch {
      showToast('Link copied to clipboard');
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex-1 overflow-y-auto">
        <PhotoCarousel
          images={listing.images}
          title={listing.title}
          isSaved={saved}
          onBack={handleBack}
          onToggleSave={handleToggleSave}
          onShare={handleShare}
        />

        <div className="relative z-10 -mt-5 rounded-t-[26px] bg-background px-5 pb-8 pt-5">
          <div className="flex items-center justify-between gap-3">
            <div
              className="inline-flex items-center rounded-full border border-border bg-background p-1"
              role="tablist"
              aria-label="Listing sections"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'detail'}
                onClick={() => setActiveTab('detail')}
                className={`rounded-full px-5 py-2 text-[14px] font-semibold transition ${
                  activeTab === 'detail'
                    ? 'bg-ink text-ink-foreground'
                    : 'text-foreground hover:text-foreground/80'
                }`}
              >
                Detail
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'review'}
                onClick={() => setActiveTab('review')}
                className={`rounded-full px-5 py-2 text-[14px] font-semibold transition ${
                  activeTab === 'review'
                    ? 'bg-ink text-ink-foreground'
                    : 'text-foreground hover:text-foreground/80'
                }`}
              >
                Review
              </button>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground">
              <CategoryIcon category={listing.category} size={13} />
              {getListingCategoryLabel(listing)}
            </span>
          </div>

          {activeTab === 'detail' ? (
            <div className="mt-5 space-y-5">
              <ListingSummary
                listing={listing}
                displayedRating={displayedRating}
                displayedReviewCount={displayedReviewCount}
              />

              {upcomingSessions.length > 0 && (
                <UpcomingSessions
                  sessions={upcomingSessions}
                  bookPath={bookPath}
                  origin={origin}
                  requiresSignIn={requiresSignIn}
                />
              )}

              <ListingLinkRows
                displayedRating={displayedRating}
                displayedReviewCount={displayedReviewCount}
                canSubmitReview={canSubmitReview}
                onOpenAbout={() => setAboutOpen(true)}
                onOpenReviews={() => setActiveTab('review')}
              />

              <ListingPolicyAndHost listing={listing} />
            </div>
          ) : (
            <div className="mt-5">
              <ReviewsList
                rating={displayedRating}
                reviewCount={displayedReviewCount}
                reviews={displayedReviews}
                loading={isSupabaseConfigured && reviewsLoading}
                canSubmitReview={isSupabaseConfigured && canSubmitReview}
                hasReviewed={isSupabaseConfigured && hasReviewed}
                onSubmitReview={
                  isSupabaseConfigured ? handleSubmitReview : undefined
                }
              />
            </div>
          )}
        </div>
      </div>

      <ListingBookBar
        price={listing.price}
        bookPath={bookPath}
        origin={origin}
        requiresSignIn={requiresSignIn}
      />

      <AboutListingSheet
        open={aboutOpen}
        listing={listing}
        onClose={() => setAboutOpen(false)}
      />
    </div>
  );
}
