import type { ListingImage } from '../../shared/types';

import { INJECTED_LISTING_HERO_ELEMENT_ID } from '../../shared/services/listingCardQuery';

export interface InjectedListingHero extends ListingImage {
  slug: string;
}

// The Worker puts the hero photo of /listings/:slug into the HTML (ADR 0009), so the loading screens can keep it on screen.
export function readInjectedListingHero(
  slug: string | undefined,
): ListingImage | null {
  if (!slug || typeof document === 'undefined') return null;
  const text = document.getElementById(
    INJECTED_LISTING_HERO_ELEMENT_ID,
  )?.textContent;
  if (!text) return null;
  try {
    const hero = JSON.parse(text) as Partial<InjectedListingHero>;
    if (hero.slug !== slug || typeof hero.url !== 'string') return null;
    return { url: hero.url, alt: typeof hero.alt === 'string' ? hero.alt : '' };
  } catch {
    // Bad injected JSON: the hero loads with the Listing instead
    return null;
  }
}
