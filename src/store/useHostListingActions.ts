import { useCallback } from 'react';
import type {
  AddWalkInGuestInput,
  Booking,
  CreateHostListingInput,
  Listing,
  PromptPayQrConfig,
} from '../types';
import { buildWalkInBooking } from './bookingBuilders';
import { buildHostListing } from './hostListing';
import { sanitizePromptPayQr } from './persistedState';
import type { SetPersistedState, StoreActionRefs } from './storeActionDeps';
import { generateUniqueSlug } from './storeIds';

interface Params extends StoreActionRefs {
  setState: SetPersistedState;
  showToast: (message: string) => void;
}

export function useHostListingActions({
  setState,
  stateRef,
  publicListingsRef,
  showToast,
}: Params) {
  const createHostListing = useCallback(
    (input: CreateHostListingInput): Listing => {
      const slug = generateUniqueSlug(
        input.title,
        stateRef.current.hostWorkshops,
        publicListingsRef.current,
      );
      const created = buildHostListing(slug, input);
      setState((prev) => ({
        ...prev,
        hostWorkshops: [created, ...prev.hostWorkshops],
      }));
      showToast(
        created.status === 'paused'
          ? 'Workshop saved as paused'
          : 'Workshop published to Discover',
      );
      return created;
    },
    [showToast, setState, stateRef, publicListingsRef],
  );

  const updateHostListing = useCallback(
    (slug: string, input: CreateHostListingInput): Listing | undefined => {
      const existing = stateRef.current.hostWorkshops.find(
        (w) => w.slug === slug,
      );
      if (!existing) return undefined;
      const updated = buildHostListing(slug, input, existing);
      setState((prev) => ({
        ...prev,
        hostWorkshops: prev.hostWorkshops.map((w) =>
          w.slug === slug ? updated : w,
        ),
      }));
      showToast('Workshop updated');
      return updated;
    },
    [showToast, setState, stateRef],
  );

  const toggleHostListingStatus = useCallback(
    (slug: string) => {
      const target = stateRef.current.hostWorkshops.find(
        (w) => w.slug === slug,
      );
      if (!target) return;
      const nextStatus = target.status === 'paused' ? 'published' : 'paused';
      setState((prev) => ({
        ...prev,
        hostWorkshops: prev.hostWorkshops.map((w) =>
          w.slug === slug ? { ...w, status: nextStatus } : w,
        ),
      }));
      showToast(
        nextStatus === 'published'
          ? 'Workshop published to Discover'
          : 'Workshop paused — hidden from Discover',
      );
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
