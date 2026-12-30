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

export interface DraftStepCompletion {
  completedSteps: number;
  totalSteps: 3;
  isReadyToPublish: boolean;
}

export interface UpcomingListingSession {
  id: string;
  dateIso: string;
  startTime: string;
  startsAt: string;
  bookedSeats: number;
  capacity: number;
}

function getDraftPublishErrors(
  listing: Listing,
  studio?: StudioRow | null,
  now?: Date,
) {
  const values = buildWizardFormValuesFromListing(listing, studio);
  return validatePublishListing(values, {
    studioVerificationStatus: studio?.verification_status,
    studioDefaultGoogleMapsUrl: studio?.default_google_maps_url,
    // Its saved past Sessions are not new ones
    savedListing: listing,
    now,
  });
}

export function getDraftPublishValidation(
  listing: Listing,
  studio?: StudioRow | null,
  now?: Date,
): DraftPublishValidationIssue | null {
  const errors = getDraftPublishErrors(listing, studio, now);
  const step = getFirstWizardErrorStep(errors);
  if (step === null) return null;
  const firstField = WIZARD_ERROR_ORDER.find((field) => Boolean(errors[field]));
  const message =
    (firstField ? errors[firstField] : undefined) ??
    'Complete the required workshop details before publishing.';
  return { step, message };
}

export function getDraftStepCompletion(
  listing: Listing,
  studio?: StudioRow | null,
  now?: Date,
): DraftStepCompletion {
  const errors = getDraftPublishErrors(listing, studio, now);
  const hasStep1Error = Boolean(
    errors.images ||
    errors.videoUrl ||
    errors.title ||
    errors.categories ||
    errors.description ||
    errors.youthMinAgeStr ||
    errors.youthMaxAgeStr ||
    errors.googleMapsUrl,
  );
  const hasStep2Error = Boolean(
    errors.durationHours ||
    errors.maxGroupSize ||
    errors.sessionTimes ||
    errors.priceStr ||
    errors.pricingOptions,
  );
  const hasStep3Error = Boolean(errors.promptPayQr);
  const completedSteps =
    (hasStep1Error ? 0 : 1) + (hasStep2Error ? 0 : 1) + (hasStep3Error ? 0 : 1);
  return {
    completedSteps,
    totalSteps: 3,
    isReadyToPublish: completedSteps === 3,
  };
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

export function getUpcomingListingSessions(
  listing: Listing,
  now: number = Date.now(),
  limit = 2,
): UpcomingListingSession[] {
  const maxItems = Math.max(0, limit);
  if (maxItems === 0) return [];

  const upcoming = (listing.sessions ?? [])
    .filter((s) => {
      if (s.status === 'cancelled') return false;
      const endMs = Date.parse(s.endsAt || s.startsAt);
      return !Number.isNaN(endMs) && endMs >= now;
    })
    .sort((a, b) => {
      const aStart = Date.parse(a.startsAt);
      const bStart = Date.parse(b.startsAt);
      const aMs = Number.isNaN(aStart) ? Date.parse(a.endsAt) : aStart;
      const bMs = Number.isNaN(bStart) ? Date.parse(b.endsAt) : bStart;
      return aMs - bMs;
    });

  return upcoming.slice(0, maxItems).map((s) => ({
    id: s.id,
    dateIso: s.dateIso,
    startTime: s.startTime,
    startsAt: s.startsAt,
    bookedSeats: s.bookedSeats || 0,
    capacity: s.capacity || listing.maxGroupSize || 0,
  }));
}
