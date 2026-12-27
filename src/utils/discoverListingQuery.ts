import type { SheetFilters } from './discoverFilters';
import { listingMatchesCategories } from './discoverFilters';
import { getPersonalizationScore } from './personalization';
import {
  compareByAvailability,
  compareByTopRated,
} from '../../shared/utils/listingSort';
import type { Listing, SortOption, UserProfile } from '../../shared/types';

const NEAR_ME_MAX_KM = 3.0;

export function getSoonestKey(
  listing: Listing,
  selectedDate: string | null,
): string {
  if (selectedDate && listing.slots[selectedDate]?.length) {
    return `${selectedDate} ${listing.slots[selectedDate][0]}`;
  }
  if (listing.nextSession) {
    return `${listing.nextSession.dateIso} ${listing.nextSession.startTime}`;
  }
  const dates = Object.keys(listing.slots).sort();
  if (dates.length > 0) {
    const firstDate = dates[0];
    const firstTime = listing.slots[firstDate]?.[0] ?? listing.defaultTime;
    return `${firstDate} ${firstTime}`;
  }
  return `9999-12-31 ${listing.defaultTime}`;
}

export function filterDiscoverListings(
  all: Listing[],
  search: string,
  selectedDate: string | null,
  sheetFilters: SheetFilters,
): Listing[] {
  const query = search.trim().toLowerCase();

  return all.filter((listing) => {
    if (query) {
      const haystack = [
        listing.title,
        listing.neighborhood,
        listing.category,
        ...(listing.categories ?? []),
        listing.customCategoryLabel ?? '',
        ...(listing.customCategories ?? []),
        listing.meetingPoint,
        listing.hostName,
        listing.tagline,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    if (selectedDate) {
      const daySessionTimes = listing.slots[selectedDate];
      if (!daySessionTimes || daySessionTimes.length === 0) return false;
    }

    if (!listingMatchesCategories(listing, sheetFilters.categories)) {
      return false;
    }

    if (
      sheetFilters.where === 'near-me' &&
      listing.distanceKm > NEAR_ME_MAX_KM
    ) {
      return false;
    }

    if (
      sheetFilters.timeOfDay.length > 0 &&
      !sheetFilters.timeOfDay.includes(listing.timeOfDay)
    ) {
      return false;
    }

    if (
      sheetFilters.budgetTiers.length > 0 &&
      !sheetFilters.budgetTiers.includes(listing.budgetTier)
    ) {
      return false;
    }

    if (
      sheetFilters.durationBuckets.length > 0 &&
      !sheetFilters.durationBuckets.includes(listing.durationBucket)
    ) {
      return false;
    }

    return true;
  });
}

function getSortComparator(
  sortBy: SortOption,
  selectedDate: string | null,
  profile: UserProfile,
): (a: Listing, b: Listing) => number {
  switch (sortBy) {
    case 'for-you':
      return (a, b) => {
        const scoreDiff =
          getPersonalizationScore(b, profile).score -
          getPersonalizationScore(a, profile).score;
        if (scoreDiff !== 0) return scoreDiff;
        const ratingDiff = b.rating - a.rating;
        if (ratingDiff !== 0) return ratingDiff;
        const hostDiff = (b.isHostCreated ? 1 : 0) - (a.isHostCreated ? 1 : 0);
        if (hostDiff !== 0) return hostDiff;
        return b.reviewCount - a.reviewCount;
      };
    case 'top-rated':
      return compareByTopRated;
    case 'price-low':
      return (a, b) => a.price - b.price;
    case 'soonest':
      return (a, b) =>
        getSoonestKey(a, selectedDate).localeCompare(
          getSoonestKey(b, selectedDate),
        );
  }
}

export function sortDiscoverListings(
  list: Listing[],
  sortBy: SortOption,
  selectedDate: string | null,
  profile: UserProfile,
): Listing[] {
  const compare = getSortComparator(sortBy, selectedDate, profile);
  return [...list].sort((a, b) => compareByAvailability(a, b) || compare(a, b));
}

export function countActiveFilters(filters: SheetFilters): number {
  return (
    filters.categories.length +
    (filters.where === 'near-me' ? 1 : 0) +
    filters.timeOfDay.length +
    filters.budgetTiers.length +
    filters.durationBuckets.length
  );
}
