import { useListingTranslation } from './useListingTranslation';
import { useNeighborhoodLabel } from './useLabels';
import {
  DEFAULT_HOST_NAME,
  defaultHostBio,
  defaultIntro,
} from '../../shared/services/listingCardMapper';
import type { Listing } from '../../shared/types';

// Translates only the text the app filled in; what a Host wrote shows as written.
export function useListingDefaults(listing: Listing) {
  const { t } = useListingTranslation();
  const neighborhoodName = useNeighborhoodLabel();
  const area = neighborhoodName(listing.neighborhood);
  const hostName =
    listing.hostName === DEFAULT_HOST_NAME
      ? t('defaults.hostName')
      : listing.hostName;
  return {
    hostName,
    hostBio:
      listing.hostBio === defaultHostBio(listing.neighborhood)
        ? t('defaults.hostBio', { area })
        : listing.hostBio,
    intro:
      listing.about.intro ===
      defaultIntro(listing.hostName, listing.neighborhood)
        ? t('defaults.intro', { host: hostName, area })
        : listing.about.intro,
  };
}
