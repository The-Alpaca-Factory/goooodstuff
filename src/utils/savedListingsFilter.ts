import { ALL_CATEGORIES } from '../../shared/data/listings';
import type { Listing, ListingCategory } from '../../shared/types';

export type SavedSortOption =
  | 'recent'
  | 'price-low'
  | 'price-high'
  | 'top-rated';

export interface SavedCategoryCount {
  category: ListingCategory;
  count: number;
}

const CATEGORY_ORDER: ListingCategory[] = [...ALL_CATEGORIES, 'Other'];

export function getSavedCategoryCounts(
  listings: Listing[],
): SavedCategoryCount[] {
  const counts = new Map<ListingCategory, number>();
  for (const listing of listings) {
    counts.set(listing.category, (counts.get(listing.category) ?? 0) + 1);
  }
  return CATEGORY_ORDER.flatMap((category) => {
    const count = counts.get(category) ?? 0;
    return count > 0 ? [{ category, count }] : [];
  });
}

export function filterAndSortSavedListings(
  listings: Listing[],
  selectedCategory: ListingCategory | 'all',
  sortBy: SavedSortOption,
): Listing[] {
  const filtered =
    selectedCategory === 'all'
      ? [...listings]
      : listings.filter((listing) => listing.category === selectedCategory);

  switch (sortBy) {
    case 'price-low':
      return filtered.sort((a, b) => a.price - b.price);
    case 'price-high':
      return filtered.sort((a, b) => b.price - a.price);
    case 'top-rated':
      return filtered.sort((a, b) => b.rating - a.rating);
    case 'recent':
    default:
      return filtered;
  }
}
