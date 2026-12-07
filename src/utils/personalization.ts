import type { Listing, UserProfile } from '../types';

export const FAVORITE_NEIGHBORHOODS: string[] = [
  'Ari',
  'Phrom Phong',
  'Thonglor',
  'Sathorn',
  'Talad Noi',
  'Bang Krachao',
  'Saphan Khwai',
  'Phra Nakhon',
];
export function parseCustomCategories(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}
export interface PersonalizationScore {
  score: number;
  matchedInterest: boolean;
  matchedArea: boolean;
}
export function getPersonalizationScore(
  listing: Listing,
  profile: UserProfile,
): PersonalizationScore {
  const matchedPresetInterest = Array.isArray(profile.interests)
    ? profile.interests.includes(listing.category)
    : false;

  const customLabelNorm =
    listing.customCategoryLabel?.trim().toLowerCase() ?? '';
  const titleNorm = listing.title.trim().toLowerCase();
  const taglineNorm = listing.tagline.trim().toLowerCase();

  const matchedCustomInterest =
    Array.isArray(profile.customCategories) &&
    profile.customCategories.length > 0 &&
    profile.customCategories.some((rawCustom) => {
      const customNorm = rawCustom.trim().toLowerCase();
      if (!customNorm) return false;
      if (
        customLabelNorm &&
        (customLabelNorm.includes(customNorm) ||
          customNorm.includes(customLabelNorm))
      ) {
        return true;
      }
      if (listing.category === 'Other') {
        return (
          titleNorm.includes(customNorm) || taglineNorm.includes(customNorm)
        );
      }
      return false;
    });

  const matchedInterest = matchedPresetInterest || matchedCustomInterest;

  const listingArea = listing.neighborhood.trim().toLowerCase();
  const matchedArea = Array.isArray(profile.savedAreas)
    ? profile.savedAreas.some((area) => {
        const areaNorm = area.trim().toLowerCase();
        return (
          areaNorm.length > 0 &&
          (areaNorm === listingArea || listingArea.includes(areaNorm))
        );
      })
    : false;

  const score = (matchedInterest ? 2 : 0) + (matchedArea ? 1 : 0);
  return { score, matchedInterest, matchedArea };
}
