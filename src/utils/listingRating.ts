export interface RatingOverride {
  listingId: string;
  rating: number;
  reviewCount: number;
}

export function resolveDisplayedRating(
  listing: { id?: string; rating: number; reviewCount: number },
  override: RatingOverride | null,
): { rating: number; reviewCount: number } {
  const useOverride = override && override.listingId === listing.id;
  return {
    rating: useOverride ? override.rating : listing.rating,
    reviewCount: useOverride ? override.reviewCount : listing.reviewCount,
  };
}

export function averageRatingOverride(
  listingId: string,
  reviews: Array<{ rating: number }>,
): RatingOverride | null {
  if (reviews.length === 0) return null;
  const count = reviews.length;
  const avg = reviews.reduce((sum, item) => sum + item.rating, 0) / count;
  return { listingId, rating: Number(avg.toFixed(2)), reviewCount: count };
}
