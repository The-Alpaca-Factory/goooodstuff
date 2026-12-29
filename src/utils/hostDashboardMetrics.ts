import type { HostListingBookingSummary } from '../services/hostGuestsService';
import type { StudioRow } from '../lib/supabase';
import type { Listing } from '../../shared/types';
import {
  buildWizardFormValuesFromListing,
  getFirstWizardErrorStep,
  validatePublishListing,
  type ListingWizardErrorField,
  type WizardStep,
} from './listingForm';

export type HostStatusFilter = 'all' | 'published' | 'drafts' | 'paused';

const WIZARD_ERROR_ORDER: ListingWizardErrorField[] = [
  'images',
  'title',
  'categories',
  'description',
  'youthMinAgeStr',
  'youthMaxAgeStr',
  'googleMapsUrl',
  'durationHours',
  'maxGroupSize',
  'sessionTimes',
  'priceStr',
  'pricingOptions',
  'promptPayQr',
];

export interface DraftPublishValidationIssue {
  step: WizardStep;
  message: string;
}

export function getDraftPublishValidation(
  listing: Listing,
  studio?: StudioRow | null,
  now?: Date,
): DraftPublishValidationIssue | null {
  const values = buildWizardFormValuesFromListing(listing, studio);
  const errors = validatePublishListing(values, {
    studioVerificationStatus: studio?.verification_status,
    studioDefaultGoogleMapsUrl: studio?.default_google_maps_url,
    // Its saved past Sessions are not new ones
    savedListing: listing,
    now,
  });
  const step = getFirstWizardErrorStep(errors);
  if (step === null) return null;
  const firstField = WIZARD_ERROR_ORDER.find((field) => Boolean(errors[field]));
  const message =
    (firstField ? errors[firstField] : undefined) ??
    'Complete the required workshop details before publishing.';
  return { step, message };
}

export interface HostGuestMetrics {
  bookedGuests: number;
  checkedInGuests: number;
  pendingSlipsCount: number;
  overdueSlipsCount: number;
}

type HostLiveSummary = Partial<HostListingBookingSummary>;

export function getCancellationChipLabel(listing: Listing): string {
  if (
    listing.cancellationPolicyCode === 'reschedule_48h' ||
    /reschedule/i.test(listing.cancellationPolicy)
  ) {
    return 'Reschedule ≥48h';
  }
  if (
    listing.cancellationPolicyCode === 'non_refundable' ||
    /non-refundable/i.test(listing.cancellationPolicy)
  ) {
    return 'Non-refundable';
  }
  return '24h free cancel';
}

export function countListingsByStatus(listings: Listing[]) {
  const published = listings.filter((w) => w.status !== 'paused').length;
  const paused = listings.filter((w) => w.status === 'paused').length;
  return { all: listings.length, published, paused };
}

export function filterListingsByStatus(
  listings: Listing[],
  filter: HostStatusFilter,
): Listing[] {
  if (filter === 'all') return listings;
  if (filter === 'published') {
    return listings.filter((w) => w.status !== 'paused');
  }
  return listings.filter((w) => w.status === 'paused');
}

export function getLiveGuestMetrics(
  listing: Listing,
  liveSummary: HostLiveSummary | undefined,
): HostGuestMetrics {
  const bookedFromSessions = Array.isArray(listing.sessions)
    ? listing.sessions.reduce((sum, s) => sum + (s.bookedSeats || 0), 0)
    : 0;
  return {
    bookedGuests: liveSummary?.bookedSeats ?? bookedFromSessions,
    checkedInGuests: liveSummary?.checkedInSeats ?? 0,
    pendingSlipsCount: liveSummary?.pendingSlipsCount ?? 0,
    overdueSlipsCount: liveSummary?.overdueSlipsCount ?? 0,
  };
}

export function getListingTotalCapacity(listing: Listing): number {
  const activeSessions = (listing.sessions ?? []).filter(
    (s) => s.status !== 'cancelled',
  );
  if (activeSessions.length > 0) {
    return activeSessions.reduce((sum, s) => sum + (s.capacity || 0), 0);
  }
  return Math.max(0, listing.maxGroupSize || 0);
}

export function isListingPast(
  listing: Listing,
  now: number = Date.now(),
): boolean {
  if (listing.status === 'paused') return false;
  const activeSessions = (listing.sessions ?? []).filter(
    (s) => s.status !== 'cancelled',
  );
  if (activeSessions.length > 0) {
    return activeSessions.every((s) => {
      const endMs = Date.parse(s.endsAt || s.startsAt);
      return !Number.isNaN(endMs) && endMs < now;
    });
  }
  return false;
}

export function getListingCardSlot(
  listing: Listing,
): { dateIso: string; time: string } | null {
  if (listing.nextSlot) {
    return listing.nextSlot;
  }
  const activeSessions = (listing.sessions ?? []).filter(
    (s) => s.status !== 'cancelled',
  );
  if (activeSessions.length === 0) return null;
  const latest = activeSessions.reduce((best, s) =>
    Date.parse(s.startsAt) > Date.parse(best.startsAt) ? s : best,
  );
  return { dateIso: latest.dateIso, time: latest.startTime };
}
