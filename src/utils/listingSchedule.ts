import { isPubliclyVisibleListingRow } from '../../shared/services/listingCardMapper';
import type { Listing, StudioVerificationStatus } from '../../shared/types';

function isPublicListing(
  listing: Listing,
  verificationStatus: StudioVerificationStatus | undefined,
): boolean {
  return isPubliclyVisibleListingRow({
    status: listing.status ?? 'paused',
    price: listing.price,
    pricing_options: listing.pricingOptions,
    studio: verificationStatus
      ? { verification_status: verificationStatus }
      : null,
  });
}

// The Studio Schedule page shows an empty state, so upcoming Sessions are not required
export function canShareStudioSchedule(
  listings: Listing[],
  verificationStatus: StudioVerificationStatus | undefined,
): boolean {
  return listings.some((l) => isPublicListing(l, verificationStatus));
}

export function canShareListingSchedule(
  listing: Listing,
  verificationStatus: StudioVerificationStatus | undefined,
  now: number = Date.now(),
): boolean {
  // Host reads keep past Sessions, so "upcoming" is checked here
  return (
    isPublicListing(listing, verificationStatus) &&
    (listing.sessions ?? []).some(
      (s) => s.status !== 'cancelled' && Date.parse(s.startsAt) >= now,
    )
  );
}
