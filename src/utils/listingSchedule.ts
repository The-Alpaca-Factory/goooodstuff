import { isPubliclyVisibleListingRow } from '../services/listingCardMapper';
import type { Listing, StudioVerificationStatus } from '../types';

export function canShareListingSchedule(
  listing: Listing,
  verificationStatus: StudioVerificationStatus | undefined,
  now: number = Date.now(),
): boolean {
  const isPublic = isPubliclyVisibleListingRow({
    status: listing.status ?? 'paused',
    price: listing.price,
    pricing_options: listing.pricingOptions,
    studio: verificationStatus
      ? { verification_status: verificationStatus }
      : null,
  });
  // Host reads keep past Sessions, so "upcoming" is checked here
  return (
    isPublic &&
    (listing.sessions ?? []).some(
      (s) => s.status !== 'cancelled' && Date.parse(s.startsAt) >= now,
    )
  );
}
