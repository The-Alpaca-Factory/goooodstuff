import type {
  Listing,
  ListingCategory,
  TimeOfDay,
  BudgetTier,
  DurationBucket,
  SortOption,
} from '../types';

export function getListingCategories(
  listing: Pick<Listing, 'category' | 'categories'>,
): ListingCategory[] {
  const result: ListingCategory[] = [];
  const seen = new Set<ListingCategory>();
  if (Array.isArray(listing.categories)) {
    for (const cat of listing.categories) {
      if (!seen.has(cat)) {
        seen.add(cat);
        result.push(cat);
      }
    }
  }
  if (listing.category && !seen.has(listing.category)) {
    result.push(listing.category);
  }
  return result;
}

export function listingMatchesCategories(
  listing: Pick<Listing, 'category' | 'categories'>,
  selected: readonly ListingCategory[],
): boolean {
  if (selected.length === 0) return true;
  const listingCategories = getListingCategories(listing);
  return selected.some((cat) => listingCategories.includes(cat));
}

export type WhereFilter = 'all' | 'near-me';
export interface SheetFilters {
  categories: ListingCategory[];
  where: WhereFilter;
  timeOfDay: TimeOfDay[];
  budgetTiers: BudgetTier[];
  durationBuckets: DurationBucket[];
}
export const EMPTY_SHEET_FILTERS: SheetFilters = {
  categories: [],
  where: 'all',
  timeOfDay: [],
  budgetTiers: [],
  durationBuckets: [],
};
export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'for-you', label: 'For You' },
  { value: 'top-rated', label: 'Top rated' },
  { value: 'price-low', label: 'Price: Low to High' },
  { value: 'soonest', label: 'Soonest' },
];
