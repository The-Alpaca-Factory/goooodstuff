import type { ListingCategory } from '../../shared/types';

export function getListingCategoryLabel(listing: {
  category: ListingCategory;
  customCategoryLabel?: string;
}): string {
  return listing.customCategoryLabel?.trim() || listing.category;
}
