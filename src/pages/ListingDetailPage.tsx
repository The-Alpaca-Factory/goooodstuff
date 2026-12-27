import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { track } from '../services/analytics';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { fetchPublishedListingBySlug } from '../services/listingsService';
import {
  invalidateListingCache,
  listingQueryOptions,
  listingReviewsQueryOptions,
} from '../services/listingPrefetch';
import { queryKeys } from '../lib/queryKeys';
import { ownRead } from '../lib/ownRead';
import { unwrapService } from '../lib/queryResult';
import { NOT_OWNER_ERROR } from '../services/serviceHelpers';
import {
  fetchListingReviews,
  getReviewEligibility,
  type ReviewEligibility,
  submitListingReview,
  toListingReview,
} from '../services/reviewsService';
import { useAppStore } from '../store/appStore';
import { useAuthSession } from '../store/auth';
import { PhotoCarousel } from '../components/listing/PhotoCarousel';
import { ListingVideoHero } from '../components/listing/ListingVideoHero';
import { AboutListingSheet } from '../components/listing/AboutListingSheet';
import { ReviewsList } from '../components/listing/ReviewsList';
import {
  reviewErrorText,
  reviewThanksText,
} from '../components/listing/reviewText';
import { ListingBookBar } from '../components/listing/ListingBookBar';
import { OwnListingBar } from '../components/listing/OwnListingBar';
import { useOwnDbStudio } from '../store/useMyStudio';
import { ListingDetailSkeleton } from '../components/listing/ListingDetailSkeleton';
import { ListingLinkRows } from '../components/listing/ListingLinkRows';
import { ListingNotFound } from '../components/listing/ListingNotFound';
import { ListingReadFailed } from '../components/listing/ListingReadFailed';
import { useRetryOnRecovery } from '../hooks/useRetryOnRecovery';
import { ListingPolicyAndHost } from '../components/listing/ListingPolicyAndHost';
import { ListingSummary } from '../components/listing/ListingSummary';
import { UpcomingSessions } from '../components/listing/UpcomingSessions';
import { CategoryIcon } from '../components/CategoryIcon';
import {
  averageRatingOverride,
  resolveDisplayedRating,
  type RatingOverride,
} from '../utils/listingRating';
import { requiresUserSignIn } from '../utils/authStatus';
import { hasUpcomingDates } from '../utils/bookingSessionSelection';
import {
  getListingOrigin,
  getListingPath,
  getOriginTarget,
} from '../../shared/utils/navigation';
import { buildShareUrl, shareLink } from '../utils/shareLink';
import { useListingTranslation } from '../i18n/useListingTranslation';
import { useListingCategoryLabel } from '../i18n/useLabels';
import { usePageTitle } from '../hooks/usePageTitle';

type DetailTab = 'detail' | 'review';

export default function ListingDetailPage() {
  const { t } = useListingTranslation();
  const categoryLabel = useListingCategoryLabel();
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { isSaved, toggleSave, showToast } = useAppStore();
  const { authLoading, user } = useAuthSession();
  const ownStudio = useOwnDbStudio();
  const origin = getListingOrigin(location.state);
  const requiresSignIn = requiresUserSignIn({
    authLoading,
    hasSupabaseUser: Boolean(user),
  });

  const [activeTab, setActiveTab] = useState<DetailTab>(() => {
    const params = new URLSearchParams(location.search);
    return params.get('tab') === 'review' ? 'review' : 'detail';
  });
  const [aboutOpen, setAboutOpen] = useState(false);
  // Keyed by slug, so opening another Listing shows its photos again
  const [videoPlayingFor, setVideoPlayingFor] = useState<string | null>(null);
  const [fallbackLink, setFallbackLink] = useState<string | null>(null);
  const [ratingOverride, setRatingOverride] = useState<RatingOverride | null>(
    null,
  );
  const queryClient = useQueryClient();

  const listingQuery = useQuery({
    ...listingQueryOptions(slug ?? ''),
    enabled: Boolean(slug),
  });
  // As on main, a visit waits for its own read when the data is stale or invalidated, so old data is never shown first.
  // Data that is still fresh shows at once with no read.
  const listingSettled = !(
    listingQuery.isFetching && !listingQuery.isFetchedAfterMount
  );
  // A Listing that this visit has shown stays when a later read of it fails
  const [shownSlug, setShownSlug] = useState<string>();
  const readFailed = listingQuery.isError && (!slug || shownSlug !== slug);
  const listing =
    listingSettled && !readFailed ? (listingQuery.data?.listing ?? null) : null;
  if (listing && shownSlug !== slug) setShownSlug(slug);
  const { refetch: refetchListing } = listingQuery;
  const retryListing = useCallback(
    () => refetchListing({ cancelRefetch: false }),
    [refetchListing],
  );
  useRetryOnRecovery(readFailed, retryListing);
  const listingLoading =
    Boolean(slug) && (!listingSettled || listingQuery.isPending);
  const listingId = listing?.id;
  const listingSlug = listing?.slug;

  const reviewsQuery = useQuery({
    ...listingReviewsQueryOptions(slug ?? ''),
    enabled: Boolean(slug),
  });
  const reviewsSettled = !(
    reviewsQuery.isFetching && !reviewsQuery.isFetchedAfterMount
  );
  const [shownReviewsSlug, setShownReviewsSlug] = useState<string>();
  const reviewsFailed = reviewsQuery.isError && shownReviewsSlug !== slug;
  if (
    slug &&
    shownReviewsSlug !== slug &&
    reviewsSettled &&
    reviewsQuery.isSuccess
  ) {
    setShownReviewsSlug(slug);
  }
  const { refetch: refetchReviews } = reviewsQuery;
  const retryReviews = useCallback(
    () => refetchReviews({ cancelRefetch: false }),
    [refetchReviews],
  );
  useRetryOnRecovery(reviewsFailed, retryReviews);
  const liveReviews = useMemo(
    () =>
      reviewsSettled && !reviewsFailed
        ? (reviewsQuery.data?.reviews.map(toListingReview) ?? [])
        : [],
    [reviewsQuery.data, reviewsFailed, reviewsSettled],
  );
  const reviewsLoading =
    Boolean(slug) && (!reviewsSettled || reviewsQuery.isPending);

  const userId = user?.id ?? '';
  const eligibilityKey = queryKeys.reviewEligibility(userId, listingId ?? '');
  const eligibilityQuery = useQuery({
    queryKey: eligibilityKey,
    queryFn: (context) =>
      unwrapService(
        ownRead(context, () => getReviewEligibility(listingId ?? '')),
      ),
    enabled: Boolean(listingId && userId),
    // Read on every visit, as before: a Review or a Booking elsewhere changes the answer
    gcTime: 0,
  });
  const canSubmitReview = eligibilityQuery.data?.eligibility.canSubmit ?? false;
  const hasReviewed = eligibilityQuery.data?.eligibility.hasReviewed ?? false;
  const reviewReason = eligibilityQuery.data?.eligibility.reason;

  useEffect(() => {
    if (listingSlug) track('listing_opened', { listing_slug: listingSlug });
  }, [listingSlug]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('tab') === 'review') {
      setActiveTab('review');
    }
  }, [location.search]);

  const handleSubmitReview = useCallback(
    async (
      rating: number,
      comment: string,
    ): Promise<{ error: string | null }> => {
      if (!listingId || !listingSlug) {
        return { error: 'Reviews are not available right now.' };
      }

      const { review, error } = await submitListingReview(
        userId,
        listingId,
        rating,
        comment,
      );

      if (error || !review) {
        const msg = error ?? 'Could not submit your review. Please try again.';
        if (msg !== NOT_OWNER_ERROR) showToast(reviewErrorText(msg));
        return { error: msg };
      }

      // An updater that returns undefined writes nothing, so a sign-out during the submit does not bring the entry back
      queryClient.setQueryData(
        eligibilityKey,
        (prev: { eligibility: ReviewEligibility } | undefined) =>
          prev && {
            eligibility: {
              ...prev.eligibility,
              canSubmit: false,
              hasReviewed: true,
              existingReviewId: review.id,
              eligibleBookingId: null,
              reason: 'already_reviewed' as const,
            },
          },
      );

      const [reviewsRes, listingRes] = await Promise.all([
        fetchListingReviews(listingId),
        fetchPublishedListingBySlug(listingSlug),
      ]);

      // A read that started before the submit must not overwrite the new data and then count as fresh
      const reviewsKey = queryKeys.listingReviews(listingSlug);
      await queryClient.cancelQueries({ queryKey: reviewsKey });
      if (!reviewsRes.error) {
        queryClient.setQueryData(reviewsKey, { reviews: reviewsRes.reviews });
      } else {
        queryClient.setQueryData(
          reviewsKey,
          (prev: { reviews: (typeof review)[] } | undefined) => ({
            reviews: [review, ...(prev?.reviews ?? [])],
          }),
        );
      }

      if (listingRes.listing) {
        setRatingOverride({
          listingId,
          rating: listingRes.listing.rating,
          reviewCount: listingRes.listing.reviewCount,
        });
        await queryClient.cancelQueries({
          queryKey: queryKeys.listing(listingSlug),
        });
        queryClient.setQueryData(queryKeys.listing(listingSlug), {
          listing: listingRes.listing,
        });
      } else if (!reviewsRes.error && reviewsRes.reviews.length > 0) {
        setRatingOverride(averageRatingOverride(listingId, reviewsRes.reviews));
      }

      // What is on screen is right, but the next visit reads again, as it did when the cache entry was dropped
      invalidateListingCache(listingSlug);
      showToast(reviewThanksText());
      return { error: null };
    },
    [userId, listingId, listingSlug, eligibilityKey, queryClient, showToast],
  );

  usePageTitle(
    listing?.title ??
      (listingLoading || readFailed ? null : t('notFound.title')),
  );

  if (!listing && listingLoading) {
    return <ListingDetailSkeleton />;
  }

  if (!listing) {
    return readFailed ? (
      <ListingReadFailed
        onRetry={() => Promise.all([retryListing(), retryReviews()])}
      />
    ) : (
      <ListingNotFound />
    );
  }

  const isOwnListing = Boolean(ownStudio && ownStudio.id === listing.studioId);
  const saved = isSaved(listing.slug);
  const upcomingSessions = listing.sessions ?? [];
  const bookPath = getListingPath(listing.slug, 'book');
  const { rating: displayedRating, reviewCount: displayedReviewCount } =
    resolveDisplayedRating(listing, ratingOverride);

  const handleBack = () => {
    const target = getOriginTarget(origin);
    navigate(target.to, { replace: true, state: target.state });
  };

  const handlePlayVideo = () => {
    if (!listing.video) return;
    setVideoPlayingFor(listing.slug);
    track('listing_video_played', {
      listing_slug: listing.slug,
      platform: listing.video.platform,
    });
  };

  const handleToggleSave = () => {
    const willSave = !saved;
    toggleSave(listing.slug);
    showToast(t(willSave ? 'savedToast' : 'removedToast'));
  };

  const handleShare = async () => {
    const url = buildShareUrl(
      getListingPath(listing.slug),
      window.location.origin,
      import.meta.env.BASE_URL,
    );
    const result = await shareLink(listing.title, url, {
      share: navigator.share?.bind(navigator),
      clipboard: navigator.clipboard,
    });
    if (result === 'copied') showToast(t('linkCopied'));
    setFallbackLink(result === 'failed' ? url : null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <div className="flex-1 overflow-y-auto">
        {listing.video && videoPlayingFor === listing.slug ? (
          <ListingVideoHero
            video={listing.video}
            onBack={handleBack}
            onClose={() => setVideoPlayingFor(null)}
          />
        ) : (
          <PhotoCarousel
            images={listing.images}
            title={listing.title}
            isSaved={saved}
            onBack={handleBack}
            onToggleSave={handleToggleSave}
            onShare={handleShare}
            video={listing.video}
            onPlayVideo={handlePlayVideo}
          />
        )}

        <div className="relative z-10 -mt-5 rounded-t-[26px] bg-background px-5 pb-8 pt-5">
          {fallbackLink && (
            <div className="mb-4 rounded-2xl border border-border bg-background p-3 text-sm">
              <p className="text-muted-foreground">{t('copyToShare')}</p>
              <p className="mt-1 select-all break-all font-medium text-ink">
                {fallbackLink}
              </p>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div
              className="inline-flex items-center rounded-full border border-border bg-background p-1"
              role="tablist"
              aria-label={t('sections')}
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
                {t('tabDetail')}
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
                {t('tabReview')}
              </button>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-foreground">
              <CategoryIcon category={listing.category} size={13} />
              {categoryLabel(listing)}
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
                  readOnly={isOwnListing}
                  sessions={upcomingSessions}
                  bookPath={bookPath}
                  origin={origin}
                  requiresSignIn={requiresSignIn}
                />
              )}

              <ListingLinkRows
                about={listing.about}
                displayedRating={displayedRating}
                displayedReviewCount={displayedReviewCount}
                canSubmitReview={canSubmitReview}
                onOpenAbout={() => setAboutOpen(true)}
                onOpenReviews={() => setActiveTab('review')}
              />

              <ListingPolicyAndHost listing={listing} origin={origin} />
            </div>
          ) : (
            <div className="mt-5">
              <ReviewsList
                rating={displayedRating}
                reviewCount={displayedReviewCount}
                reviews={liveReviews}
                loading={reviewsLoading}
                failed={reviewsFailed}
                onRetry={retryReviews}
                canSubmitReview={canSubmitReview}
                hasReviewed={hasReviewed}
                blocked={
                  isOwnListing
                    ? undefined
                    : reviewReason === 'not_checked_in'
                      ? 'checkInFirst'
                      : reviewReason === 'session_not_ended'
                        ? 'opensAfterEnd'
                        : undefined
                }
                onSubmitReview={handleSubmitReview}
              />
            </div>
          )}
        </div>
      </div>

      {isOwnListing ? (
        <OwnListingBar slug={listing.slug} />
      ) : (
        <ListingBookBar
          price={listing.price}
          pricingOptions={listing.pricingOptions}
          bookPath={bookPath}
          origin={origin}
          requiresSignIn={requiresSignIn}
          noDates={!hasUpcomingDates(listing)}
        />
      )}

      <AboutListingSheet
        open={aboutOpen}
        listing={listing}
        onClose={() => setAboutOpen(false)}
      />
    </div>
  );
}
