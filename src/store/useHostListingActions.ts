import { useCallback } from 'react';
import type {
  AddWalkInGuestInput,
  Booking,
  CreateHostListingInput,
  Listing,
  ListingStatus,
  PromptPayQrConfig,
  StudioVerificationStatus,
} from '../types';
import { canPublishListing } from '../utils/listingForm';
import { buildWalkInBooking } from './bookingBuilders';
import { buildHostListing } from './hostListing';
import { sanitizePromptPayQr, type PersistedState } from './persistedState';
import type { SetPersistedState, StoreActionRefs } from './storeActionDeps';
import { generateUniqueSlug } from './storeIds';

interface Params extends StoreActionRefs {
  setState: SetPersistedState;
  showToast: (message: string) => void;
}

export const PAID_DRAFT_TOAST =
  'Saved as draft — verify your Studio at /host/verify to publish paid workshops';
export const PAID_TOGGLE_BLOCKED_TOAST =
  'Verify your Studio to publish paid workshops (free ฿0 workshops can be published anytime)';

export function resolveLocalListingPublishStatus(
  requestedStatus: ListingStatus,
  price: number,
  studioVerificationStatus?: StudioVerificationStatus,
): { status: ListingStatus; blockedPaidPublish: boolean } {
  if (
    requestedStatus === 'published' &&
    !canPublishListing(price, studioVerificationStatus)
  ) {
    return { status: 'paused', blockedPaidPublish: true };
  }
  return { status: requestedStatus, blockedPaidPublish: false };
}

export function applyCreateHostListing(
  prev: PersistedState,
  input: CreateHostListingInput,
  publicListings: Listing[],
): {
  nextState: PersistedState;
  created: Listing;
  toastMessage: string;
} {
  const slug = generateUniqueSlug(
    input.title,
    prev.hostWorkshops,
    publicListings,
  );
  const { status, blockedPaidPublish } = resolveLocalListingPublishStatus(
    input.status,
    input.price,
    prev.profile.studioVerificationStatus,
  );
  const created = buildHostListing(slug, { ...input, status });
  const toastMessage = blockedPaidPublish
    ? PAID_DRAFT_TOAST
    : created.status === 'paused'
      ? 'Workshop saved as paused'
      : 'Workshop published to Discover';
  return {
    nextState: {
      ...prev,
      hostWorkshops: [created, ...prev.hostWorkshops],
    },
    created,
    toastMessage,
  };
}

export function applyUpdateHostListing(
  prev: PersistedState,
  slug: string,
  input: CreateHostListingInput,
): {
  nextState: PersistedState;
  updated: Listing | undefined;
  toastMessage: string | null;
} {
  const existing = prev.hostWorkshops.find((w) => w.slug === slug);
  if (!existing) {
    return { nextState: prev, updated: undefined, toastMessage: null };
  }
  const { status, blockedPaidPublish } = resolveLocalListingPublishStatus(
    input.status,
    input.price,
    prev.profile.studioVerificationStatus,
  );
  const updated = buildHostListing(slug, { ...input, status }, existing);
  const toastMessage = blockedPaidPublish
    ? PAID_DRAFT_TOAST
    : 'Workshop updated';
  return {
    nextState: {
      ...prev,
      hostWorkshops: prev.hostWorkshops.map((w) =>
        w.slug === slug ? updated : w,
      ),
    },
    updated,
    toastMessage,
  };
}

export function applyToggleHostListingStatus(
  prev: PersistedState,
  slug: string,
): {
  nextState: PersistedState;
  toastMessage: string | null;
} {
  const target = prev.hostWorkshops.find((w) => w.slug === slug);
  if (!target) {
    return { nextState: prev, toastMessage: null };
  }
  const requestedStatus: ListingStatus =
    target.status === 'paused' ? 'published' : 'paused';
  const { status: nextStatus, blockedPaidPublish } =
    resolveLocalListingPublishStatus(
      requestedStatus,
      target.price,
      prev.profile.studioVerificationStatus,
    );
  if (blockedPaidPublish) {
    return { nextState: prev, toastMessage: PAID_TOGGLE_BLOCKED_TOAST };
  }
  return {
    nextState: {
      ...prev,
      hostWorkshops: prev.hostWorkshops.map((w) =>
        w.slug === slug ? { ...w, status: nextStatus } : w,
      ),
    },
    toastMessage:
      nextStatus === 'published'
        ? 'Workshop published to Discover'
        : 'Workshop paused — hidden from Discover',
  };
}

export function useHostListingActions({
  setState,
  stateRef,
  publicListingsRef,
  showToast,
}: Params) {
  const createHostListing = useCallback(
    (input: CreateHostListingInput): Listing => {
      const outcome = applyCreateHostListing(
        stateRef.current,
        input,
        publicListingsRef.current,
      );
      setState(
        (prev) =>
          applyCreateHostListing(prev, input, publicListingsRef.current)
            .nextState,
      );
      showToast(outcome.toastMessage);
      return outcome.created;
    },
    [showToast, setState, stateRef, publicListingsRef],
  );

  const updateHostListing = useCallback(
    (slug: string, input: CreateHostListingInput): Listing | undefined => {
      const outcome = applyUpdateHostListing(stateRef.current, slug, input);
      if (!outcome.updated) return undefined;
      setState((prev) => applyUpdateHostListing(prev, slug, input).nextState);
      if (outcome.toastMessage) {
        showToast(outcome.toastMessage);
      }
      return outcome.updated;
    },
    [showToast, setState, stateRef],
  );

  const toggleHostListingStatus = useCallback(
    (slug: string) => {
      const outcome = applyToggleHostListingStatus(stateRef.current, slug);
      if (!outcome.toastMessage) return;
      if (outcome.nextState !== stateRef.current) {
        setState((prev) => applyToggleHostListingStatus(prev, slug).nextState);
      }
      showToast(outcome.toastMessage);
    },
    [showToast, setState, stateRef],
  );

  const deleteHostListing = useCallback(
    (slug: string) => {
      setState((prev) => ({
        ...prev,
        hostWorkshops: prev.hostWorkshops.filter((w) => w.slug !== slug),
        savedSlugs: prev.savedSlugs.filter((s) => s !== slug),
      }));
      showToast('Workshop deleted');
    },
    [showToast, setState],
  );

  const addWalkInGuest = useCallback(
    (input: AddWalkInGuestInput): Booking => {
      const listing =
        publicListingsRef.current.find((l) => l.slug === input.activitySlug) ??
        stateRef.current.hostWorkshops.find(
          (w) => w.slug === input.activitySlug,
        );
      const newBooking = buildWalkInBooking(input, listing);
      setState((prev) => ({
        ...prev,
        bookings: [newBooking, ...prev.bookings],
      }));
      showToast(
        newBooking.checkedIn
          ? `${newBooking.guestName} added & checked in`
          : `${newBooking.guestName} added to guest list`,
      );
      return newBooking;
    },
    [showToast, setState, stateRef, publicListingsRef],
  );

  const setHostPromptPayQr = useCallback(
    (config: PromptPayQrConfig | null) => {
      const sanitized = sanitizePromptPayQr(config) ?? null;
      setState((prev) => ({
        ...prev,
        hostPromptPayQr: sanitized,
      }));
      showToast(
        sanitized ? 'Host PromptPay QR saved' : 'Host PromptPay QR removed',
      );
    },
    [showToast, setState],
  );

  return {
    createHostListing,
    updateHostListing,
    toggleHostListingStatus,
    deleteHostListing,
    addWalkInGuest,
    setHostPromptPayQr,
  };
}
