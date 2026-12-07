import type {
  AddWalkInGuestInput,
  Booking,
  CreateBookingInput,
  Listing,
} from '../types';
import { generateBookingId, generateTicketCode } from './storeIds';

export function buildBooking(
  data: CreateBookingInput,
  fallbackName: string
): Booking {
  return {
    ...data,
    guestName: data.guestName?.trim() || fallbackName,
    guestContact:
      data.guestContact?.trim() ||
      data.guestPhone?.trim() ||
      data.guestEmail?.trim() ||
      undefined,
    isWalkIn: data.isWalkIn ?? false,
    id: generateBookingId(),
    ticketCode: generateTicketCode(),
    status: data.status ?? 'upcoming',
    checkedIn: false,
    createdAt: new Date().toISOString(),
  };
}

export function buildWalkInBooking(
  input: AddWalkInGuestInput,
  listing: Listing | undefined
): Booking {
  const rawAdults = Math.max(0, Math.round(input.adults));
  const rawYouths =
    listing && !listing.youthAllowed
      ? 0
      : Math.max(0, Math.round(input.youth));
  const adults = rawAdults + rawYouths === 0 ? 1 : rawAdults;
  const youths = rawYouths;

  const unitAdultPrice = listing?.price ?? 0;
  const unitYouthPrice = listing?.youthPrice ?? unitAdultPrice;
  const totalPrice = adults * unitAdultPrice + youths * unitYouthPrice;
  const guestName = input.guestName.trim() || 'Walk-in Guest';
  const guestContact = input.guestContact?.trim() || undefined;
  const guestNote = input.guestNote?.trim() || undefined;
  const checkedIn = Boolean(input.checkInNow);
  const nowIso = new Date().toISOString();

  return {
    id: generateBookingId(),
    ticketCode: generateTicketCode(),
    activitySlug: input.activitySlug,
    activityTitle: listing?.title ?? input.activitySlug,
    activityImage: listing?.images[0]?.url ?? '',
    category: listing?.category ?? 'Craft',
    customCategoryLabel:
      listing?.category === 'Other'
        ? listing.customCategoryLabel?.trim() || undefined
        : undefined,
    neighborhood: listing?.neighborhood ?? 'Bangkok',
    meetingPoint: listing?.meetingPoint ?? 'Studio',
    hostName: listing?.hostName ?? 'Host',
    date: input.dateIso,
    time: input.time,
    durationLabel: listing?.durationLabel ?? '2 hrs',
    adults,
    youths,
    unitAdultPrice,
    unitYouthPrice,
    totalPrice,
    guestName,
    guestContact,
    guestNote,
    notes: guestNote,
    isWalkIn: true,
    paymentMethod: 'walk_in',
    status: checkedIn ? 'completed' : 'upcoming',
    checkedIn,
    checkedInAt: checkedIn ? nowIso : undefined,
    createdAt: nowIso,
  };
}
